import { IChartApi, ISeriesApi, Logical, UTCTimestamp } from 'lightweight-charts';
import {
  calculatePositionToolGeometry,
  ChartTimeframe,
  updatePositionToolHandle,
} from '../../shared/backtestEngine';

export interface FibLevelConfig {
  value: number;
  visible: boolean;
  color?: string;
}

export const DEFAULT_FIBONACCI_LEVELS: FibLevelConfig[] = [
  { value: 0.0, visible: true, color: '#64748B' },
  { value: 0.236, visible: false, color: '#DC2626' },
  { value: 0.382, visible: false, color: '#EA580C' },
  { value: 0.5, visible: false, color: '#16A34A' },
  { value: 0.618, visible: true, color: '#059669' },
  { value: 0.705, visible: true, color: '#2563EB' },
  { value: 0.786, visible: false, color: '#9333EA' },
  { value: 1.0, visible: true, color: '#64748B' },
];

export const CLASSIC_FIBONACCI_LEVELS: FibLevelConfig[] = [
  { value: 0.0, visible: true, color: '#64748B' },
  { value: 0.236, visible: true, color: '#DC2626' },
  { value: 0.382, visible: true, color: '#EA580C' },
  { value: 0.5, visible: true, color: '#16A34A' },
  { value: 0.618, visible: true, color: '#059669' },
  { value: 0.705, visible: true, color: '#2563EB' },
  { value: 0.786, visible: true, color: '#9333EA' },
  { value: 1.0, visible: true, color: '#64748B' },
];

export interface FibTemplateConfig {
  fibLevels: FibLevelConfig[];
  showPrice: boolean;
  showFibBg: boolean;
}

const FIB_TEMPLATE_KEY = 'replayfx_fib_template_v1';

export function formatFibRatio(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Number(value.toFixed(4)).toString();
}

/**
 * TradingView-standard Fibonacci Retracement price formula.
 * - Default (reverse=false):
 *     0   = endPrice (P2, where impulse ends / 0% retracement)
 *     1   = startPrice (P1, where impulse starts / 100% retracement)
 *     0.618 retraces 61.8% back from P2 toward P1:
 *       - Bottom->Top (bullish): 0 at top, 0.618 lower (buy pullback zone), 1 at bottom
 *       - Top->Bottom (bearish): 0 at bottom, 0.618 higher (sell pullback zone), 1 at top
 * - Reverse (reverse=true): swaps 0 <-> 1 (0 at startPrice, 1 at endPrice).
 */
export function calcFibLevelPrice(
  startPrice: number,
  endPrice: number,
  level: number,
  reverse = false,
): number {
  return reverse
    ? startPrice + (endPrice - startPrice) * level
    : endPrice + (startPrice - endPrice) * level;
}

export function loadSavedFibTemplate(): FibTemplateConfig {
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(FIB_TEMPLATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.fibLevels) && parsed.fibLevels.length > 0) {
          return {
            fibLevels: parsed.fibLevels
              .filter((l: any) => l && Number.isFinite(Number(l.value)))
              .map((l: any) => ({
                value: Number(l.value),
                visible: Boolean(l.visible),
                color: typeof l.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(l.color) ? l.color : '#64748B',
              })),
            showPrice: parsed.showPrice !== false,
            showFibBg: Boolean(parsed.showFibBg),
          };
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    fibLevels: DEFAULT_FIBONACCI_LEVELS.map((l) => ({ ...l })),
    showPrice: true,
    showFibBg: false,
  };
}

export function saveFibTemplate(tpl: FibTemplateConfig): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(FIB_TEMPLATE_KEY, JSON.stringify(tpl));
    }
  } catch {
    // ignore storage errors
  }
}

export interface OverlayDrawingItem {
  id: string;
  type: string;
  startTime?: number;
  startPrice?: number;
  endTime?: number;
  endPrice?: number;
  price?: number;
  time?: number;
  slPrice?: number;
  tpPrice?: number;
  lockRR?: boolean;
  color?: string;
  label?: string;
  text?: string;
  fontSize?: number;
  showBackground?: boolean;
  showPrice?: boolean;
  showFibBg?: boolean;
  reverse?: boolean;
  fibLevels?: FibLevelConfig[];
}

function measureTextAnnotationBox(
  ctx: CanvasRenderingContext2D,
  d: OverlayDrawingItem,
): { lines: string[]; fontSize: number; lineH: number; padX: number; padY: number; w: number; h: number } {
  const raw = String(d.text ?? d.label ?? 'Catatan');
  const lines = raw.split('\n').map((s) => (s.length > 0 ? s : ' '));
  const fontSize = Math.max(9, Math.min(28, Number(d.fontSize) || 12));
  const lineH = Math.round(fontSize * 1.32);
  const padX = 7;
  const padY = 4;
  ctx.save();
  ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
  let maxW = 24;
  for (const line of lines) {
    const lw = ctx.measureText(line).width;
    if (lw > maxW) maxW = lw;
  }
  ctx.restore();
  return {
    lines,
    fontSize,
    lineH,
    padX,
    padY,
    w: Math.ceil(maxW + padX * 2),
    h: Math.ceil(lines.length * lineH + padY * 2),
  };
}

function hexToRgba(hex: string | undefined, alpha: number, fallback: string): string {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return fallback;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export type DrawingHandleType = 'P1' | 'P2' | 'ENTRY' | 'SL' | 'TP' | 'WIDTH' | 'WIDTH_LEFT' | 'MOVE_ALL';

export interface ChartCoordMapper {
  timeMsToX: (timeMs: number) => number | null;
  xToTimeMs: (x: number) => number | null;
  priceToY: (price: number) => number | null;
  yToPrice: (y: number) => number | null;
  width: number;
  height: number;
  plotWidth: number;
  plotHeight: number;
  barSpacingPx: number;
  tfSec: number;
}

export function getTimeframeSeconds(tf: ChartTimeframe | string): number {
  switch (String(tf).toUpperCase()) {
    case 'M1': return 60;
    case 'M5': return 300;
    case 'M15': return 900;
    case 'M30': return 1800;
    case 'H1': return 3600;
    case 'H4': return 14400;
    case 'D1': return 86400;
    default: return 60;
  }
}

/**
 * Builds a bidirectional coordinate mapper between (timeMs, price) and canvas (x, y)
 * that smoothly handles points outside the loaded candle range (e.g. future whitespace).
 */
export function createChartCoordMapper(
  chart: IChartApi,
  series: ISeriesApi<'Candlestick'>,
  sortedTimesSec: number[],
  timeframe: ChartTimeframe | string,
  width: number,
  height: number
): ChartCoordMapper {
  const timeScale = chart.timeScale();
  const tfSec = getTimeframeSeconds(timeframe);
  const plotWidth = Math.max(40, width - chart.priceScale('right').width());
  const plotHeight = Math.max(40, height - 26);

  const timeMsToLogical = (timeMs: number): number | null => {
    const n = sortedTimesSec.length;
    if (n === 0) return null;
    const targetSec = timeMs / 1000;
    if (targetSec < sortedTimesSec[0]) {
      return (targetSec - sortedTimesSec[0]) / tfSec;
    }
    const lastBar = sortedTimesSec[n - 1];
    if (targetSec >= lastBar) {
      // Snap to the latest live bar when timestamp lies inside its active timeframe bucket
      if (targetSec < lastBar + tfSec) return n - 1;
      return (n - 1) + (targetSec - lastBar) / tfSec;
    }
    let lo = 0;
    let hi = n - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const v = sortedTimesSec[mid];
      if (v === targetSec) return mid;
      if (v < targetSec) lo = mid + 1;
      else hi = mid - 1;
    }
    // Snap to containing candle bar (leftIdx) so M1 drawings stay aligned on M5/M15/H1/H4/D1 (TradingView behavior)
    return Math.max(0, hi);
  };

  let barSpacingPx = 10;
  if (sortedTimesSec.length >= 2) {
    const iB = sortedTimesSec.length - 1;
    const iA = iB - 1;
    const xA = timeScale.logicalToCoordinate(iA as Logical);
    const xB = timeScale.logicalToCoordinate(iB as Logical);
    if (xA !== null && xB !== null && Math.abs(xB - xA) > 0.5) {
      barSpacingPx = Math.abs(xB - xA);
    }
  } else {
    const optSpacing = timeScale.options().barSpacing;
    if (typeof optSpacing === 'number' && optSpacing > 0.5) barSpacingPx = optSpacing;
  }

  const timeMsToX = (timeMs: number): number | null => {
    const sec = Math.round(timeMs / 1000) as UTCTimestamp;
    const direct = timeScale.timeToCoordinate(sec);
    if (direct !== null) return direct;
    const logical = timeMsToLogical(timeMs);
    if (logical === null || !Number.isFinite(logical)) return null;
    const n = sortedTimesSec.length;
    if (n === 0) return null;
    // lightweight-charts v5 _internal_indexToCoordinate() returns 0 (not null!) for non-integer logical indices.
    // Always pass integer indices and linearly interpolate/extrapolate fractional positions.
    if (Number.isInteger(logical)) {
      return timeScale.logicalToCoordinate(logical as Logical);
    }
    const floorIdx = Math.floor(logical);
    const ceilIdx = Math.ceil(logical);
    const xFloor = timeScale.logicalToCoordinate(floorIdx as Logical);
    const xCeil = timeScale.logicalToCoordinate(ceilIdx as Logical);
    if (xFloor !== null && xCeil !== null && Math.abs(xCeil - xFloor) > 0.01) {
      return xFloor + (logical - floorIdx) * (xCeil - xFloor);
    }
    const anchorIdx = Math.max(0, Math.min(n - 1, Math.round(logical)));
    const xAnchor = timeScale.logicalToCoordinate(anchorIdx as Logical);
    if (xAnchor === null) return null;
    return xAnchor + (logical - anchorIdx) * barSpacingPx;
  };

  const xToTimeMs = (x: number): number | null => {
    const direct = timeScale.coordinateToTime(x);
    if (typeof direct === 'number') return direct * 1000;
    const logical = timeScale.coordinateToLogical(x);
    const n = sortedTimesSec.length;
    if (logical === null || n === 0) return null;
    if (logical <= 0) {
      return (sortedTimesSec[0] + logical * tfSec) * 1000;
    }
    if (logical >= n - 1) {
      return (sortedTimesSec[n - 1] + (logical - (n - 1)) * tfSec) * 1000;
    }
    const i0 = Math.floor(logical);
    const i1 = Math.min(n - 1, i0 + 1);
    const frac = logical - i0;
    const sec = sortedTimesSec[i0] + frac * (sortedTimesSec[i1] - sortedTimesSec[i0]);
    return sec * 1000;
  };

  return {
    timeMsToX,
    xToTimeMs,
    priceToY: (price: number) => series.priceToCoordinate(price),
    yToPrice: (y: number) => series.coordinateToPrice(y),
    width,
    height,
    plotWidth,
    plotHeight,
    barSpacingPx,
    tfSec,
  };
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export interface OverlayCandlePoint {
  timeMs: number;
  high: number;
  low: number;
  close: number;
}

export interface PositionProgressResult {
  entered: boolean;
  status: 'PENDING' | 'OPEN' | 'TP' | 'SL';
  entryTimeMs: number;
  exitTimeMs: number;
  exitPrice: number;
  pnlR: number;
}

export function evaluatePositionToolProgress(
  type: 'long_position' | 'short_position',
  startTimeMs: number,
  endTimeMs: number,
  entryPrice: number,
  slPrice: number,
  tpPrice: number,
  candles: OverlayCandlePoint[],
  tfSec = 60
): PositionProgressResult {
  const empty: PositionProgressResult = {
    entered: false,
    status: 'PENDING',
    entryTimeMs: startTimeMs,
    exitTimeMs: startTimeMs,
    exitPrice: entryPrice,
    pnlR: 0,
  };
  if (
    !candles ||
    candles.length === 0 ||
    !(entryPrice > 0) ||
    !(slPrice > 0) ||
    !(tpPrice > 0) ||
    endTimeMs < startTimeMs
  ) {
    return empty;
  }

  const tfMs = Math.max(1, tfSec) * 1000;
  const endBound = endTimeMs + 1000;

  // Binary search first candle whose interval [barStart, barStart + tfMs) overlaps startTimeMs
  let lo = 0;
  let hi = candles.length - 1;
  let startIdx = candles.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].timeMs + tfMs > startTimeMs) {
      startIdx = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  if (startIdx >= candles.length) return empty;

  const isLong = type === 'long_position';
  const riskDist = Math.abs(entryPrice - slPrice);

  let entered = false;
  let status: 'PENDING' | 'OPEN' | 'TP' | 'SL' = 'PENDING';
  let entryTimeMs = startTimeMs;
  let exitTimeMs = startTimeMs;
  let exitPrice = entryPrice;

  for (let i = startIdx; i < candles.length; i++) {
    const c = candles[i];
    if (c.timeMs > endBound) break;

    if (!entered) {
      const prev = i > 0 ? candles[i - 1] : null;
      const touched = c.low <= entryPrice && c.high >= entryPrice;
      const gappedThrough =
        i > startIdx &&
        prev !== null &&
        ((prev.close > entryPrice && c.low <= entryPrice) ||
          (prev.close < entryPrice && c.high >= entryPrice));
      if (!touched && !gappedThrough) continue;

      entered = true;
      status = 'OPEN';
      entryTimeMs = c.timeMs;
      exitTimeMs = c.timeMs;
      exitPrice = c.close;
    } else {
      exitTimeMs = c.timeMs;
    }

    const hitSl = isLong ? c.low <= slPrice : c.high >= slPrice;
    const hitTp = isLong ? c.high >= tpPrice : c.low <= tpPrice;
    if (hitSl) {
      status = 'SL';
      exitPrice = slPrice;
      break;
    }
    if (hitTp) {
      status = 'TP';
      exitPrice = tpPrice;
      break;
    }
    exitPrice = c.close;
  }

  if (!entered) return empty;

  const delta = isLong ? exitPrice - entryPrice : entryPrice - exitPrice;
  const pnlR = riskDist > 0 ? delta / riskDist : 0;
  return { entered, status, entryTimeMs, exitTimeMs, exitPrice, pnlR };
}

export interface HoveredDrawingState {
  drawingId: string;
  handleType: DrawingHandleType;
}

export function renderDrawingsOnCanvas(
  ctx: CanvasRenderingContext2D,
  mapper: ChartCoordMapper,
  drawings: OverlayDrawingItem[],
  draft: OverlayDrawingItem | null,
  measureBox: OverlayDrawingItem | null,
  selectedDrawingId: string | null | undefined,
  formatPrice: (p: number) => string,
  candles: OverlayCandlePoint[] = [],
  hoveredDrawing?: HoveredDrawingState | null
) {
  const list: OverlayDrawingItem[] = [...drawings];
  if (draft) list.push(draft);
  if (measureBox) list.push(measureBox);
  if (list.length === 0) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, mapper.plotWidth, mapper.plotHeight);
  ctx.clip();

  for (const d of list) {
    const isSel = selectedDrawingId === d.id;
    const stroke = d.color || (isSel ? '#2563EB' : '#1E293B');
    ctx.strokeStyle = stroke;
    ctx.lineWidth = isSel ? 2.5 : 1.75;
    ctx.setLineDash([]);

    if (d.type === 'hline' && d.price != null) {
      const y = mapper.priceToY(d.price);
      if (y === null || y < -40 || y > mapper.plotHeight + 40) continue;
      ctx.strokeStyle = d.color || (isSel ? '#2563EB' : '#D97706');
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(mapper.plotWidth, y);
      ctx.stroke();

      // Label tag inside right plot border
      const label = d.label ? `${d.label} ${formatPrice(d.price)}` : formatPrice(d.price);
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      const w = ctx.measureText(label).width + 10;
      ctx.fillStyle = isSel ? '#2563EB' : (d.color || '#D97706');
      ctx.fillRect(mapper.plotWidth - w - 4, y - 9, w, 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mapper.plotWidth - w / 2 - 4, y);

      if (isSel) {
        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.arc(mapper.plotWidth / 2, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else if (d.type === 'text' && (d.time != null || d.startTime != null) && (d.price != null || d.startPrice != null)) {
      const tx = mapper.timeMsToX((d.time ?? d.startTime)!);
      const ty = mapper.priceToY((d.price ?? d.startPrice)!);
      if (tx === null || ty === null || tx < -200 || tx > mapper.plotWidth + 200 || ty < -100 || ty > mapper.plotHeight + 100) {
        continue;
      }
      const box = measureTextAnnotationBox(ctx, d);
      const textColor = d.color || '#121212';
      const showBg = d.showBackground !== false;
      ctx.save();
      if (showBg) {
        ctx.fillStyle = isSel ? 'rgba(235, 242, 255, 0.96)' : 'rgba(255, 255, 255, 0.92)';
        ctx.strokeStyle = isSel ? '#2563EB' : textColor;
        ctx.lineWidth = isSel ? 2 : 1.25;
        ctx.beginPath();
        ctx.roundRect(tx, ty - box.h / 2, box.w, box.h, 4);
        ctx.fill();
        ctx.stroke();
      } else if (isSel) {
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(tx - 2, ty - box.h / 2 - 2, box.w + 4, box.h + 4);
        ctx.setLineDash([]);
      }
      ctx.fillStyle = textColor;
      ctx.font = `700 ${box.fontSize}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      box.lines.forEach((line, idx) => {
        ctx.fillText(line, tx + box.padX, ty - box.h / 2 + box.padY + idx * box.lineH + 1);
      });
      if (isSel) {
        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.arc(tx, ty, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    } else if (d.type === 'vline' && d.time != null) {
      const x = mapper.timeMsToX(d.time);
      if (x === null || x < -40 || x > mapper.plotWidth + 40) continue;
      ctx.strokeStyle = d.color || (isSel ? '#2563EB' : '#7C3AED');
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, mapper.plotHeight);
      ctx.stroke();

      if (isSel) {
        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.arc(x, mapper.plotHeight / 2, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else if (
      (d.type === 'trendline' || d.type === 'rect' || d.type === 'fibonacci' || d.type === 'measure') &&
      d.startTime != null &&
      d.startPrice != null &&
      d.endTime != null &&
      d.endPrice != null
    ) {
      const x1 = mapper.timeMsToX(d.startTime);
      const y1 = mapper.priceToY(d.startPrice);
      const x2 = mapper.timeMsToX(d.endTime);
      const y2 = mapper.priceToY(d.endPrice);
      if (x1 === null || y1 === null || x2 === null || y2 === null) continue;

      if (d.type === 'trendline') {
        ctx.strokeStyle = d.color || (isSel ? '#2563EB' : '#0F172A');
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        if (d.label) {
          const isSwingTag = /^(HH|HL|LH|LL)$/i.test(d.label.trim());
          const lx = isSwingTag ? x2 : (x1 + x2) / 2;
          const ly = isSwingTag ? (d.endPrice >= d.startPrice ? y2 - 11 : y2 + 11) : (y1 + y2) / 2 - 9;
          ctx.save();
          ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
          const tw = ctx.measureText(d.label).width + 8;
          ctx.fillStyle = d.color || '#121212';
          ctx.beginPath();
          ctx.roundRect(lx - tw / 2, ly - 7, tw, 14, 3);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(d.label, lx, ly);
          ctx.restore();
        }

        if (isSel) {
          [{ x: x1, y: y1 }, { x: x2, y: y2 }].forEach(({ x, y }) => {
            ctx.fillStyle = '#2563EB';
            ctx.beginPath();
            ctx.arc(x, y, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2;
            ctx.stroke();
          });
        }
      } else if (d.type === 'rect') {
        const rx = Math.min(x1, x2);
        const ry = Math.min(y1, y2);
        const rw = Math.abs(x2 - x1);
        const rh = Math.abs(y2 - y1);
        ctx.fillStyle = isSel ? 'rgba(37, 99, 235, 0.16)' : hexToRgba(d.color, 0.14, 'rgba(217, 119, 6, 0.14)');
        ctx.strokeStyle = d.color || (isSel ? '#2563EB' : '#D97706');
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);

        if (d.label) {
          ctx.save();
          ctx.font = 'bold 9px "JetBrains Mono", monospace';
          const tw = ctx.measureText(d.label).width + 8;
          ctx.fillStyle = d.color || '#D97706';
          ctx.fillRect(rx + 2, ry + 2, tw, 14);
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(d.label, rx + 6, ry + 9);
          ctx.restore();
        }

        if (isSel) {
          [{ x: x1, y: y1 }, { x: x2, y: y2 }].forEach(({ x, y }) => {
            ctx.fillStyle = '#2563EB';
            ctx.beginPath();
            ctx.arc(x, y, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2;
            ctx.stroke();
          });
        }
      } else if (d.type === 'measure') {
        const rx = Math.min(x1, x2);
        const ry = Math.min(y1, y2);
        const rw = Math.abs(x2 - x1);
        const rh = Math.abs(y2 - y1);
        // Viewport culling: never clamp phantom ruler info badge onto chart edges when off-screen
        if (rx >= mapper.plotWidth - 2 || rx + rw <= 2 || ry >= mapper.plotHeight + 20 || ry + rh <= -20) {
          continue;
        }
        const dPrice = d.endPrice - d.startPrice;
        const isUp = dPrice >= 0;
        ctx.fillStyle = isUp ? 'rgba(5, 150, 105, 0.14)' : 'rgba(220, 38, 38, 0.14)';
        ctx.strokeStyle = isUp ? '#059669' : '#DC2626';
        ctx.lineWidth = 1.5;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);

        const pPct = d.startPrice !== 0 ? ((dPrice / d.startPrice) * 100).toFixed(2) : '0.00';
        const dBars = Math.max(1, Math.round(Math.abs(x2 - x1) / Math.max(2, mapper.barSpacingPx)));
        const boxW = 152;
        const boxH = 40;
        const cx = Math.min(mapper.plotWidth - boxW / 2 - 8, Math.max(boxW / 2 + 8, (x1 + x2) / 2));
        const cy = Math.min(mapper.plotHeight - boxH / 2 - 8, Math.max(boxH / 2 + 8, (y1 + y2) / 2));

        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 4);
        ctx.fill();
        ctx.strokeStyle = isUp ? '#10B981' : '#EF4444';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = isUp ? '#34D399' : '#FCA5A5';
        ctx.font = 'bold 10.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${isUp ? '+' : ''}${formatPrice(dPrice)} (${pPct}%)`, cx, cy - 8);
        ctx.fillStyle = '#CBD5E1';
        ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
        ctx.fillText(`${dBars} bars`, cx, cy + 9);
      } else {
        // TradingView-Style Fibonacci Retracement (default: NO background fill, crisp lines ONLY, right-side labels!)
        // 0% sits at P2 (endPrice) and 100% at P1 (startPrice) — retraces back toward origin in BOTH drag directions.
        const levels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIBONACCI_LEVELS;
        const reverse = Boolean(d.reverse);
        const lx = Math.min(x1, x2);
        const rx = Math.max(x1, x2);
        const showPrice = d.showPrice !== false;
        const visLevels = levels.filter((l) => l.visible).sort((a, b) => a.value - b.value);
        const rawRight = Math.max(rx + 36, rx + (rx - lx) * 0.22);

        // Strict horizontal viewport culling: never clamp phantom labels onto the right/left edge when Fibo is off-screen!
        if (lx >= mapper.plotWidth - 2 || rawRight <= 2) {
          continue;
        }

        // Compute Y coordinates once & cull if every visible level is strictly outside the vertical viewport
        const mappedLevels = visLevels
          .map((fl) => {
            const price = calcFibLevelPrice(d.startPrice!, d.endPrice!, fl.value, reverse);
            const fy = mapper.priceToY(price);
            return fy === null ? null : { fl, price, fy };
          })
          .filter((item): item is { fl: FibLevelConfig; price: number; fy: number } => item !== null);
        if (mappedLevels.length === 0) continue;
        const anyLevelInVertView = mappedLevels.some((m) => m.fy >= -12 && m.fy <= mapper.plotHeight + 12);
        if (!anyLevelInVertView) continue;

        // Reserve room on the right side so labels ("0.618 (45210.50)") stay cleanly inside plotWidth
        ctx.save();
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        let maxLabelW = 48;
        for (const m of mappedLevels) {
          const txt = showPrice ? `${formatFibRatio(m.fl.value)} (${formatPrice(m.price)})` : formatFibRatio(m.fl.value);
          const tw = ctx.measureText(txt).width;
          if (tw > maxLabelW) maxLabelW = tw;
        }
        ctx.restore();

        const visLx = Math.max(0, lx);
        const maxLineEnd = mapper.plotWidth - maxLabelW - 12;
        const lineEnd = maxLineEnd > visLx + 24 ? Math.min(rawRight, maxLineEnd) : Math.min(rawRight, mapper.plotWidth - 4);
        const canDrawRightLabels = lineEnd > 8 && lineEnd <= mapper.plotWidth - maxLabelW - 8;

        ctx.save();
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.42)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();

        // Optional background fill ONLY when user explicitly enables showFibBg in Fib Settings
        if (d.showFibBg === true) {
          for (let bi = 0; bi < mappedLevels.length - 1; bi++) {
            const mA = mappedLevels[bi];
            const mB = mappedLevels[bi + 1];
            const topY = Math.min(mA.fy, mB.fy);
            const bandH = Math.abs(mA.fy - mB.fy);
            if (Math.abs(mA.fl.value - 0.618) < 0.02 || Math.abs(mB.fl.value - 0.705) < 0.02) {
              ctx.fillStyle = 'rgba(5, 150, 105, 0.11)';
            } else {
              ctx.fillStyle = 'rgba(37, 99, 235, 0.05)';
            }
            ctx.fillRect(visLx, topY, Math.max(0, lineEnd - visLx), bandH);
          }
        }

        // Draw all horizontal Fibo lines cleanly clipped to visible plotWidth
        mappedLevels.forEach(({ fl, fy }) => {
          if (fy < -12 || fy > mapper.plotHeight + 12) return;
          const color = fl.color || '#64748B';
          ctx.strokeStyle = color;
          ctx.lineWidth = isSel ? 1.8 : 1.35;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(visLx, fy);
          ctx.lineTo(lineEnd, fy);
          ctx.stroke();
        });

        // Draw right-side labels with vertical collision avoidance (key levels 0, 1, 0.618, 0.705, 0.5 win)
        if (canDrawRightLabels) {
          const priorityScore = (v: number) => {
            if (Math.abs(v - 0) < 0.001 || Math.abs(v - 1) < 0.001) return 100;
            if (Math.abs(v - 0.618) < 0.002 || Math.abs(v - 0.705) < 0.002) return 90;
            if (Math.abs(v - 0.5) < 0.002) return 80;
            return 50;
          };
          const placedYs: number[] = [];
          const labelOrder = [...mappedLevels]
            .filter((m) => m.fy >= 8 && m.fy <= mapper.plotHeight - 8)
            .sort((a, b) => priorityScore(b.fl.value) - priorityScore(a.fl.value) || a.fy - b.fy);

          ctx.font = 'bold 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          const lblX = Math.min(mapper.plotWidth - maxLabelW - 4, lineEnd + 6);

          for (const { fl, price, fy } of labelOrder) {
            if (placedYs.some((py) => Math.abs(py - fy) < 13)) continue;
            placedYs.push(fy);
            const color = fl.color || '#64748B';
            const labelTxt = showPrice ? `${formatFibRatio(fl.value)} (${formatPrice(price)})` : formatFibRatio(fl.value);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
            const tw = ctx.measureText(labelTxt).width;
            ctx.fillRect(lblX - 2, fy - 7, tw + 4, 14);
            ctx.fillStyle = color;
            ctx.fillText(labelTxt, lblX, fy + 0.5);
          }
        }

        if (isSel) {
          [{ x: x1, y: y1, label: 'P1' }, { x: x2, y: y2, label: 'P2' }].forEach(({ x, y, label }) => {
            ctx.fillStyle = '#2563EB';
            ctx.beginPath();
            ctx.arc(x, y, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = '#1E3A8A';
            ctx.font = 'bold 9px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(label, x, y - 8);
          });
        }
      }
    } else if (
      (d.type === 'long_position' || d.type === 'short_position') &&
      d.startTime != null &&
      d.startPrice != null &&
      d.slPrice != null &&
      d.tpPrice != null
    ) {
      const px = mapper.timeMsToX(d.startTime);
      const eY = mapper.priceToY(d.startPrice);
      const slY = mapper.priceToY(d.slPrice);
      const tpY = mapper.priceToY(d.tpPrice);
      if (px === null || eY === null || slY === null || tpY === null) continue;

      const rawEndX = d.endTime != null ? mapper.timeMsToX(d.endTime) : null;
      // Skip drawings fully outside horizontal viewport so Math.max(40, ...) never leaves a phantom stub on x=0
      if (px > mapper.plotWidth) continue;
      if (rawEndX !== null && rawEndX < 0) continue;
      const boxW = rawEndX !== null ? Math.max(40, rawEndX - px) : 160;
      if (px + boxW <= 0) continue;
      const effectiveEndTimeMs = d.endTime != null ? d.endTime : (mapper.xToTimeMs(px + boxW) ?? d.startTime);

      const isLong = d.type === 'long_position';
      const rPts = Math.abs(d.startPrice - d.slPrice);
      const rwPts = Math.abs(d.tpPrice - d.startPrice);
      const rr = rPts > 0 ? (rwPts / rPts).toFixed(2) : '0.00';

      // Base translucent target zones (lighter so active candle-tracked area pops clearly like TradingView)
      const profTop = Math.min(eY, tpY);
      const profH = Math.max(2, Math.abs(tpY - eY));
      ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
      ctx.fillRect(px, profTop, boxW, profH);

      const riskTop = Math.min(eY, slY);
      const riskH = Math.max(2, Math.abs(slY - eY));
      ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.fillRect(px, riskTop, boxW, riskH);

      // TradingView-style active darkened area tracking candles after entry is touched
      const progress = evaluatePositionToolProgress(
        isLong ? 'long_position' : 'short_position',
        d.startTime,
        effectiveEndTimeMs,
        d.startPrice,
        d.slPrice,
        d.tpPrice,
        candles,
        mapper.tfSec
      );
      if (progress.entered) {
        const rawExitX = mapper.timeMsToX(progress.exitTimeMs) ?? px;
        const dotX = Math.max(px + 3, Math.min(px + boxW - 3, rawExitX));
        const minBoxPrice = Math.min(d.startPrice, d.slPrice, d.tpPrice);
        const maxBoxPrice = Math.max(d.startPrice, d.slPrice, d.tpPrice);
        const clampedExit = Math.max(minBoxPrice, Math.min(maxBoxPrice, progress.exitPrice));
        const exitY = mapper.priceToY(clampedExit);

        if (exitY !== null) {
          const boxTop = Math.min(profTop, riskTop);
          const boxBottom = Math.max(profTop + profH, riskTop + riskH);

          // Darker PnL fill spanning the full horizontal width of the box, following candle price
          const isProfit = isLong ? clampedExit >= d.startPrice : clampedExit <= d.startPrice;
          const fillTop = Math.min(eY, exitY);
          const fillH = Math.max(2, Math.abs(exitY - eY));
          ctx.fillStyle = isProfit ? 'rgba(5, 150, 105, 0.38)' : 'rgba(220, 38, 38, 0.38)';
          ctx.fillRect(px, fillTop, boxW, fillH);

          // Horizontal dashed tracking line spanning full box width at live/exit candle price
          ctx.save();
          ctx.strokeStyle = isProfit ? 'rgba(6, 95, 70, 0.85)' : 'rgba(153, 27, 27, 0.85)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(px, exitY);
          ctx.lineTo(px + boxW, exitY);
          ctx.stroke();
          ctx.setLineDash([]);

          // Endpoint dot marking the active/exit candle along the horizontal level
          ctx.fillStyle = isProfit ? '#059669' : '#DC2626';
          ctx.beginPath();
          ctx.arc(dotX, exitY, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.25;
          ctx.stroke();

          // Compact status pill right-aligned inside the box (TP HIT / SL HIT / live R)
          const pillLabel =
            progress.status === 'TP'
              ? 'TP HIT'
              : progress.status === 'SL'
                ? 'SL HIT'
                : `${progress.pnlR >= 0 ? '+' : ''}${progress.pnlR.toFixed(2)}R`;
          ctx.font = 'bold 9px "JetBrains Mono", monospace';
          const pillW = ctx.measureText(pillLabel).width + 10;
          const pillH = 15;
          const visBoxRight = Math.min(px + boxW, mapper.plotWidth);
          const pillX = Math.max(px + 4, visBoxRight - pillW - 6);
          const pillY = exitY < eY
            ? Math.max(boxTop + 3, exitY - pillH - 4)
            : Math.min(boxBottom - pillH - 3, exitY + 4);
          ctx.fillStyle = isProfit ? 'rgba(6, 95, 70, 0.52)' : 'rgba(153, 27, 27, 0.52)';
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 3);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pillLabel, pillX + pillW / 2, pillY + pillH / 2);
          ctx.restore();
        }
      }

      // Clamp visible anchor positions so labels & handles remain usable when a wide box extends past viewport edges
      const visLeft = Math.max(0, px);
      const visRight = Math.min(mapper.plotWidth, px + boxW);
      const visW = Math.max(0, visRight - visLeft);
      const isBoxHovered = hoveredDrawing?.drawingId === d.id;
      const activeH = isBoxHovered ? hoveredDrawing?.handleType ?? null : null;

      // Crisp slim outer borders drawn above fills (subtle brighten on hover)
      const baseBorderW = isSel || activeH === 'MOVE_ALL' ? 1.25 : 0.9;
      ctx.strokeStyle = isSel || isBoxHovered ? 'rgba(5, 150, 105, 0.9)' : 'rgba(5, 150, 105, 0.65)';
      ctx.lineWidth = activeH === 'TP' ? 1.75 : baseBorderW;
      ctx.strokeRect(px, profTop, boxW, profH);
      ctx.strokeStyle = isSel || isBoxHovered ? 'rgba(220, 38, 38, 0.9)' : 'rgba(220, 38, 38, 0.65)';
      ctx.lineWidth = activeH === 'SL' ? 1.75 : baseBorderW;
      ctx.strokeRect(px, riskTop, boxW, riskH);

      // Highlight hovered left/right resize vertical edge
      const boxTopEdge = Math.min(profTop, riskTop);
      const boxBotEdge = Math.max(profTop + profH, riskTop + riskH);
      if (activeH === 'WIDTH_LEFT' && px >= -2 && px <= mapper.plotWidth + 2) {
        ctx.save();
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, boxTopEdge);
        ctx.lineTo(px, boxBotEdge);
        ctx.stroke();
        ctx.restore();
      }
      if (activeH === 'WIDTH' && px + boxW >= -2 && px + boxW <= mapper.plotWidth + 2) {
        ctx.save();
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px + boxW, boxTopEdge);
        ctx.lineTo(px + boxW, boxBotEdge);
        ctx.stroke();
        ctx.restore();
      }

      // High-contrast slim Entry line (crisp navy-slate over both green & red fills without looking thick)
      ctx.strokeStyle = activeH === 'ENTRY' ? '#1D4ED8' : isSel ? '#0F172A' : 'rgba(15, 23, 42, 0.88)';
      ctx.lineWidth = activeH === 'ENTRY' ? 1.75 : isSel ? 1.25 : 1;
      ctx.beginPath();
      ctx.moveTo(px, eY);
      ctx.lineTo(px + boxW, eY);
      ctx.stroke();

      // Subtle semi-transparent RR tag pinned to visible top-left (never centered on Entry line or below)
      if (visW >= 58) {
        const rrText = `RR 1:${rr}`;
        ctx.font = 'bold 9px "JetBrains Mono", monospace';
        const badgeW = Math.min(visW, ctx.measureText(rrText).width + 10);
        const badgeH = 15;
        const rrX = visLeft + (px < 0 ? 4 : 0);
        const rrY = boxTopEdge >= badgeH + 4 ? boxTopEdge - badgeH - 3 : boxTopEdge + 3;
        ctx.fillStyle = isSel || isBoxHovered ? 'rgba(15, 23, 42, 0.62)' : 'rgba(15, 23, 42, 0.36)';
        ctx.beginPath();
        ctx.roundRect(rrX, rrY, badgeW, badgeH, 3);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(rrText, rrX + badgeW / 2, rrY + badgeH / 2);
      }

      // Subtle slightly-transparent TP / SL labels tucked near visible outer corners (not centered)
      if (profH > 16 && visW >= 90) {
        ctx.fillStyle = activeH === 'TP' ? 'rgba(6, 95, 70, 0.9)' : 'rgba(6, 95, 70, 0.56)';
        ctx.font = 'bold 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        const tpOnTop = tpY < eY;
        ctx.textBaseline = tpOnTop ? 'top' : 'bottom';
        ctx.fillText(`TP +${formatPrice(rwPts)}`, visLeft + 6, tpOnTop ? tpY + 4 : tpY - 4);
      }
      if (riskH > 16 && visW >= 90) {
        ctx.fillStyle = activeH === 'SL' ? 'rgba(153, 27, 27, 0.9)' : 'rgba(153, 27, 27, 0.56)';
        ctx.font = 'bold 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        const slOnTop = slY < eY;
        ctx.textBaseline = slOnTop ? 'top' : 'bottom';
        ctx.fillText(`SL -${formatPrice(rPts)}`, visLeft + 6, slOnTop ? slY + 4 : slY - 4);
      }

      // Show interactive handles when selected OR hovered, with soft halo on the exact hovered handle
      if ((isSel || isBoxHovered) && visW >= 32) {
        const hx = Math.max(16, Math.min(mapper.plotWidth - 16, visLeft + Math.min(24, Math.max(14, visW * 0.35))));
        ([
          { key: 'TP' as DrawingHandleType, y: tpY, color: '#059669', halo: 'rgba(5, 150, 105, 0.28)', label: 'TP' },
          { key: 'ENTRY' as DrawingHandleType, y: eY, color: '#0F172A', halo: 'rgba(29, 78, 216, 0.28)', label: 'EN' },
          { key: 'SL' as DrawingHandleType, y: slY, color: '#DC2626', halo: 'rgba(220, 38, 38, 0.28)', label: 'SL' },
        ]).forEach(({ key, y: hy, color, halo, label }) => {
          const hOn = activeH === key;
          const r = hOn ? 8 : isSel ? 6.5 : 5.5;
          if (hOn) {
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(hx, hy, r + 4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = key === 'ENTRY' && hOn ? '#1D4ED8' : color;
          ctx.beginPath();
          ctx.arc(hx, hy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          if (isSel || hOn) {
            ctx.fillStyle = '#FFFFFF';
            ctx.font = 'bold 7px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, hx, hy);
          }
        });

        // Left & right horizontal resize handles (drawn when visible in viewport)
        ([
          { key: 'WIDTH_LEFT' as DrawingHandleType, wx: px },
          { key: 'WIDTH' as DrawingHandleType, wx: px + boxW },
        ]).forEach(({ key, wx }) => {
          if (wx < -2 || wx > mapper.plotWidth + 2) return;
          const hOn = activeH === key;
          const r = hOn ? 7 : isSel ? 5.5 : 4.5;
          if (hOn) {
            ctx.fillStyle = 'rgba(37, 99, 235, 0.28)';
            ctx.beginPath();
            ctx.arc(wx, eY, r + 4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#2563EB';
          ctx.beginPath();
          ctx.arc(wx, eY, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        });
      }
    }
  }

  ctx.restore();
}

export function hitTestDrawings(
  x: number,
  y: number,
  mapper: ChartCoordMapper,
  drawings: OverlayDrawingItem[],
  selectedDrawingId: string | null | undefined,
  options?: { touch?: boolean }
): { drawing: OverlayDrawingItem; handleType: DrawingHandleType } | null {
  if (x < 0 || x > mapper.plotWidth || y < 0 || y > mapper.plotHeight) return null;
  const isTouch = Boolean(options?.touch);
  const THRESH = isTouch ? 24 : 14;
  const HANDLE_R = isTouch ? 26 : 16;
  const EDGE_THRESH = isTouch ? 20 : 10;

  const checkItem = (d: OverlayDrawingItem, isSel: boolean): { drawing: OverlayDrawingItem; handleType: DrawingHandleType } | null => {
    if (d.type === 'hline' && d.price != null) {
      const dy = mapper.priceToY(d.price);
      if (dy !== null && Math.abs(y - dy) <= THRESH) {
        return { drawing: d, handleType: 'MOVE_ALL' };
      }
    } else if (d.type === 'text' && (d.time != null || d.startTime != null) && (d.price != null || d.startPrice != null)) {
      const tx = mapper.timeMsToX((d.time ?? d.startTime)!);
      const ty = mapper.priceToY((d.price ?? d.startPrice)!);
      if (tx === null || ty === null) return null;
      const lines = String(d.text ?? d.label ?? 'Catatan').split('\n');
      const fontSize = Math.max(9, Math.min(28, Number(d.fontSize) || 12));
      const lineH = Math.round(fontSize * 1.32);
      const maxChars = lines.reduce((m, l) => Math.max(m, l.length), 3);
      const estW = Math.max(40, maxChars * fontSize * 0.62 + 14);
      const estH = Math.max(20, lines.length * lineH + 8);
      const pad = isTouch ? 12 : 6;
      if (x >= tx - pad && x <= tx + estW + pad && y >= ty - estH / 2 - pad && y <= ty + estH / 2 + pad) {
        return { drawing: d, handleType: 'MOVE_ALL' };
      }
    } else if (d.type === 'vline' && d.time != null) {
      const dx = mapper.timeMsToX(d.time);
      if (dx !== null && Math.abs(x - dx) <= THRESH) {
        return { drawing: d, handleType: 'MOVE_ALL' };
      }
    } else if (
      (d.type === 'long_position' || d.type === 'short_position') &&
      d.startTime != null &&
      d.startPrice != null &&
      d.slPrice != null &&
      d.tpPrice != null
    ) {
      const px = mapper.timeMsToX(d.startTime);
      const eY = mapper.priceToY(d.startPrice);
      const slY = mapper.priceToY(d.slPrice);
      const tpY = mapper.priceToY(d.tpPrice);
      if (px === null || eY === null || slY === null || tpY === null) return null;
      const rawEndX = d.endTime != null ? mapper.timeMsToX(d.endTime) : null;
      if (px > mapper.plotWidth) return null;
      if (rawEndX !== null && rawEndX < 0) return null;
      const boxW = rawEndX !== null ? Math.max(40, rawEndX - px) : 160;
      if (px + boxW <= 0) return null;
      const visLeft = Math.max(0, px);
      const visRight = Math.min(mapper.plotWidth, px + boxW);
      const visW = Math.max(0, visRight - visLeft);
      if (visW <= 0) return null;
      const hx = Math.max(16, Math.min(mapper.plotWidth - 16, visLeft + Math.min(24, Math.max(14, visW * 0.35))));
      const minY = Math.min(tpY, slY, eY);
      const maxY = Math.max(tpY, slY, eY);

      // Left & right width resize handles checked FIRST so ENTRY/SL/TP never swallow edge drags
      if (px + boxW >= -2 && px + boxW <= mapper.plotWidth + 2 && (Math.hypot(x - (px + boxW), y - eY) <= HANDLE_R || (Math.abs(x - (px + boxW)) <= EDGE_THRESH && y >= minY - 6 && y <= maxY + 6))) {
        return { drawing: d, handleType: 'WIDTH' };
      }
      if (px >= -2 && px <= mapper.plotWidth + 2 && (Math.hypot(x - px, y - eY) <= HANDLE_R || (Math.abs(x - px) <= EDGE_THRESH && y >= minY - 6 && y <= maxY + 6))) {
        return { drawing: d, handleType: 'WIDTH_LEFT' };
      }
      if (Math.hypot(x - hx, y - tpY) <= HANDLE_R || (x >= visLeft + 8 && x <= visRight - 8 && Math.abs(y - tpY) <= THRESH)) {
        return { drawing: d, handleType: 'TP' };
      }
      if (Math.hypot(x - hx, y - slY) <= HANDLE_R || (x >= visLeft + 8 && x <= visRight - 8 && Math.abs(y - slY) <= THRESH)) {
        return { drawing: d, handleType: 'SL' };
      }
      if (Math.hypot(x - hx, y - eY) <= HANDLE_R || (x >= visLeft + 8 && x <= visRight - 8 && Math.abs(y - eY) <= THRESH)) {
        return { drawing: d, handleType: 'ENTRY' };
      }
      if ((!isTouch || isSel) && x >= visLeft && x <= visRight && y >= minY && y <= maxY) {
        return { drawing: d, handleType: 'MOVE_ALL' };
      }
    } else if (
      (d.type === 'trendline' || d.type === 'rect' || d.type === 'fibonacci') &&
      d.startTime != null &&
      d.startPrice != null &&
      d.endTime != null &&
      d.endPrice != null
    ) {
      const x1 = mapper.timeMsToX(d.startTime);
      const y1 = mapper.priceToY(d.startPrice);
      const x2 = mapper.timeMsToX(d.endTime);
      const y2 = mapper.priceToY(d.endPrice);
      if (x1 === null || y1 === null || x2 === null || y2 === null) return null;

      if (isSel || d.type !== 'rect') {
        if (Math.hypot(x - x1, y - y1) <= THRESH) return { drawing: d, handleType: 'P1' };
        if (Math.hypot(x - x2, y - y2) <= THRESH) return { drawing: d, handleType: 'P2' };
      }

      if (d.type === 'trendline') {
        if (pointToSegmentDist(x, y, x1, y1, x2, y2) <= THRESH) {
          return { drawing: d, handleType: 'MOVE_ALL' };
        }
      } else if (d.type === 'rect') {
        const minX = Math.min(x1, x2);
        const maxX = Math.max(x1, x2);
        const minY = Math.min(y1, y2);
        const maxY = Math.max(y1, y2);
        // On touch devices, only let unselected rectangles grab on their borders so interior touches still pan the chart cleanly
        if (isTouch && !isSel) {
          const nearVertEdge = (Math.abs(x - minX) <= EDGE_THRESH || Math.abs(x - maxX) <= EDGE_THRESH) && y >= minY - EDGE_THRESH && y <= maxY + EDGE_THRESH;
          const nearHorzEdge = (Math.abs(y - minY) <= EDGE_THRESH || Math.abs(y - maxY) <= EDGE_THRESH) && x >= minX - EDGE_THRESH && x <= maxX + EDGE_THRESH;
          if (nearVertEdge || nearHorzEdge) {
            return { drawing: d, handleType: 'MOVE_ALL' };
          }
        } else if (x >= minX - 8 && x <= maxX + 8 && y >= minY - 8 && y <= maxY + 8) {
          return { drawing: d, handleType: 'MOVE_ALL' };
        }
      } else if (d.type === 'fibonacci') {
        const lx = Math.min(x1, x2);
        const rx = Math.max(x1, x2);
        const rightExtent = Math.min(mapper.plotWidth - 4, Math.max(rx + 96, rx + (rx - lx) * 0.25 + 64));
        const levels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIBONACCI_LEVELS;
        const reverse = Boolean(d.reverse);
        if (x >= lx - 10 && x <= Math.max(lx + 40, rightExtent) + 10) {
          for (const fl of levels) {
            if (!fl.visible) continue;
            const fy = mapper.priceToY(calcFibLevelPrice(d.startPrice, d.endPrice, fl.value, reverse));
            if (fy !== null && Math.abs(y - fy) <= THRESH) {
              return { drawing: d, handleType: 'MOVE_ALL' };
            }
          }
        }
      }
    }
    return null;
  };

  if (selectedDrawingId) {
    const sel = drawings.find((d) => d.id === selectedDrawingId);
    if (sel) {
      const hit = checkItem(sel, true);
      if (hit) return hit;
    }
  }

  for (let i = drawings.length - 1; i >= 0; i--) {
    const d = drawings[i];
    if (d.id === selectedDrawingId) continue;
    const hit = checkItem(d, false);
    if (hit) return hit;
  }

  return null;
}

export function applyDrawingHandleDrag(
  initial: OverlayDrawingItem,
  handleType: DrawingHandleType,
  curTimeMs: number,
  curPrice: number,
  startTimeMs: number,
  startPrice: number,
  lockRR: boolean,
  stepPrice: (p: number) => number
): OverlayDrawingItem {
  const dTime = curTimeMs - startTimeMs;
  const dPrice = curPrice - startPrice;

  if (handleType === 'MOVE_ALL') {
    if (initial.type === 'hline') {
      return { ...initial, price: stepPrice((initial.price ?? 0) + dPrice) };
    }
    if (initial.type === 'vline') {
      return { ...initial, time: (initial.time ?? 0) + dTime };
    }
    if (initial.type === 'text') {
      const nextTime = (initial.time ?? initial.startTime ?? 0) + dTime;
      const nextPrice = stepPrice((initial.price ?? initial.startPrice ?? 0) + dPrice);
      return { ...initial, time: nextTime, startTime: nextTime, price: nextPrice, startPrice: nextPrice };
    }
    if (initial.type === 'long_position' || initial.type === 'short_position') {
      return {
        ...initial,
        startTime: (initial.startTime ?? 0) + dTime,
        endTime: initial.endTime != null ? initial.endTime + dTime : undefined,
        startPrice: stepPrice((initial.startPrice ?? 0) + dPrice),
        slPrice: stepPrice((initial.slPrice ?? 0) + dPrice),
        tpPrice: stepPrice((initial.tpPrice ?? 0) + dPrice),
      };
    }
    return {
      ...initial,
      startTime: (initial.startTime ?? 0) + dTime,
      endTime: (initial.endTime ?? 0) + dTime,
      startPrice: stepPrice((initial.startPrice ?? 0) + dPrice),
      endPrice: stepPrice((initial.endPrice ?? 0) + dPrice),
    };
  }

  if (handleType === 'P1') {
    return { ...initial, startTime: curTimeMs, startPrice: stepPrice(curPrice) };
  }
  if (handleType === 'P2') {
    return { ...initial, endTime: curTimeMs, endPrice: stepPrice(curPrice) };
  }
  if (handleType === 'WIDTH') {
    const startT = initial.startTime ?? curTimeMs;
    return { ...initial, endTime: Math.max(startT + 60_000, curTimeMs) };
  }
  if (handleType === 'WIDTH_LEFT') {
    const endT = initial.endTime ?? (initial.startTime ?? curTimeMs) + 60_000 * 18;
    return { ...initial, startTime: Math.min(endT - 60_000, curTimeMs) };
  }

  if (
    (initial.type === 'long_position' || initial.type === 'short_position') &&
    handleType === 'ENTRY'
  ) {
    // Dragging the middle Entry divider moves the whole position box freely (both time & price) without a snap jump
    return {
      ...initial,
      startTime: (initial.startTime ?? 0) + dTime,
      endTime: initial.endTime != null ? initial.endTime + dTime : undefined,
      startPrice: stepPrice((initial.startPrice ?? 0) + dPrice),
      slPrice: stepPrice((initial.slPrice ?? 0) + dPrice),
      tpPrice: stepPrice((initial.tpPrice ?? 0) + dPrice),
    };
  }

  if (
    (initial.type === 'long_position' || initial.type === 'short_position') &&
    (handleType === 'SL' || handleType === 'TP')
  ) {
    const side = initial.type === 'long_position' ? 'LONG' : 'SHORT';
    const eP = initial.startPrice ?? 0;
    const sP = initial.slPrice ?? 0;
    const tP = initial.tpPrice ?? 0;
    const geom = calculatePositionToolGeometry(side, eP, sP, tP, Boolean(lockRR || initial.lockRR));
    const updated = updatePositionToolHandle(geom, handleType, stepPrice(curPrice));
    return {
      ...initial,
      startPrice: stepPrice(updated.entryPrice),
      slPrice: stepPrice(updated.slPrice),
      tpPrice: stepPrice(updated.tpPrice),
    };
  }

  return initial;
}
