import React from 'react';
import { MartingaleSimPanel, MartingaleSimPanelProps } from './MartingaleSimPanel';
import { PolaNSimPanel, PolaNSimPanelProps } from './PolaNSimPanel';
import { TimedWindowSimPanel, TimedWindowSimPanelProps } from './TimedWindowSimPanel';

export type ActiveBotStrategy = 'GRID' | 'POLA_N' | 'TIMED';

interface BotStrategyPanelProps {
  activeStrategy: ActiveBotStrategy;
  onChangeStrategy: (next: ActiveBotStrategy) => void;
  martingaleProps: MartingaleSimPanelProps;
  polaNProps: PolaNSimPanelProps;
  timedProps: TimedWindowSimPanelProps;
}

/**
 * Unified Bot Strategy Switcher sitting in the exact same sidebar slot as Martingale.
 * Keeps GRID Martingale, Pola N Baku, and Jam 04→16 cleanly together with zero extra floating menus.
 */
export const BotStrategyPanel: React.FC<BotStrategyPanelProps> = ({
  activeStrategy,
  onChangeStrategy,
  martingaleProps,
  polaNProps,
  timedProps,
}) => {
  const gridActive = martingaleProps.state.isRunning || martingaleProps.state.positions.length > 0;
  const polaNActive =
    polaNProps.state.isRunning ||
    polaNProps.state.pendingOrders.length > 0 ||
    polaNProps.state.positions.length > 0;
  const timedActive = timedProps.state.isRunning || Boolean(timedProps.state.position);

  return (
    <div className="flex flex-col shrink-0">
      <div className="grid grid-cols-3 bg-[#121212] border-b-2 border-[#121212]">
        <button
          type="button"
          onClick={() => onChangeStrategy('GRID')}
          className={`py-1 px-1 text-[9px] font-mono font-black uppercase tracking-tight flex items-center justify-center gap-1 cursor-pointer transition-colors ${
            activeStrategy === 'GRID'
              ? 'bg-[#FFFDEB] text-[#121212]'
              : 'bg-[#121212] text-[#D4D4D8] hover:text-white'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${gridActive ? 'bg-[#059669] animate-pulse' : 'bg-[#737373]'}`} />
          <span className="truncate">Grid/Marti</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeStrategy('POLA_N')}
          className={`py-1 px-1 text-[9px] font-mono font-black uppercase tracking-tight flex items-center justify-center gap-1 cursor-pointer transition-colors border-l border-white/20 ${
            activeStrategy === 'POLA_N'
              ? 'bg-[#EEF2FF] text-[#1040C0]'
              : 'bg-[#121212] text-[#D4D4D8] hover:text-white'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${polaNActive ? 'bg-[#059669] animate-pulse' : 'bg-[#737373]'}`} />
          <span className="truncate">Pola N</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeStrategy('TIMED')}
          className={`py-1 px-1 text-[9px] font-mono font-black uppercase tracking-tight flex items-center justify-center gap-1 cursor-pointer transition-colors border-l border-white/20 ${
            activeStrategy === 'TIMED'
              ? 'bg-[#ECFDF5] text-[#065F46]'
              : 'bg-[#121212] text-[#D4D4D8] hover:text-white'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${timedActive ? 'bg-[#059669] animate-pulse' : 'bg-[#737373]'}`} />
          <span className="truncate">04→16</span>
        </button>
      </div>

      {activeStrategy === 'GRID' ? (
        <MartingaleSimPanel {...martingaleProps} />
      ) : activeStrategy === 'POLA_N' ? (
        <PolaNSimPanel {...polaNProps} />
      ) : (
        <TimedWindowSimPanel {...timedProps} />
      )}
    </div>
  );
};
