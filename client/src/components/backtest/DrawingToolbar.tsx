import React from 'react';
import { motion } from 'framer-motion';
import {
  MousePointer2,
  Crosshair,
  Minus,
  SplitSquareVertical,
  TrendingUp,
  Square,
  Type,
  Binary,
  Ruler,
  ArrowUpRight,
  ArrowDownRight,
  Trash2,
  Lock,
  Unlock,
  Eraser,
  Sparkles,
} from 'lucide-react';
import { MICRO_SPRING } from '../../utils/motionPresets';

export type DrawingTool =
  | 'cursor'
  | 'crosshair'
  | 'hline'
  | 'vline'
  | 'trendline'
  | 'rect'
  | 'text'
  | 'fibonacci'
  | 'measure'
  | 'long_position'
  | 'short_position';

interface DrawingToolbarProps {
  activeTool: DrawingTool;
  onToolChange: (tool: DrawingTool) => void;
  onDeleteSelected?: () => void;
  onDeleteAll?: () => void;
  hasSelectedDrawing?: boolean;
  hasDrawings?: boolean;
  lockRR?: boolean;
  onToggleLockRR?: () => void;
  isAiCopilotOpen?: boolean;
  onToggleAiCopilot?: () => void;
  /** Compact slim vertical rail tuned for mobile phones (<768px) while staying pinned on the LEFT edge */
  compact?: boolean;
  /** Unique layoutId prefix when both mobile & desktop toolbars are mounted simultaneously */
  layoutIdPrefix?: string;
}

export const DrawingToolbar: React.FC<DrawingToolbarProps> = ({
  activeTool,
  onToolChange,
  onDeleteSelected,
  onDeleteAll,
  hasSelectedDrawing,
  hasDrawings,
  lockRR = false,
  onToggleLockRR,
  isAiCopilotOpen = true,
  onToggleAiCopilot,
  compact = false,
  layoutIdPrefix = 'draw-tool',
}) => {
  const iconCls = compact ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const btnSizeCls = compact ? 'w-9 h-9 p-1' : 'p-2';
  const tools: Array<{ id: DrawingTool; label: string; icon: React.ReactNode; shortcut: string }> = [
    { id: 'cursor', label: 'Cursor (Pan / Drag)', icon: <MousePointer2 className={iconCls} />, shortcut: 'Esc' },
    { id: 'crosshair', label: 'Crosshair', icon: <Crosshair className={iconCls} />, shortcut: 'C' },
    { id: 'hline', label: 'Horizontal Line', icon: <Minus className={iconCls} />, shortcut: 'H' },
    { id: 'vline', label: 'Vertical Line', icon: <SplitSquareVertical className={iconCls} />, shortcut: 'V' },
    { id: 'trendline', label: 'Trendline', icon: <TrendingUp className={iconCls} />, shortcut: 'T' },
    { id: 'rect', label: 'Rectangle (Zone)', icon: <Square className={iconCls} />, shortcut: 'R' },
    { id: 'text', label: 'Teks / Catatan', icon: <Type className={iconCls} />, shortcut: 'X' },
    { id: 'fibonacci', label: 'Fibonacci Retracement', icon: <Binary className={iconCls} />, shortcut: 'F' },
    { id: 'measure', label: 'Measure Ruler', icon: <Ruler className={iconCls} />, shortcut: 'M' },
    { id: 'long_position', label: 'Long Position Tool', icon: <ArrowUpRight className={`${iconCls} text-[#059669]`} />, shortcut: 'L' },
    { id: 'short_position', label: 'Short Position Tool', icon: <ArrowDownRight className={`${iconCls} text-[#DC2626]`} />, shortcut: 'S' },
  ];

  return (
    <div
      className={`flex flex-col items-center bg-white border-[#121212] z-20 select-none shrink-0 overflow-y-auto overscroll-contain scrollbar-none ${
        compact
          ? 'w-auto min-w-[44px] h-full border-r-2 py-1 pl-[max(0.25rem,env(safe-area-inset-left))] pr-0.5 gap-0.5'
          : 'border-2 shadow-[3px_3px_0px_0px_#121212] p-1 gap-1'
      }`}
      aria-label="Drawing Tools"
    >
      {/* Prominent AI Copilot Button */}
      {onToggleAiCopilot && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          transition={MICRO_SPRING}
          onClick={onToggleAiCopilot}
          aria-label={isAiCopilotOpen ? 'Sembunyikan AI Copilot' : 'Tampilkan AI Copilot'}
          className={`relative group flex items-center justify-center shrink-0 transition-colors cursor-pointer ${btnSizeCls} ${
            isAiCopilotOpen
              ? 'bg-[#FFD000] text-[#121212] border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212]'
              : 'border-2 border-transparent text-[#1040C0] hover:bg-[#FFFDEB] hover:border-[#121212]'
          }`}
        >
          <Sparkles className={`${iconCls} text-[#1040C0] stroke-[2.5]`} />
          {!compact && (
            <div className="hidden md:flex absolute left-full ml-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-white text-[#121212] text-[11px] font-bold border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-50 items-center gap-1.5">
              <span>⚡ MurplyFX AI Copilot</span>
              <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
            </div>
          )}
        </motion.button>
      )}

      {onToggleAiCopilot && <div className="w-5 h-[2px] bg-[#121212] my-0.5 shrink-0" />}

      {tools.map((t) => {
        const isActive = activeTool === t.id;
        const activeBg =
          t.id === 'long_position'
            ? 'bg-[#E7F9F0] border-[#121212]'
            : t.id === 'short_position'
              ? 'bg-[#FDECEC] border-[#121212]'
              : 'bg-[#EBF2FF] border-[#121212]';
        const activeText =
          t.id === 'long_position'
            ? 'text-[#059669]'
            : t.id === 'short_position'
              ? 'text-[#DC2626]'
              : 'text-[#1040C0]';

        return (
          <motion.button
            key={t.id}
            type="button"
            whileTap={{ scale: 0.9 }}
            transition={MICRO_SPRING}
            onClick={() => onToolChange(t.id)}
            aria-label={`${t.label} (${t.shortcut})`}
            aria-pressed={isActive}
            className={`relative group flex items-center justify-center shrink-0 transition-colors cursor-pointer ${btnSizeCls} ${
              isActive
                ? activeText
                : 'border-2 border-transparent text-[#121212] hover:bg-[#FFFDEB] hover:border-[#121212]'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={`${layoutIdPrefix}-active-bg`}
                transition={MICRO_SPRING}
                className={`absolute inset-0 border-2 shadow-[1px_1px_0px_0px_#121212] ${activeBg}`}
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 flex items-center justify-center">{t.icon}</span>

            {/* Tooltip on hover (desktop only) */}
            {!compact && (
              <div className="hidden md:block absolute left-full ml-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-white text-[#121212] text-[11px] font-bold border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-50">
                <div className="flex items-center gap-1.5">
                  <span>{t.label}</span>
                  <span className="bg-[#F0F0F0] text-[#121212] px-1 py-0.2 font-mono text-[9px] border border-[#121212]">{t.shortcut}</span>
                </div>
              </div>
            )}
          </motion.button>
        );
      })}

      <div className={`${compact ? 'my-0.5' : 'my-1'} w-5 h-[2px] bg-[#121212] shrink-0`} />

      {/* Lock RR Toggle for Position Tools */}
      {onToggleLockRR && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          transition={MICRO_SPRING}
          onClick={onToggleLockRR}
          aria-label={lockRR ? 'Lock RR aktif' : 'Lock RR nonaktif'}
          aria-pressed={lockRR}
          className={`relative group flex items-center justify-center shrink-0 transition-colors cursor-pointer ${btnSizeCls} ${
            lockRR
              ? 'bg-[#FEF3C7] text-[#D97706] border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212]'
              : 'border-2 border-transparent text-[#121212] hover:bg-[#FFFDEB] hover:border-[#121212]'
          }`}
        >
          {lockRR ? <Lock className={`${iconCls} stroke-[2.5]`} /> : <Unlock className={`${iconCls} stroke-[2.5]`} />}
          {!compact && (
            <div className="hidden md:block absolute left-full ml-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-white text-[#121212] text-[11px] font-bold border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-50">
              {lockRR ? 'Lock RR: ON (Kunci Rasio)' : 'Lock RR: OFF'}
            </div>
          )}
        </motion.button>
      )}

      {/* Delete Selected Tool */}
      {hasSelectedDrawing && onDeleteSelected && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          transition={MICRO_SPRING}
          onClick={onDeleteSelected}
          aria-label="Hapus gambar terpilih"
          className={`relative group flex items-center justify-center shrink-0 text-[#DC2626] hover:bg-[#FDECEC] border-2 border-transparent hover:border-[#121212] transition-colors cursor-pointer ${btnSizeCls}`}
        >
          <Trash2 className={`${iconCls} stroke-[2.5]`} />
          {!compact && (
            <div className="hidden md:block absolute left-full ml-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-white text-[#DC2626] text-[11px] font-bold border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-50">
              Hapus Terpilih (Del)
            </div>
          )}
        </motion.button>
      )}

      {/* Clear All Drawings */}
      {hasDrawings && onDeleteAll && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          transition={MICRO_SPRING}
          onClick={onDeleteAll}
          aria-label="Hapus semua gambar"
          className={`relative group flex items-center justify-center shrink-0 text-[#121212] hover:bg-[#FFFDEB] border-2 border-transparent hover:border-[#121212] transition-colors cursor-pointer ${btnSizeCls}`}
        >
          <Eraser className={`${iconCls} stroke-[2.5]`} />
          {!compact && (
            <div className="hidden md:block absolute left-full ml-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-white text-[#121212] text-[11px] font-bold border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-50">
              Hapus Semua Gambar
            </div>
          )}
        </motion.button>
      )}
    </div>
  );
};
