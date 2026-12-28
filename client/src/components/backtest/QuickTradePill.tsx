import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react';

export interface QuickTradePillProps {
  visible?: boolean;
  onBuy: () => void;
  onSell: () => void;
  buySubLabel?: string;
  sellSubLabel?: string;
  buyDisabled?: boolean;
  sellDisabled?: boolean;
  openCount?: number;
  className?: string;
  /** CSS selector for top header used to clamp pill below it */
  topBoundarySelector?: string;
  /** CSS selector for bottom dock/bar used to keep pill above it */
  bottomBoundarySelector?: string;
  /** Fallback reserved bottom offset in px when no bottomBoundarySelector element is present */
  bottomReservedPx?: number;
  /** Re-center/re-clamp when this key changes (e.g. session change or loading done) */
  resetKey?: string | number | boolean;
}

export const QuickTradePill: React.FC<QuickTradePillProps> = ({
  visible = true,
  onBuy,
  onSell,
  buySubLabel,
  sellSubLabel,
  buyDisabled = false,
  sellDisabled = false,
  openCount = 0,
  className = '',
  topBoundarySelector,
  bottomBoundarySelector = '.mobile-terminal-context',
  bottomReservedPx = 120,
  resetKey,
}) => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const pillRef = useRef<HTMLDivElement>(null);
  const pillPosRef = useRef<{ x: number; y: number }>({ x: 20, y: 350 });
  const dragStartRef = useRef<{ isDragging: boolean; offsetX: number; offsetY: number }>({
    isDragging: false,
    offsetX: 0,
    offsetY: 0,
  });
  const dragMovedRef = useRef<boolean>(false);

  const getBounds = useCallback(
    (elW: number, elH: number, winW: number, winH: number) => {
      const isMobile = winW < 768;
      const minX = 8;
      const maxX = Math.max(minX, winW - elW - 8);

      const candidates = topBoundarySelector
        ? [topBoundarySelector, '.mobile-terminal-top', 'header']
        : isMobile
          ? ['.mobile-terminal-top', 'header']
          : ['.replay-controls-bar', 'header'];
      let topBottom = isMobile ? 54 : 56;
      for (const sel of candidates) {
        const el = document.querySelector(sel);
        if (el) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.bottom > 0) {
            topBottom = r.bottom;
            break;
          }
        }
      }
      const minY = Math.max(isMobile ? 54 : 56, Math.round(topBottom + 10));

      const bottomEl = bottomBoundarySelector ? document.querySelector(bottomBoundarySelector) : null;
      const reservedBottom = isMobile ? bottomReservedPx : 48;
      let maxY: number;
      if (bottomEl) {
        const ctxTop = bottomEl.getBoundingClientRect().top;
        maxY = Math.min(Math.round(ctxTop - elH - 16), winH - elH - reservedBottom);
      } else {
        maxY = winH - elH - reservedBottom;
      }
      maxY = Math.max(minY, maxY);

      return { minX, maxX, minY, maxY };
    },
    [topBoundarySelector, bottomBoundarySelector, bottomReservedPx],
  );

  const getInitialPos = useCallback(() => {
    if (typeof window === 'undefined') return { x: 20, y: 350 };
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const isMobile = winW < 768;
    const defaultW = pillRef.current?.offsetWidth || 184;
    const defaultH = pillRef.current?.offsetHeight || 46;
    const { minX, maxX, minY, maxY } = getBounds(defaultW, defaultH, winW, winH);
    if (isMobile) {
      return {
        x: Math.max(minX, Math.min(maxX, Math.round((winW - defaultW) / 2))),
        y: maxY,
      };
    }
    return {
      x: Math.max(minX, Math.min(maxX, 156)),
      y: Math.max(minY, Math.min(maxY, minY + 4)),
    };
  }, [getBounds]);

  useEffect(() => {
    const clampNow = () => {
      const el = pillRef.current;
      if (!el) return;
      const elW = el.offsetWidth || 184;
      const elH = el.offsetHeight || 46;
      const { minX, maxX, minY, maxY } = getBounds(elW, elH, window.innerWidth, window.innerHeight);
      const cx = Math.max(minX, Math.min(maxX, pillPosRef.current.x));
      const cy = Math.max(minY, Math.min(maxY, pillPosRef.current.y));
      pillPosRef.current = { x: cx, y: cy };
      el.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    };

    const initPos = getInitialPos();
    pillPosRef.current = initPos;
    if (pillRef.current) {
      pillRef.current.style.transform = `translate3d(${initPos.x}px, ${initPos.y}px, 0)`;
    }

    window.addEventListener('resize', clampNow);
    const t1 = setTimeout(clampNow, 60);
    const t2 = setTimeout(clampNow, 280);
    return () => {
      window.removeEventListener('resize', clampNow);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [resetKey, visible, getInitialPos, getBounds]);

  useEffect(() => {
    const el = pillRef.current;
    if (!el) return;
    const elW = el.offsetWidth || 184;
    const elH = el.offsetHeight || 46;
    const { minX, maxX, minY, maxY } = getBounds(elW, elH, window.innerWidth, window.innerHeight);
    const cx = Math.max(minX, Math.min(maxX, pillPosRef.current.x));
    const cy = Math.max(minY, Math.min(maxY, pillPosRef.current.y));
    pillPosRef.current = { x: cx, y: cy };
    el.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
  }, [isCollapsed, getBounds]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, input, select, textarea, a')) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    dragStartRef.current.isDragging = true;
    dragMovedRef.current = false;
    dragStartRef.current.offsetX = e.clientX - pillPosRef.current.x;
    dragStartRef.current.offsetY = e.clientY - pillPosRef.current.y;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current.isDragging || !pillRef.current) return;
    let hasCapture = true;
    try {
      hasCapture = e.currentTarget.hasPointerCapture(e.pointerId);
    } catch {}
    if (!hasCapture) return;
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();

    let newX = e.clientX - dragStartRef.current.offsetX;
    let newY = e.clientY - dragStartRef.current.offsetY;
    if (Math.hypot(newX - pillPosRef.current.x, newY - pillPosRef.current.y) > 4) {
      dragMovedRef.current = true;
    }

    const el = pillRef.current;
    const { minX, maxX, minY, maxY } = getBounds(
      el.offsetWidth || 184,
      el.offsetHeight || 46,
      window.innerWidth,
      window.innerHeight,
    );
    newX = Math.max(minX, Math.min(maxX, newX));
    newY = Math.max(minY, Math.min(maxY, newY));
    pillPosRef.current = { x: newX, y: newY };
    el.style.transform = `translate3d(${newX}px, ${newY}px, 0)`;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current.isDragging) return;
    e.stopPropagation();
    dragStartRef.current.isDragging = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
    setTimeout(() => {
      dragMovedRef.current = false;
    }, 60);
  };

  return (
    <AnimatePresence>
      {visible && (
        <div
          ref={pillRef}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            transform: `translate3d(${pillPosRef.current.x}px, ${pillPosRef.current.y}px, 0)`,
            touchAction: 'none',
            margin: 0,
          }}
          className={`fixed top-0 left-0 z-20 w-fit pointer-events-auto select-none touch-none will-change-transform ${className}`}
        >
          {isCollapsed ? (
            <motion.div
              key="collapsed"
              initial={{ opacity: 0, y: 8, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="flex items-center gap-1 p-0.5 bg-white/95 backdrop-blur-sm rounded-full border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212]"
            >
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="flex items-center justify-center pl-3 pr-2 py-2 cursor-grab active:cursor-grabbing touch-none text-[#717182] hover:text-[#121212] active:bg-slate-100 transition-colors select-none rounded-l-full -ml-0.5 -my-0.5"
                style={{ touchAction: 'none' }}
                title="Geser posisi widget"
                aria-label="Geser posisi widget"
              >
                <GripVertical className="w-4 h-4 pointer-events-none text-[#717182]" />
              </div>

              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  if (dragMovedRef.current) return;
                  setIsCollapsed(false);
                }}
                className="touch-auto flex items-center gap-1.5 pr-3 py-1.5 text-[#121212] text-[10px] font-black tracking-wider uppercase cursor-pointer transition-all active:translate-x-[1px] active:translate-y-[1px] select-none"
                title="Buka Tombol Order Cepat"
                aria-label="Buka Tombol Order Cepat"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="font-mono">ORDER{openCount > 0 ? ` (${openCount})` : ''}</span>
                <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="expanded"
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center gap-1.5 p-1 bg-white/95 backdrop-blur-sm rounded-xl border-2 border-[#121212] shadow-[3px_3px_0px_0px_#121212]"
            >
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="flex items-center justify-center px-3 py-2 cursor-grab active:cursor-grabbing touch-none text-[#717182] hover:text-[#121212] active:bg-slate-100 transition-colors select-none rounded-l-lg -ml-1 -my-1"
                style={{ touchAction: 'none' }}
                title="Geser posisi widget"
                aria-label="Geser posisi widget"
              >
                <GripVertical className="w-4 h-4 sm:w-5 sm:h-5 pointer-events-none text-[#717182]" />
              </div>

              <button
                type="button"
                disabled={buyDisabled}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  if (dragMovedRef.current) return;
                  onBuy();
                }}
                className="touch-auto flex flex-col items-center justify-center bg-[#059669] hover:bg-[#047857] disabled:opacity-50 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-white font-mono font-black text-xs px-3.5 py-1.5 rounded-lg border-2 border-[#121212] shadow-[1.5px_1.5px_0px_0px_#121212] transition-all cursor-pointer select-none leading-tight"
              >
                <span>BUY</span>
                {buySubLabel && <span className="text-[8.5px] font-bold opacity-90 tabular-nums leading-none mt-0.5">{buySubLabel}</span>}
              </button>
              <button
                type="button"
                disabled={sellDisabled}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  if (dragMovedRef.current) return;
                  onSell();
                }}
                className="touch-auto flex flex-col items-center justify-center bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-white font-mono font-black text-xs px-3.5 py-1.5 rounded-lg border-2 border-[#121212] shadow-[1.5px_1.5px_0px_0px_#121212] transition-all cursor-pointer select-none leading-tight"
              >
                <span>SELL</span>
                {sellSubLabel && <span className="text-[8.5px] font-bold opacity-90 tabular-nums leading-none mt-0.5">{sellSubLabel}</span>}
              </button>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  if (dragMovedRef.current) return;
                  setIsCollapsed(true);
                }}
                className="touch-auto p-1.5 hover:bg-slate-100 rounded-md text-slate-500 hover:text-slate-900 transition-colors cursor-pointer select-none"
                title="Sembunyikan Tombol Order (Minimize)"
                aria-label="Sembunyikan Tombol Order"
              >
                <ChevronDown className="w-4 h-4 stroke-[2.5]" />
              </button>
            </motion.div>
          )}
        </div>
      )}
    </AnimatePresence>
  );
};
