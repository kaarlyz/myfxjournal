import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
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
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import type { DrawingTool } from './DrawingToolbar';
import { MICRO_SPRING, SNAP_SPRING } from '../../utils/motionPresets';

interface MobileDrawingRailProps {
  activeTool: DrawingTool;
  onToolChange: (tool: DrawingTool) => void;
  onDeleteSelected?: () => void;
  onDeleteAll?: () => void;
  hasSelectedDrawing?: boolean;
  hasDrawings?: boolean;
  lockRR?: boolean;
  onToggleLockRR?: () => void;
  layoutIdPrefix?: string;
}

/**
 * Slim translucent floating LEFT drawing rail for mobile phones (<768px).
 * - 32px wide glass surface (never eats permanent chart width like a solid 44px bar).
 * - 1-tap collapse/expand tab on the left edge so traders can focus purely on candles.
 * - Shows 6 core tools by default + `+` toggle for secondary tools & delete actions.
 */
export const MobileDrawingRail: React.FC<MobileDrawingRailProps> = ({
  activeTool,
  onToolChange,
  onDeleteSelected,
  onDeleteAll,
  hasSelectedDrawing = false,
  hasDrawings = false,
  lockRR = false,
  onToggleLockRR,
  layoutIdPrefix = 'mob-rail',
}) => {
  const [open, setOpen] = useState<boolean>(true);
  const [expanded, setExpanded] = useState<boolean>(false);

  const coreTools: Array<{ id: DrawingTool; label: string; icon: React.ReactNode; color?: string }> = [
    { id: 'cursor', label: 'Pan / Cursor', icon: <MousePointer2 className="w-3.5 h-3.5" /> },
    { id: 'trendline', label: 'Trendline', icon: <TrendingUp className="w-3.5 h-3.5" /> },
    { id: 'hline', label: 'Horizontal Line', icon: <Minus className="w-3.5 h-3.5" /> },
    { id: 'fibonacci', label: 'Fibonacci', icon: <Binary className="w-3.5 h-3.5" /> },
    { id: 'long_position', label: 'Long Position', icon: <ArrowUpRight className="w-3.5 h-3.5" />, color: '#059669' },
    { id: 'short_position', label: 'Short Position', icon: <ArrowDownRight className="w-3.5 h-3.5" />, color: '#DC2626' },
  ];

  const extraTools: Array<{ id: DrawingTool; label: string; icon: React.ReactNode }> = [
    { id: 'crosshair', label: 'Crosshair', icon: <Crosshair className="w-3.5 h-3.5" /> },
    { id: 'vline', label: 'Vertical Line', icon: <SplitSquareVertical className="w-3.5 h-3.5" /> },
    { id: 'rect', label: 'Rect Zone', icon: <Square className="w-3.5 h-3.5" /> },
    { id: 'text', label: 'Teks', icon: <Type className="w-3.5 h-3.5" /> },
    { id: 'measure', label: 'Ruler', icon: <Ruler className="w-3.5 h-3.5" /> },
  ];

  const stop = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="md:hidden absolute top-11 left-0 z-[29] flex items-start pointer-events-none select-none"
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
    >
      <AnimatePresence mode="wait" initial={false}>
        {open ? (
          <motion.div
            key="rail-open"
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={SNAP_SPRING}
            className="pointer-events-auto ml-1.5 w-8 max-h-[calc(100dvh-230px)] overflow-y-auto scrollbar-none bg-white/92 border-[1.5px] border-[#121212]/85 rounded-lg p-0.5 flex flex-col items-center gap-0.5 shadow-[1.5px_1.5px_0px_0px_rgba(18,18,18,0.65)]"
            aria-label="Drawing Tools"
          >
            {coreTools.map((t) => {
              const isAct = activeTool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onToolChange(t.id)}
                  title={t.label}
                  aria-label={t.label}
                  aria-pressed={isAct}
                  style={!isAct && t.color ? { color: t.color } : undefined}
                  className={`relative w-6 h-6 rounded flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    isAct ? 'text-[#FFD000]' : 'text-[#121212] hover:bg-[#FFFDEB]/90'
                  }`}
                >
                  {isAct && (
                    <motion.span
                      layoutId={`${layoutIdPrefix}-act`}
                      transition={MICRO_SPRING}
                      className="absolute inset-0 bg-[#121212] rounded"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 flex items-center justify-center">{t.icon}</span>
                </button>
              );
            })}

            {expanded && (
              <>
                <div className="w-4 h-[1px] bg-[#121212]/20 my-0.5 shrink-0" />
                {extraTools.map((t) => {
                  const isAct = activeTool === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onToolChange(t.id)}
                      title={t.label}
                      aria-label={t.label}
                      aria-pressed={isAct}
                      className={`relative w-6 h-6 rounded flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        isAct ? 'text-[#FFD000]' : 'text-[#121212] hover:bg-[#FFFDEB]/90'
                      }`}
                    >
                      {isAct && (
                        <motion.span
                          layoutId={`${layoutIdPrefix}-act`}
                          transition={MICRO_SPRING}
                          className="absolute inset-0 bg-[#121212] rounded"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10 flex items-center justify-center">{t.icon}</span>
                    </button>
                  );
                })}
                {onToggleLockRR && (
                  <button
                    type="button"
                    onClick={onToggleLockRR}
                    title={lockRR ? 'Lock RR: ON' : 'Lock RR: OFF'}
                    aria-label={lockRR ? 'Lock RR aktif' : 'Lock RR nonaktif'}
                    className={`w-6 h-6 rounded flex items-center justify-center shrink-0 cursor-pointer ${
                      lockRR ? 'bg-[#FEF3C7] text-[#B45309]' : 'text-[#121212] hover:bg-[#FFFDEB]/90'
                    }`}
                  >
                    {lockRR ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  </button>
                )}
              </>
            )}

            {(hasSelectedDrawing && onDeleteSelected) && (
              <button
                type="button"
                onClick={onDeleteSelected}
                title="Hapus gambar terpilih"
                aria-label="Hapus gambar terpilih"
                className="w-6 h-6 rounded flex items-center justify-center shrink-0 text-[#DC2626] hover:bg-[#FDECEC] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}

            {expanded && hasDrawings && onDeleteAll && (
              <button
                type="button"
                onClick={onDeleteAll}
                title="Hapus semua gambar"
                aria-label="Hapus semua gambar"
                className="w-6 h-6 rounded flex items-center justify-center shrink-0 text-[#121212] hover:bg-[#FDECEC] hover:text-[#DC2626] cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
              </button>
            )}

            <div className="w-4 h-[1px] bg-[#121212]/20 my-0.5 shrink-0" />
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Ringkas alat' : 'Alat lainnya'}
              aria-label={expanded ? 'Ringkas alat drawing' : 'Tampilkan alat drawing lainnya'}
              className="w-6 h-5 rounded flex items-center justify-center shrink-0 text-[#121212] hover:bg-[#FFFDEB]/90 cursor-pointer"
            >
              {expanded ? <Minus className="w-3 h-3 stroke-[2.5]" /> : <Plus className="w-3 h-3 stroke-[2.5]" />}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              title="Lipat rail drawing"
              aria-label="Lipat rail drawing"
              className="w-6 h-5 rounded flex items-center justify-center shrink-0 text-[#64748B] hover:bg-black/5 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </motion.div>
        ) : (
          <motion.button
            key="rail-tab"
            type="button"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            transition={SNAP_SPRING}
            onClick={() => setOpen(true)}
            title="Buka rail drawing"
            aria-label="Buka rail drawing"
            className="pointer-events-auto h-10 w-5 bg-white/85 backdrop-blur-md border-[1.5px] border-l-0 border-[#121212] rounded-r-lg shadow-[1.5px_1.5px_0px_0px_rgba(18,18,18,0.55)] flex items-center justify-center text-[#121212] cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
};
