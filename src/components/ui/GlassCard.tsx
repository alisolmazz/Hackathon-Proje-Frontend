import React from 'react';

interface GlassCardProps {
    children: React.ReactNode;
    className?: string;
    hoverEffect?: boolean;
}

export const GlassCard: React.FC<GlassCardProps> = ({ children, className = '', hoverEffect = false }) => {
    return (
        <div className={`
      relative bg-dark-900/40 backdrop-blur-xl border border-white/10 rounded-3xl p-6
      ${hoverEffect ? 'transition-all duration-500 hover:-translate-y-2 hover:shadow-[0_0_40px_rgba(59,130,246,0.15)] hover:border-neon-blue/30' : ''}
      ${className}
    `}>
            {children}
        </div>
    );
};
