import { useState, useEffect } from "react";
import { 
  ConnectButton, 
  useCurrentAccount, 
  useSignAndExecuteTransaction, 
  useSuiClient, 
  useSignPersonalMessage 
} from "@mysten/dapp-kit";
import { Transaction } from "@mysten/sui/transactions";
import { 
  Twitter, Disc, Instagram, Wallet, QrCode, ScanLine, X, Search, 
  Repeat, ShoppingBag, Ticket, Banknote, Plus, List, 
  HandCoins, RefreshCw, AlertCircle, Clock 
} from "lucide-react"; 
import QRCode from "react-qr-code"; 

// --- AYARLAR ---
const PACKAGE_ID = "0x0b394f36fc4b3234b43fc1620f6a9c2c5c3aa42127113f65afa07ba163ecfe37"; 
const MODULE_NAME = "marketplace";

// --- ROL ADRESLERİ ---
const ADMIN_ADDRESS = "0xe4441c1aefc4707564c9ccf6c5a1274c923328c77323ffc9400a4b448a254e7a";
const ORGANIZER_ADDRESS = "0x4373154590fbfdec26e996837f039031fa37f49d2c5c3bae8fb2f6f0b8117c6e";

const MIST_PER_SUI = 1_000_000_000;

// --- TİP TANIMLARI ---
type LocalEvent = { id: string; title: string; image: string };
type OnChainEvent = {
  id: { id: string };
  price: string;
  max_resale_price: string;
  sold_seats: string;
  total_seats: string;
  start_time: string;
  is_cancelled: boolean;
};
type UserTicket = { id: string; eventId: string; seatNumber: string; };
type ResaleListing = { id: string; eventId: string; price: string; seatNumber: string };

function App() {
  const account = useCurrentAccount();
  const suiClient = useSuiClient();
  const { mutate: signAndExecuteTransaction } = useSignAndExecuteTransaction();
  const { mutateAsync: signPersonalMessage } = useSignPersonalMessage();
  
  const [status, setStatus] = useState("");
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [liveData, setLiveData] = useState<Record<string, OnChainEvent>>({});
  const [myTickets, setMyTickets] = useState<UserTicket[]>([]);
  const [listings, setListings] = useState<ResaleListing[]>([]); 

  // Tab State'i
  const [customerTab, setCustomerTab] = useState("buy");
  const [organizerTab, setOrganizerTab] = useState("create");

  // Arama State'i
  const [searchQuery, setSearchQuery] = useState("");

  // QR Modal State
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrData, setQrData] = useState("");
  const [qrTicketInfo, setQrTicketInfo] = useState<{title: string, seat: string} | null>(null);

  // --- YARDIMCI FONKSİYONLAR ---
  const displaySui = (mistValue: string | number) => {
    const val = Number(mistValue);
    if (isNaN(val)) return "0";
    const inSui = val / MIST_PER_SUI;
    return inSui % 1 === 0 ? inSui.toFixed(0) : inSui.toFixed(2);
  };

  const toMist = (suiValue: string | number) => {
      return BigInt(Math.floor(Number(suiValue) * MIST_PER_SUI));
  };

  // ARAMA FİLTRESİ
  const filteredEvents = events.filter(evt => 
    evt.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  useEffect(() => {
    if (status) {
      const timer = setTimeout(() => setStatus(""), 4000);
      return () => clearTimeout(timer);
    }
  }, [status]);

  useEffect(() => {
    const savedEvents = localStorage.getItem("sui_events"); 
    if (savedEvents) {
      const parsed: LocalEvent[] = JSON.parse(savedEvents);
      setEvents(parsed);
      fetchChainData(parsed);
    }
    const savedListings = localStorage.getItem("sui_listings");
    if (savedListings) {
      setListings(JSON.parse(savedListings));
    }
  }, []);

  useEffect(() => {
    if (account && (customerTab === "my-tickets" || customerTab === "sell")) {
      fetchUserTickets();
    }
  }, [account, customerTab]);

  const fetchChainData = async (localEvents: LocalEvent[]) => {
    if (localEvents.length === 0) return;
    const ids = localEvents.map(e => e.id);
    const objects = await suiClient.multiGetObjects({ ids, options: { showContent: true } });
    const newLiveData: Record<string, OnChainEvent> = {};
    objects.forEach(obj => {
      if (obj.data?.content?.dataType === "moveObject") {
        newLiveData[obj.data.objectId] = obj.data.content.fields as any;
      }
    });
    setLiveData(newLiveData);
  };

  const fetchUserTickets = async () => {
    if (!account) return;
    const owned = await suiClient.getOwnedObjects({
      owner: account.address,
      filter: { StructType: `${PACKAGE_ID}::${MODULE_NAME}::Ticket` },
      options: { showContent: true }
    });
    const tickets: UserTicket[] = [];
    owned.data.forEach((obj) => {
      if (obj.data?.content?.dataType === "moveObject") {
        const fields = obj.data.content.fields as any;
        tickets.push({ id: obj.data.objectId, eventId: fields.event_id, seatNumber: fields.seat_number });
      }
    });
    setMyTickets(tickets);
  };

  // --- QR KOD OLUŞTURMA (İMZALI) ---
  const generateSecureQR = async (ticket: UserTicket, eventTitle: string) => {
    try {
      setStatus("🔐 QR için imza oluşturuluyor...");
      const timestamp = Date.now();
      const message = `LOGIN_STUB_${ticket.id}_TIMESTAMP_${timestamp}`; 
      
      const signatureResult = await signPersonalMessage({
        message: new TextEncoder().encode(message)
      });

      const qrPayload = JSON.stringify({
        ticketId: ticket.id,
        owner: account?.address,
        signature: signatureResult.signature,
        timestamp: timestamp
      });

      setQrData(qrPayload);
      setQrTicketInfo({ title: eventTitle, seat: ticket.seatNumber });
      setQrModalOpen(true);
      setStatus("✨ QR Kod Hazır!");

    } catch (e) {
      console.error(e);
      setStatus("❌ İmza reddedildi.");
    }
  };

  // --- İŞLEMLER ---
  const [formData, setFormData] = useState({ title: "", price: "", maxPrice: "", seats: "", date: "", image: "" });
  
  const createEvent = () => {
    const tx = new Transaction();
    const eventTimeMs = new Date(formData.date).getTime();
    const priceInMist = toMist(formData.price);
    const maxPriceInMist = toMist(formData.maxPrice);

    tx.moveCall({
      target: `${PACKAGE_ID}::${MODULE_NAME}::create_event`,
      arguments: [
        tx.pure.u64(priceInMist), tx.pure.u64(maxPriceInMist),
        tx.pure.u64(eventTimeMs), tx.pure.string(formData.image),
        tx.pure.u64(formData.seats), tx.object("0x6")
      ],
    });

    setStatus("Onay bekleniyor...");
    signAndExecuteTransaction({ transaction: tx }, {
        onSuccess: async (res) => {
            setStatus("⏳ Etkinlik oluşturuluyor...");
            try {
                const txRes = await suiClient.waitForTransaction({ digest: res.digest, options: { showObjectChanges: true } });
                const createdId = txRes.objectChanges?.find((c: any) => c.type === "created") as any;
                if (createdId?.objectId) {
                    const newEvt = { id: createdId.objectId, title: formData.title || "Adsız", image: formData.image };
                    const updated = [...events, newEvt];
                    setEvents(updated);
                    localStorage.setItem("sui_events", JSON.stringify(updated)); 
                    setStatus("✅ Etkinlik Yayında!");
                    fetchChainData(updated);
                    setOrganizerTab("list");
                }
            } catch (e) { setStatus("❌ ID yakalanamadı."); }
        },
        onError: () => setStatus("❌ Hata oluştu.")
    });
  };

  const buyTicket = (eventId: string, priceInMist: string) => {
    const tx = new Transaction();
    const [coin] = tx.splitCoins(tx.gas, [tx.pure.u64(priceInMist)]);
    tx.moveCall({
      target: `${PACKAGE_ID}::${MODULE_NAME}::buy_ticket`,
      arguments: [tx.object(eventId), coin, tx.pure.address(ADMIN_ADDRESS), tx.object("0x6")],
    });
    setStatus("Bilet alınıyor...");
    signAndExecuteTransaction({ transaction: tx }, {
      onSuccess: async (res) => {
        setStatus("⏳ İşlem onaylanıyor...");
        await suiClient.waitForTransaction({ digest: res.digest });
        setStatus("✅ Bilet Alındı! Cüzdanına bak.");
        fetchChainData(events); 
      },
      onError: () => setStatus("❌ Hata oluştu.")
    });
  };

  const sellTicket = (ticket: UserTicket, priceInSui: string) => {
    const tx = new Transaction();
    const priceMist = toMist(priceInSui);
    tx.moveCall({
      target: `${PACKAGE_ID}::${MODULE_NAME}::list_ticket`,
      arguments: [tx.object(ticket.id), tx.pure.u64(priceMist), tx.object(ticket.eventId), tx.object("0x6")],
    });
    setStatus("Satışa çıkarılıyor...");
    signAndExecuteTransaction({ transaction: tx }, {
      onSuccess: async (res) => {
        setStatus("⏳ Vitrine koyuluyor...");
        const txRes = await suiClient.waitForTransaction({ digest: res.digest, options: { showObjectChanges: true } });
        const createdListing = txRes.objectChanges?.find((c: any) => c.type === "created") as any;
        if (createdListing?.objectId) {
           const newListing: ResaleListing = {
             id: createdListing.objectId, eventId: ticket.eventId,
             price: priceMist.toString(), seatNumber: ticket.seatNumber
           };
           const updatedListings = [...listings, newListing];
           setListings(updatedListings);
           localStorage.setItem("sui_listings", JSON.stringify(updatedListings));
           setStatus("✅ Bilet Satışa Çıkarıldı!");
           fetchUserTickets(); 
        }
      },
      onError: () => setStatus("❌ Hata oluştu.")
    });
  };

  const buyResaleTicket = (listing: ResaleListing) => {
    const tx = new Transaction();
    const [coin] = tx.splitCoins(tx.gas, [tx.pure.u64(listing.price)]);
    tx.moveCall({
      target: `${PACKAGE_ID}::${MODULE_NAME}::buy_resale_ticket`,
      arguments: [tx.object(listing.id), coin, tx.object(listing.eventId), tx.object("0x6")],
    });
    setStatus("2. El Bilet alınıyor...");
    signAndExecuteTransaction({ transaction: tx }, {
      onSuccess: async (res) => {
        setStatus("⏳ Transfer yapılıyor...");
        await suiClient.waitForTransaction({ digest: res.digest });
        const updatedListings = listings.filter(l => l.id !== listing.id);
        setListings(updatedListings);
        localStorage.setItem("sui_listings", JSON.stringify(updatedListings));
        setStatus("✅ 2. El Bilet Alındı!");
        fetchChainData(events);
      },
      onError: () => setStatus("❌ Hata oluştu.")
    });
  };

  const cancelEvent = (eventId: string) => {
    const tx = new Transaction();
    const adminCap = prompt("AdminCap ID:"); 
    if(!adminCap) return;
    tx.moveCall({ target: `${PACKAGE_ID}::${MODULE_NAME}::cancel_event`, arguments: [tx.object(adminCap), tx.object(eventId)] });
    signAndExecuteTransaction({ transaction: tx }, {
        onSuccess: async (res) => {
          await suiClient.waitForTransaction({ digest: res.digest });
          setStatus("✅ Etkinlik İptal Edildi.");
          fetchChainData(events);
        }
    });
  };

  // --- UI COMPONENTS ---

  const NavLink = ({ label, icon, active, onClick }: { label: string, icon: React.ReactNode, active: boolean, onClick: () => void }) => (
    <button 
      onClick={onClick} 
      className={`px-6 py-3 text-sm font-bold transition-all duration-300 rounded-full relative overflow-hidden group flex items-center gap-2.5
      ${active ? 'text-white bg-white/10 shadow-[0_0_15px_rgba(255,255,255,0.1)] border border-white/10' : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'}`}
    >
      <span className={`transition-colors ${active ? 'text-blue-400' : 'text-slate-500 group-hover:text-slate-300'}`}>{icon}</span>
      <span className="relative z-10">{label}</span>
    </button>
  );

  const EventCard = ({ evt, data, isAdmin = false }: { evt: LocalEvent, data: OnChainEvent, isAdmin?: boolean }) => {
    const isSoldOut = Number(data.sold_seats) >= Number(data.total_seats);
    const isExpired = Date.now() > Number(data.start_time);
    const isCancelled = data.is_cancelled;
    
    // Pasif durum kontrolü: Süresi geçmiş VEYA İptal edilmiş
    const isPassive = isExpired || isCancelled;

    const imageUrl = evt.image.startsWith("http") ? evt.image : `https://aggregator.walrus-testnet.walrus.space/v1/${evt.image}`;
    const finalImage = evt.image.length > 2 ? imageUrl : "https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?q=80&w=2070&auto=format&fit=crop";
    const dateObj = new Date(Number(data.start_time));
    const day = dateObj.getDate();
    const month = dateObj.toLocaleDateString('tr-TR', { month: 'short' }).toUpperCase();

    return (
      <div className={`bg-slate-900/60 backdrop-blur-md rounded-3xl overflow-hidden border border-white/10 transition-all duration-500 flex flex-col group
        ${isPassive ? 'opacity-40 grayscale hover:border-white/10 cursor-default' : 'hover:border-blue-500/40 hover:shadow-[0_0_40px_rgba(59,130,246,0.2)]'}`}>
        
        <div className="h-64 relative overflow-hidden">
           <img src={finalImage} alt={evt.title} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" 
             onError={(e) => {(e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?auto=format&fit=crop&w=1000";}}
           />
           <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/40 to-transparent"></div>
           <div className="absolute top-4 left-4 bg-black/40 backdrop-blur-md rounded-2xl text-center min-w-[60px] overflow-hidden border border-white/10">
             <div className="bg-blue-600/80 text-white text-[10px] font-black py-1 tracking-wider">{month}</div>
             <div className="text-white font-black text-2xl py-2">{day}</div>
           </div>
           
           {/* DURUM BADGE'LERİ */}
           <div className="absolute top-4 right-4 flex gap-2">
             {isCancelled && <span className="bg-red-600 text-white text-xs font-bold px-4 py-1.5 rounded-full backdrop-blur-md shadow-lg flex items-center gap-1"><AlertCircle size={12}/> İPTAL</span>}
             {!isCancelled && isExpired && <span className="bg-slate-700 text-white text-xs font-bold px-4 py-1.5 rounded-full border border-white/10 backdrop-blur-md flex items-center gap-1"><Clock size={12}/> GEÇMİŞ</span>}
           </div>
        </div>
        
        <div className="p-6 flex flex-col flex-1 relative">
           <div className="mb-4">
              <h3 className="text-2xl font-black text-white leading-tight line-clamp-2 drop-shadow-md">{evt.title}</h3>
           </div>
           
           <div className="mt-auto pt-5 border-t border-white/5 flex items-end justify-between">
              <div>
                 <span className="block text-xs text-slate-400 mb-1 font-medium uppercase tracking-wider">Bilet Fiyatı</span>
                 <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-black text-white tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-white">{displaySui(data.price)}</span>
                    <span className="text-sm font-bold text-blue-400">SUI</span>
                 </div>
              </div>
              <div className="text-right bg-black/30 px-3 py-1.5 rounded-lg border border-white/5">
                 <span className="block text-[10px] text-slate-400 mb-0.5 uppercase tracking-wider">Kapasite</span>
                 <span className={`text-sm font-black ${isSoldOut ? 'text-red-400' : 'text-emerald-400'}`}>
                    {isSoldOut ? 'Tükendi' : `${Number(data.total_seats) - Number(data.sold_seats)} / ${data.total_seats}`}
                 </span>
              </div>
           </div>

           <div className="mt-6 gap-3 flex flex-col">
             {!isAdmin && (
                <button onClick={() => buyTicket(evt.id, data.price)} disabled={isSoldOut || isCancelled || isExpired} 
                  className={`w-full py-4 rounded-2xl font-black text-sm transition-all shadow-xl
                    ${isPassive 
                        ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-white/5' 
                        : 'bg-gradient-to-r from-blue-600 to-cyan-500 hover:shadow-blue-500/30 text-white hover:scale-[1.02] active:scale-[0.98]'}`}>
                    {isCancelled ? "Etkinlik İptal" : isExpired ? "Satış Kapandı" : isSoldOut ? "Biletler Tükendi" : "Bilet Satın Al"}
                </button>
             )}
             {isAdmin && (
                <button onClick={() => cancelEvent(evt.id)} disabled={data.is_cancelled} className="w-full py-3 bg-red-500/10 text-red-400 border border-red-500/20 rounded-xl hover:bg-red-500/20 transition-all font-bold text-sm">
                    {data.is_cancelled ? "İptal Edildi" : "Etkinliği İptal Et"}
                </button>
             )}
           </div>
        </div>
      </div>
    );
  };

  const ResaleTicketCard = ({ listing }: { listing: ResaleListing }) => {
    const eventInfo = events.find(e => e.id === listing.eventId) || { title: "Bilinmeyen Etkinlik", image: "" };
    const imageUrl = eventInfo.image.startsWith("http") ? eventInfo.image : `https://aggregator.walrus-testnet.walrus.space/v1/${eventInfo.image}`;
    const finalImage = eventInfo.image.length > 2 ? imageUrl : "https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3";

    return (
      <div className="bg-slate-900/50 rounded-3xl border border-white/5 p-4 md:p-6 flex flex-col md:flex-row gap-6 items-center shadow-2xl relative overflow-hidden transition-all hover:border-purple-500/30 hover:shadow-[0_0_30px_rgba(168,85,247,0.15)] backdrop-blur-md group">
         <div className="w-full md:w-32 h-32 rounded-2xl overflow-hidden relative shrink-0">
             <img src={finalImage} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
             <div className="absolute inset-0 bg-purple-900/20 mix-blend-overlay"></div>
         </div>
         
         <div className="flex-1 text-center md:text-left w-full">
            <div className="inline-flex items-center gap-2 mb-2">
                <span className="bg-purple-500/20 text-purple-300 text-[10px] font-bold px-2 py-1 rounded-md uppercase tracking-wide border border-purple-500/20">2. El Fırsat</span>
            </div>
            <h4 className="text-xl font-black text-white mb-3 line-clamp-1">{eventInfo.title}</h4>
            <div className="flex items-center justify-center md:justify-start gap-4">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-black/30 rounded-lg border border-white/5">
                    <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Koltuk</span>
                    <span className="text-white font-mono font-bold">{listing.seatNumber}</span>
                </div>
            </div>
         </div>
         
         <div className="flex flex-col items-center md:items-end gap-2 w-full md:w-auto mt-2 md:mt-0">
             <div className="text-right">
                 <span className="block text-[10px] text-slate-400 uppercase tracking-wider mb-1">Satış Fiyatı</span>
                 <div className="text-2xl font-black text-white">{displaySui(listing.price)} SUI</div>
             </div>
             <button 
                onClick={() => buyResaleTicket(listing)}
                className="w-full md:w-auto px-8 py-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 rounded-xl text-white font-bold text-sm shadow-lg shadow-purple-900/30 transition-all hover:scale-105 active:scale-95 flex items-center justify-center gap-2"
             >
                <Repeat size={16} /> Satın Al
             </button>
         </div>
      </div>
    );
  };

  const MyTicketCard = ({ ticket, onSellMode }: { ticket: UserTicket, onSellMode?: boolean }) => {
    const [sellPrice, setSellPrice] = useState("");
    const eventInfo = events.find(e => e.id === ticket.eventId) || { title: "Bilinmeyen Etkinlik", image: "" };
    const liveEventData = liveData[ticket.eventId];
    
    const isExpired = liveEventData ? Date.now() > Number(liveEventData.start_time) : false;
    const isCancelled = liveEventData?.is_cancelled || false;
    const isPassive = isExpired || isCancelled;

    return (
      <div className={`bg-slate-900/50 rounded-3xl border border-white/5 p-6 flex flex-col md:flex-row gap-6 items-center shadow-2xl relative overflow-hidden transition-all backdrop-blur-md
        ${isPassive ? 'opacity-40 grayscale border-dashed hover:border-white/5' : 'hover:border-white/20'}`}>
        
        {/* QR Kod Butonu (Sadece aktifse göster) */}
        {!isPassive && !onSellMode && (
          <button 
            onClick={() => generateSecureQR(ticket, eventInfo.title)}
            className="absolute top-4 right-4 bg-white/10 hover:bg-white/20 p-2 rounded-xl transition-all border border-white/5 text-blue-300 hover:text-white hover:scale-110"
            title="Kapı Girişi İçin QR"
          >
            <QrCode size={20} />
          </button>
        )}

        <div className="w-24 h-24 bg-gradient-to-br from-blue-600/80 to-purple-600/80 rounded-2xl flex items-center justify-center text-4xl shadow-lg shadow-blue-900/20 text-white backdrop-blur-sm border border-white/10">
           🎫
        </div>
        
        <div className="flex-1 text-center md:text-left">
           <h4 className="text-2xl font-black text-white mb-3">{eventInfo.title}</h4>
           <div className="inline-flex items-center gap-3 px-4 py-2 bg-black/30 rounded-xl border border-white/5">
             <span className="text-slate-400 text-xs uppercase font-bold tracking-wider">Koltuk No</span>
             <span className="text-white font-mono font-black text-lg">{ticket.seatNumber}</span>
           </div>
           
           {/* Pasif Durum Uyarıları */}
           {isCancelled && <span className="ml-4 text-xs font-bold text-red-300 border border-red-500/30 px-3 py-1.5 rounded-lg bg-red-950/50 inline-block mt-2 md:mt-0">İPTAL EDİLDİ</span>}
           {!isCancelled && isExpired && <span className="ml-4 text-xs font-bold text-slate-400 border border-slate-500/30 px-3 py-1.5 rounded-lg bg-slate-800 inline-block mt-2 md:mt-0">SÜRESİ DOLDU</span>}
        </div>
        
        <div className="z-10 mt-4 md:mt-0">
            {onSellMode && !isPassive ? (
            <div className="flex gap-3 items-center bg-black/40 p-3 rounded-2xl border border-white/10 backdrop-blur-md shadow-inner">
                <input type="number" placeholder="Fiyat (SUI)" className="w-32 bg-transparent border-b-2 border-slate-600 px-2 py-2 text-lg text-white outline-none focus:border-blue-500 transition-colors text-center font-black placeholder:text-slate-600 placeholder:font-normal placeholder:text-sm" onChange={(e) => setSellPrice(e.target.value)} />
                <button onClick={() => sellTicket(ticket, sellPrice)} className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-6 py-3 rounded-xl text-sm font-bold text-white transition-all shadow-lg shadow-emerald-900/30 hover:scale-105 active:scale-95">
                Satışa Koy
                </button>
            </div>
            ) : !onSellMode && (
            <div className={`text-sm px-6 py-3 rounded-2xl font-bold border flex items-center gap-3 backdrop-blur-md
                ${isPassive ? 'bg-slate-800/80 text-slate-400 border-slate-700' : 'bg-emerald-950/40 text-emerald-400 border-emerald-500/30 shadow-[0_0_20px_rgba(16,185,129,0.1)]'}`}>
                <span className="text-xl">{isPassive ? '🔒' : '🛡️'}</span> {isCancelled ? "Geçersiz" : isExpired ? "Arşivlendi" : "Cüzdanda Güvende"}
            </div>
            )}
        </div>
      </div>
    );
  };

  const getRoleContent = () => {
    if (!account) return (
      <div className="flex flex-col items-center justify-center py-32 text-center animate-in fade-in zoom-in duration-700">
         <div className="w-32 h-32 bg-white/5 rounded-full flex items-center justify-center text-6xl mb-8 shadow-[0_0_50px_rgba(59,130,246,0.2)] backdrop-blur-md border border-white/10">👾</div>
         <h2 className="text-4xl font-black text-white mb-4">Cüzdanını Bağla</h2>
         <p className="text-slate-400 mb-10 max-w-lg text-xl leading-relaxed">Bilet dünyasına giriş yapmak ve tüm özellikleri kullanmak için sağ üstteki butonu kullan.</p>
      </div>
    );
    const address = account.address;

    if (address === ADMIN_ADDRESS) {
      return (
        <div>
           {/* Yönetim Paneli Header */}
           <div className="relative overflow-hidden rounded-[2.5rem] border border-white/10 bg-gradient-to-r from-[#1a0b0b] via-[#1c1010] to-[#0b0e14] p-10 mb-12 backdrop-blur-2xl shadow-2xl">
             <div className="absolute top-0 right-0 w-96 h-96 bg-red-600/10 rounded-full blur-[100px] pointer-events-none"></div>
             <div className="absolute bottom-0 left-0 w-64 h-64 bg-orange-600/5 rounded-full blur-[80px] pointer-events-none"></div>
             
             <div className="relative z-10 flex flex-col items-center md:items-start text-center md:text-left">
                 <div className="inline-block px-4 py-1.5 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-bold uppercase tracking-widest mb-4">Admin Erişimi</div>
                 <h2 className="text-4xl md:text-5xl font-black text-white tracking-tight mb-4 drop-shadow-lg">Yönetim Paneli</h2>
                 <p className="text-slate-400 text-lg font-medium max-w-2xl leading-relaxed">
                   Platform üzerindeki etkinliklerin denetimi, iptal işlemleri ve genel güvenlik kontrolleri buradan sağlanır.
                 </p>
             </div>
           </div>

           <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-10">
             {filteredEvents.map(evt => { const data = liveData[evt.id]; return data ? <EventCard key={evt.id} evt={evt} data={data} isAdmin={true} /> : null; })}
           </div>
        </div>
      );
    }

    if (address === ORGANIZER_ADDRESS) {
      return (
        <div>
           <div className="flex justify-center mb-16 relative z-10">
             <div className="bg-black/40 p-1.5 rounded-full flex gap-1 border border-white/10 backdrop-blur-xl shadow-2xl">
               <NavLink label="Yeni Etkinlik" icon={<Plus size={18} />} active={organizerTab === "create"} onClick={() => setOrganizerTab("create")} />
               <NavLink label="Etkinliklerim" icon={<List size={18} />} active={organizerTab === "list"} onClick={() => setOrganizerTab("list")} />
             </div>
           </div>

          {organizerTab === "create" && (
             <div className="max-w-3xl mx-auto bg-slate-900/60 p-12 rounded-[2.5rem] border border-white/10 shadow-[0_0_60px_rgba(0,0,0,0.5)] relative overflow-hidden backdrop-blur-xl">
               <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600"></div>
               <h2 className="text-3xl font-black text-white mb-12 text-center tracking-tight">Etkinlik Detayları</h2>
               <div className="space-y-8">
                 <div className="space-y-2">
                    <label className="text-xs font-bold text-blue-300 ml-2 uppercase tracking-wider">Etkinlik Başlığı</label>
                    <input type="text" placeholder="Örn: Neon Geceler Festivali" onChange={e => setFormData({...formData, title: e.target.value})} className="w-full bg-black/40 border border-white/10 rounded-2xl px-6 py-5 text-lg text-white focus:border-blue-500/50 focus:bg-black/60 outline-none transition-all placeholder:text-slate-600 shadow-inner" />
                 </div>
                 <div className="grid grid-cols-2 gap-6">
                   <div className="space-y-2">
                      <label className="text-xs font-bold text-blue-300 ml-2 uppercase tracking-wider">Bilet Fiyatı (SUI)</label>
                      <input type="number" placeholder="1" onChange={e => setFormData({...formData, price: e.target.value})} className="w-full bg-black/40 border border-white/10 rounded-2xl px-6 py-5 text-lg text-white focus:border-blue-500/50 focus:bg-black/60 outline-none transition-all placeholder:text-slate-600 shadow-inner font-mono" />
                   </div>
                   <div className="space-y-2">
                      <label className="text-xs font-bold text-purple-300 ml-2 uppercase tracking-wider">Max 2.El Fiyatı (SUI)</label>
                      <input type="number" placeholder="5" onChange={e => setFormData({...formData, maxPrice: e.target.value})} className="w-full bg-black/40 border border-white/10 rounded-2xl px-6 py-5 text-lg text-white focus:border-purple-500/50 focus:bg-black/60 outline-none transition-all placeholder:text-slate-600 shadow-inner font-mono" />
                   </div>
                 </div>
                 <div className="grid grid-cols-2 gap-6">
                   <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-300 ml-2 uppercase tracking-wider">Tarih & Saat</label>
                      <input type="datetime-local" onChange={e => setFormData({...formData, date: e.target.value})} className="w-full bg-black/40 border border-white/10 rounded-2xl px-6 py-5 text-lg text-slate-300 focus:border-white/30 focus:bg-black/60 outline-none transition-all shadow-inner" />
                   </div>
                   <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-300 ml-2 uppercase tracking-wider">Kapasite</label>
                      <input type="number" placeholder="50" onChange={e => setFormData({...formData, seats: e.target.value})} className="w-full bg-black/40 border border-white/10 rounded-2xl px-6 py-5 text-lg text-white focus:border-white/30 focus:bg-black/60 outline-none transition-all placeholder:text-slate-600 shadow-inner font-mono" />
                   </div>
                 </div>
                 <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-300 ml-2 uppercase tracking-wider">Görsel Linki</label>
                    <input type="text" placeholder="https://..." onChange={e => setFormData({...formData, image: e.target.value})} className="w-full bg-black/40 border border-white/10 rounded-2xl px-6 py-5 text-lg text-white focus:border-white/30 focus:bg-black/60 outline-none transition-all placeholder:text-slate-600 shadow-inner font-mono text-sm" />
                 </div>

                 <button onClick={createEvent} className="w-full py-5 mt-6 bg-gradient-to-r from-blue-600 via-cyan-500 to-blue-600 bg-[length:200%_auto] hover:bg-[position:right_center] text-white rounded-2xl font-black text-xl tracking-wide shadow-2xl shadow-blue-900/30 transition-all transform hover:scale-[1.02] active:scale-[0.98]">
                   Blockchain'de Yayınla 🚀
                 </button>
               </div>
             </div>
          )}
          {organizerTab === "list" && (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-10">
              {filteredEvents.map(evt => { const data = liveData[evt.id]; return data ? <EventCard key={evt.id} evt={evt} data={data} /> : null; })}
            </div>
          )}
        </div>
      );
    }

    return (
      <div>
        <div className="flex justify-center mb-16 relative z-10">
            <div className="inline-flex bg-black/40 p-1.5 rounded-full border border-white/10 backdrop-blur-xl shadow-2xl flex-wrap justify-center gap-1">
                <NavLink label="Mağaza" icon={<ShoppingBag size={18} />} active={customerTab === "buy"} onClick={() => setCustomerTab("buy")} />
                <NavLink label="2. El Pazar" icon={<Repeat size={18} />} active={customerTab === "resale"} onClick={() => setCustomerTab("resale")} />
                <NavLink label="Biletlerim" icon={<Ticket size={18} />} active={customerTab === "my-tickets"} onClick={() => setCustomerTab("my-tickets")} />
                <NavLink label="Satış Yap" icon={<Banknote size={18} />} active={customerTab === "sell"} onClick={() => setCustomerTab("sell")} />
            </div>
        </div>

        {customerTab === "buy" && (
           <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-10">
             {filteredEvents.length === 0 ? <div className="col-span-3 text-center text-slate-400 py-32 font-bold text-xl bg-black/20 rounded-3xl border border-white/5 backdrop-blur-sm">Aradığınız kriterde etkinlik bulunamadı.</div> : 
             filteredEvents.map(evt => { const data = liveData[evt.id]; return data ? <EventCard key={evt.id} evt={evt} data={data} /> : null; })}
           </div>
        )}

        {customerTab === "resale" && (
           <div className="max-w-4xl mx-auto space-y-6">
              <div className="bg-gradient-to-r from-purple-900/40 to-indigo-900/40 border border-white/10 p-8 rounded-3xl mb-10 flex items-center gap-6 backdrop-blur-md shadow-xl">
                 <div className="bg-white/10 p-4 rounded-2xl text-4xl shadow-inner">
                  <RefreshCw size={32} className="text-purple-300" />
                 </div>
                 <div>
                   <h3 className="font-black text-white text-2xl mb-1">2. El Bilet Pazarı</h3>
                   <p className="text-slate-300 text-lg">Kaçırdığın etkinlikler için son bir şans. Güvenli devir işlemi.</p>
                 </div>
              </div>

              {listings.length === 0 ? (
                 <div className="text-center bg-black/20 border border-white/5 rounded-3xl py-32 text-slate-400 text-xl font-bold backdrop-blur-sm">
                    Şu anda satışta olan 2. el bilet yok.
                 </div>
              ) : (
                 listings.map(listing => (
                    <ResaleTicketCard key={listing.id} listing={listing} />
                 ))
              )}
           </div>
        )}

        {customerTab === "my-tickets" && (
          <div className="space-y-6 max-w-4xl mx-auto">
             {myTickets.length === 0 ? <div className="text-center bg-black/20 border border-white/5 rounded-3xl py-32 text-slate-400 text-xl font-bold backdrop-blur-sm">Henüz biletin yok.</div> : myTickets.map(t => <MyTicketCard key={t.id} ticket={t} />)}
          </div>
        )}
        {customerTab === "sell" && (
          <div className="space-y-6 max-w-4xl mx-auto">
             <div className="bg-gradient-to-r from-emerald-900/40 to-teal-900/40 border border-white/10 p-8 rounded-3xl mb-10 flex items-center gap-6 backdrop-blur-md shadow-xl">
                <div className="bg-white/10 p-4 rounded-2xl text-4xl shadow-inner">
                  <HandCoins size={32} className="text-emerald-300" />
                </div>
                <div>
                  <h3 className="font-black text-white text-2xl mb-1">Biletini Nakite Çevir</h3>
                  <p className="text-slate-300 text-lg">Satmak istediğin biletin fiyatını belirle ve anında vitrine koy.</p>
                </div>
             </div>
             {myTickets.length === 0 ? <div className="text-center bg-black/20 border border-white/5 rounded-3xl py-32 text-slate-400 text-xl font-bold backdrop-blur-sm">Satılacak bilet yok.</div> : myTickets.map(t => <MyTicketCard key={t.id} ticket={t} onSellMode={true} />)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#0b0e14] font-sans text-slate-200 relative overflow-x-hidden flex flex-col">
      
      {/* ARKA PLAN KATMANLARI */}
      <div className="fixed inset-0 z-0 pointer-events-none">
          <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1540039155733-5bb30b53aa14?q=80&w=2574&auto=format&fit=crop')] bg-cover bg-center opacity-40 mix-blend-overlay filter blur-sm scale-105"></div>
          <div className="absolute inset-0 bg-gradient-to-b from-[#0b0e14] via-[#0b0e14]/80 to-[#0b0e14]"></div>
          <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-blue-600/20 rounded-full blur-[120px] mix-blend-screen"></div>
          <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] bg-purple-600/20 rounded-full blur-[120px] mix-blend-screen"></div>
      </div>
      
      {/* NAVBAR */}
      <header className="fixed top-0 left-0 right-0 z-50 h-24 flex items-center bg-black/40 backdrop-blur-xl border-b border-white/10 shadow-lg transition-all overflow-hidden">
        <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-10 mix-blend-soft-light pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-blue-500/50 to-transparent"></div>
        
        <div className="container mx-auto px-8 flex items-center justify-between relative z-10">
          {/* Logo Alanı - STUB MARKASI */}
          <div className="flex items-center gap-3 cursor-pointer group shrink-0">
             <div className="relative w-10 h-10 flex items-center justify-center bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg transform -rotate-12 group-hover:rotate-0 transition-all duration-300 shadow-lg border border-white/20">
                <Ticket size={24} className="text-white" />
                <div className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 bg-[#0b0e14] rounded-full"></div>
             </div>
             
             <div className="flex flex-col">
                <span className="text-3xl font-black tracking-tighter leading-none bg-gradient-to-r from-white via-blue-100 to-slate-400 bg-clip-text text-transparent group-hover:via-blue-400 transition-all duration-500">
                   STUB
                </span>
                <span className="text-[10px] font-bold text-blue-500 tracking-[0.3em] uppercase opacity-70 group-hover:opacity-100 transition-opacity">
                   Protocol
                </span>
             </div>
          </div>

          {/* --- ARAMA ÇUBUĞU --- */}
          <div className="hidden md:flex flex-1 max-w-md mx-8 relative group/search">
             <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search size={18} className="text-slate-400 group-focus-within/search:text-blue-400 transition-colors" />
             </div>
             <input
                type="text"
                placeholder="Etkinlik ara..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="block w-full pl-10 pr-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder-slate-400 focus:outline-none focus:bg-black/40 focus:border-blue-500/50 focus:shadow-[0_0_20px_rgba(59,130,246,0.1)] transition-all backdrop-blur-sm"
             />
          </div>

          <div className="flex items-center gap-4 shrink-0">
             {/* ZK Login / Google Login */}
             <button 
               onClick={() => alert("ZK Login: Hackathon demosunda bu buton sadece vizyon gösterimi içindir.")}
               className="hidden lg:flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-xl text-sm font-bold border border-white/10 transition-all"
             >
                <span className="text-lg">G</span> Google ile Gir
             </button>

             {/* Cüzdan Alanı */}
             <div className="group/wallet relative">
                <div className="absolute -inset-0.5 bg-gradient-to-r from-blue-500 to-purple-500 rounded-2xl blur opacity-30 group-hover/wallet:opacity-70 transition duration-500 group-hover/wallet:duration-200 animate-tilt"></div>
                <div className="relative flex items-center gap-3 bg-black/50 px-2 py-1.5 rounded-2xl border border-white/10 backdrop-blur-md hover:border-white/30 transition-all shadow-lg">
                   <div className="p-2 bg-blue-600/20 rounded-xl border border-blue-500/30">
                     <Wallet size={20} className="text-blue-400" />
                   </div>
                   <ConnectButton className="!bg-transparent hover:!bg-white/5 !text-white !font-bold !rounded-xl !px-4 !py-2 !text-sm !border-none transition-all" />
                </div>
             </div>
          </div>
        </div>
      </header>

      {/* ANA İÇERİK */}
      <main className="container mx-auto py-40 px-8 relative z-10 flex-grow">
         <div className="text-center mb-20 animate-in fade-in slide-in-from-bottom-10 duration-700">
            {/* "Powered by STUB" etiketi */}
            <span className="inline-block py-1.5 px-4 rounded-full bg-blue-600/20 text-blue-300 text-sm font-bold mb-6 border border-blue-500/30 backdrop-blur-md uppercase tracking-wider shadow-[0_0_20px_rgba(37,99,235,0.2)]">
               Powered by STUB Protocol
            </span>
            
            <h1 className="text-6xl md:text-7xl font-black text-white mb-6 tracking-tight drop-shadow-2xl leading-tight">
              Etkinlik Dünyasının 
              <span className="block text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400 mt-2 pb-2">
                 Yeni Standardı
              </span>
            </h1>
            
            <p className="text-slate-300 text-xl max-w-2xl mx-auto leading-relaxed font-medium drop-shadow-md">
              Konser, tiyatro, spor ve daha fazlası. Blockchain güvencesiyle biletlerini al, sat ve devret.
            </p>
         </div>
         {getRoleContent()}
      </main>

      {/* FOOTER */}
      <footer className="w-full bg-black/30 backdrop-blur-md border-t border-white/10 py-8 relative z-10 mt-auto">
        <div className="container mx-auto px-8 flex flex-col md:flex-row items-center justify-between gap-6">
           <div className="flex items-center gap-3">
             {/* Footer Logosu */}
             <div className="w-8 h-8 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg flex items-center justify-center text-white font-bold text-sm shadow-md">
               <Ticket size={16} />
             </div>
             <p className="text-slate-400 text-sm font-medium">© 2025 STUB Protocol. Tüm hakları saklıdır.</p>
           </div>
           <div className="flex items-center gap-8">
              <div className="flex gap-6 text-sm font-bold text-slate-300">
                 <a href="#" className="hover:text-white transition-colors">Hakkımızda</a>
                 <a href="#" className="hover:text-white transition-colors">İletişim</a>
                 <a href="#" className="hover:text-white transition-colors">Gizlilik Politikası</a>
              </div>
              <div className="flex gap-4 text-slate-400">
                 <a href="#" className="hover:text-white hover:scale-110 transition-all p-2 bg-white/5 rounded-full hover:bg-white/10 hover:shadow-[0_0_15px_rgba(255,255,255,0.2)]"><Twitter size={18} /></a>
                 <a href="#" className="hover:text-white hover:scale-110 transition-all p-2 bg-white/5 rounded-full hover:bg-white/10 hover:shadow-[0_0_15px_rgba(255,255,255,0.2)]"><Disc size={18} /></a>
                 <a href="#" className="hover:text-white hover:scale-110 transition-all p-2 bg-white/5 rounded-full hover:bg-white/10 hover:shadow-[0_0_15px_rgba(255,255,255,0.2)]"><Instagram size={18} /></a>
              </div>
           </div>
        </div>
      </footer>

      {/* QR MODAL POPUP */}
      {qrModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-lg p-4 animate-in fade-in duration-300">
          <div className="bg-[#1a1f2e] border border-white/10 p-8 rounded-3xl shadow-2xl max-w-sm w-full relative overflow-hidden">
             <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-purple-500"></div>
             <button onClick={() => setQrModalOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-white"><X size={24} /></button>
             
             <div className="text-center mb-6">
               <h3 className="text-2xl font-black text-white mb-1">Giriş Bileti</h3>
               <p className="text-slate-400 text-sm">{qrTicketInfo?.title}</p>
               <div className="inline-block mt-2 px-3 py-1 bg-blue-500/20 text-blue-300 rounded-lg text-xs font-mono">
                 Koltuk: {qrTicketInfo?.seat}
               </div>
             </div>

             <div className="bg-white p-4 rounded-2xl mx-auto w-fit mb-6 shadow-[0_0_30px_rgba(255,255,255,0.1)]">
                <QRCode value={qrData} size={200} />
             </div>

             <div className="text-center text-xs text-slate-500 flex items-center justify-center gap-2">
               <ScanLine size={14} />
               <span>Kapıdaki görevliye okutun</span>
             </div>
          </div>
        </div>
      )}

      {/* TOAST MESAJI */}
      {status && (
        <div className={`fixed bottom-12 right-12 z-50 px-8 py-5 rounded-2xl shadow-[0_20px_50px_-10px_rgba(0,0,0,0.5)] flex items-center gap-5 animate-[slideIn_0.4s_cubic-bezier(0.16,1,0.3,1)] will-change-transform border backdrop-blur-xl
           ${status.includes('Hata') || status.includes('iptal') 
             ? 'bg-red-950/80 text-red-50 border-red-500/40 shadow-red-900/20' 
             : 'bg-blue-950/80 text-blue-50 border-blue-500/40 shadow-blue-900/20'}`}>
           <span className="text-3xl filter drop-shadow-md">{status.includes('Hata') ? '🛑' : status.includes('⏳') ? '⏳' : '✨'}</span>
           <span className="font-black text-lg tracking-tight">{status}</span>
        </div>
      )}
    </div>
  );
}

export default App;