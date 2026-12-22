import React from 'react';
import { MartingaleSimPanel, MartingaleSimPanelProps } from './MartingaleSimPanel';
import { PolaNSimPanel, PolaNSimPanelProps } from './PolaNSimPanel';

export type ActiveBotStrategy = 'GRID' | 'POLA_N';

interface BotStrategyPanelProps {
  activeStrategy: ActiveBotStrategy;
  onChangeStrategy: (next: ActiveBotStrategy) => void;
  martingaleProps: MartingaleSimPanelProps;
  polaNProps: PolaNSimPanelProps;
}

/**
 * Unified Bot Strategy Switcher sitting in the exact same sidebar slot as Martingale.
 * Keeps GRID Martingale and Pola N Baku cleanly together with zero extra floating menus.
 */
export const BotStrategyPanel: React.FC<BotStrategyPanelProps> = ({
  activeStrategy,
  onChangeStrategy,
  martingaleProps,
  polaNProps,
}) => {
  const gridActive = martingaleProps.state.isRunning || martingaleProps.state.positions.length > 0;
  const polaNActive =
    polaNProps.state.isRunning ||
    polaNProps.state.pendingOrders.length > 0 ||
    polaNProps.state.positions.length > 0;

  return (
    <div className="flex flex-col shrink-0">
      <div className="grid grid-cols-2 bg-[#121212] border-b-2 border-[#121212]">
        <button
          type="button"
          onClick={() => onChangeStrategy('GRID')}
          className={`py-1 px-2 text-[9.5px] font-mono font-black uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer transition-colors ${
            activeStrategy === 'GRID'
              ? 'bg-[#FFFDEB] text-[#121212]'
              : 'bg-[#121212] text-[#D4D4D8] hover:text-white'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${gridActive ? 'bg-[#059669] animate-pulse' : 'bg-[#737373]'}`} />
          <span>Grid / Marti</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeStrategy('POLA_N')}
          className={`py-1 px-2 text-[9.5px] font-mono font-black uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer transition-colors border-l border-white/20 ${
            activeStrategy === 'POLA_N'
              ? 'bg-[#EEF2FF] text-[#1040C0]'
              : 'bg-[#121212] text-[#D4D4D8] hover:text-white'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${polaNActive ? 'bg-[#059669] animate-pulse' : 'bg-[#737373]'}`} />
          <span>Pola N Baku</span>
        </button>
      </div>

      {activeStrategy === 'GRID' ? (
        <MartingaleSimPanel {...martingaleProps} />
      ) : (
        <PolaNSimPanel {...polaNProps} />
      )}
    </div>
  );
};
