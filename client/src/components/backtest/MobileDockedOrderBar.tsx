import React from 'react';

interface MobileDockedOrderBarProps {
  bidLabel: string;
  askLabel: string;
  lot: number;
  lotStep?: number;
  minLot?: number;
  maxLot?: number;
  onLotChange: (nextLot: number) => void;
  onSell: () => void;
  onBuy: () => void;
  sellDisabled?: boolean;
  buyDisabled?: boolean;
  className?: string;
}

/**
 * Option A Mobile Docked Neo-Brutalist `SELL | − LOT + | BUY` bar.
 * Sits cleanly right above the mobile bottom navigation bar so candles & volume are 100% unobstructed.
 */
export const MobileDockedOrderBar: React.FC<MobileDockedOrderBarProps> = ({
  bidLabel,
  askLabel,
  lot,
  lotStep = 0.01,
  minLot = 0.01,
  maxLot = 200,
  onLotChange,
  onSell,
  onBuy,
  sellDisabled = false,
  buyDisabled = false,
  className = '',
}) => {
  const stepRound = (val: number) => {
    const clamped = Math.max(minLot, Math.min(maxLot, val));
    return Math.round(clamped * 100) / 100;
  };

  return (
    <div
      className={`md:hidden shrink-0 bg-white border-t-2 border-[#121212] px-2.5 py-1.5 flex items-center gap-1.5 font-mono select-none ${className}`}
    >
      <button
        type="button"
        disabled={sellDisabled}
        onClick={onSell}
        className="flex-1 h-10 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-40 text-white border-2 border-[#121212] shadow-[1.5px_1.5px_0px_0px_#121212] active:translate-y-[1px] active:shadow-none rounded-md flex flex-col items-center justify-center leading-tight cursor-pointer transition-all"
      >
        <span className="text-[9.5px] font-black uppercase tracking-wider">SELL</span>
        <span className="text-[11px] font-bold tabular-nums">{bidLabel}</span>
      </button>

      <div className="w-[84px] h-10 bg-[#FAF9F5] border-2 border-[#121212] rounded-md flex flex-col items-center justify-center shrink-0">
        <span className="text-[8px] font-black uppercase text-[#64748B] leading-none">LOT</span>
        <div className="flex items-center justify-between w-full px-1 mt-0.5">
          <button
            type="button"
            onClick={() => onLotChange(stepRound(lot - lotStep))}
            aria-label="Kurangi lot"
            className="w-5 h-5 flex items-center justify-center rounded text-xs font-black text-[#121212] hover:bg-black/5 cursor-pointer"
          >
            −
          </button>
          <span className="text-[11px] font-black tabular-nums text-[#121212]">{lot.toFixed(2)}</span>
          <button
            type="button"
            onClick={() => onLotChange(stepRound(lot + lotStep))}
            aria-label="Tambah lot"
            className="w-5 h-5 flex items-center justify-center rounded text-xs font-black text-[#121212] hover:bg-black/5 cursor-pointer"
          >
            +
          </button>
        </div>
      </div>

      <button
        type="button"
        disabled={buyDisabled}
        onClick={onBuy}
        className="flex-1 h-10 bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white border-2 border-[#121212] shadow-[1.5px_1.5px_0px_0px_#121212] active:translate-y-[1px] active:shadow-none rounded-md flex flex-col items-center justify-center leading-tight cursor-pointer transition-all"
      >
        <span className="text-[9.5px] font-black uppercase tracking-wider">BUY</span>
        <span className="text-[11px] font-bold tabular-nums">{askLabel}</span>
      </button>
    </div>
  );
};
