import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

import { SuiClientProvider, WalletProvider } from "@mysten/dapp-kit";
import { getFullnodeUrl } from "@mysten/sui.js/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@mysten/dapp-kit/dist/index.css"; // Dapp Kit'in kendi stilleri

// Veri yönetimi için Query Client
const queryClient = new QueryClient();

// Hangi ağa bağlanacağız? (Testnet)
const networks = {
  testnet: { url: getFullnodeUrl("testnet") },
  mainnet: { url: getFullnodeUrl("mainnet") },
};

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {/* 1. Veri Katmanı */}
    <QueryClientProvider client={queryClient}>
      {/* 2. Sui Blockchain Katmanı */}
      <SuiClientProvider networks={networks} defaultNetwork="testnet">
        {/* 3. Cüzdan Katmanı (Otomatik bağlanma özelliği açık) */}
        <WalletProvider autoConnect>
          <App />
        </WalletProvider>
      </SuiClientProvider>
    </QueryClientProvider>
  </React.StrictMode>
);