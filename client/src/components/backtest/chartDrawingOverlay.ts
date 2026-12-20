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
  { value: 0.236, visible: true, color: '#DC2626' },
  { value: 0.382, visible: true, color: '#EA580C' },
  { value: 0.5, visible: true, color: '#16A34A' },
  { value: 0.618, visible: true, color: '#059669' },
  { value: 0.705, visible: true, color: '#2563EB' },
  { value: 0.786, visible: true, color: '#9333EA' },
  { value: 1.0, visible: true, color: '#64748B' },
];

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
  fibLevels?: FibLevelConfig[];
}

export type DrawingHandleType = 'P1' | 'P2' | 'ENTRY' | 'SL' | 'TP' | 'WIDTH' | 'MOVE_ALL';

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
    if (targetSec <= sortedTimesSec[0]) {
      return (targetSec - sortedTimesSec[0]) / tfSec;
    }
    if (targetSec >= sortedTimesSec[n - 1]) {
      return (n - 1) + (targetSec - sortedTimesSec[n - 1]) / tfSec;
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
    const leftIdx = Math.max(0, hi);
    const rightIdx = Math.min(n - 1, lo);
    const t0 = sortedTimesSec[leftIdx];
    const t1 = sortedTimesSec[rightIdx];
    if (t1 === t0) return leftIdx;
    return leftIdx + (targetSec - t0) / (t1 - t0);
  };

  const timeMsToX = (timeMs: number): number | null => {
    const sec = Math.round(timeMs / 1000) as UTCTimestamp;
    const direct = timeScale.timeToCoordinate(sec);
    if (direct !== null) return direct;
    const logical = timeMsToLogical(timeMs);
    if (logical === null) return null;
    return timeScale.logicalToCoordinate(logical as Logical);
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

  let barSpacingPx = 10;
  if (sortedTimesSec.length >= 2) {
    const xA = timeScale.logicalToCoordinate(0 as Logical);
    const xB = timeScale.logicalToCoordinate(1 as Logical);
    if (xA !== null && xB !== null && Math.abs(xB - xA) > 0.5) {
      barSpacingPx = Math.abs(xB - xA);
    }
  }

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

export function renderDrawingsOnCanvas(
  ctx: CanvasRenderingContext2D,
  mapper: ChartCoordMapper,
  drawings: OverlayDrawingItem[],
  draft: OverlayDrawingItem | null,
  measureBox: OverlayDrawingItem | null,
  selectedDrawingId: string | null | undefined,
  formatPrice: (p: number) => string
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
      const label = formatPrice(d.price);
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      const w = ctx.measureText(label).width + 10;
      ctx.fillStyle = isSel ? '#2563EB' : '#D97706';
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
        ctx.fillStyle = isSel ? 'rgba(37, 99, 235, 0.16)' : 'rgba(217, 119, 6, 0.14)';
        ctx.strokeStyle = d.color || (isSel ? '#2563EB' : '#D97706');
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);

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
        // Fibonacci Retracement
        const levels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIBONACCI_LEVELS;
        const diff = d.endPrice - d.startPrice;
        const lx = Math.min(x1, x2);
        const rx = Math.max(x1, x2);
        const rightExtent = Math.min(mapper.plotWidth - 4, Math.max(rx + 48, rx + (rx - lx) * 0.25));

        ctx.save();
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.5)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();

        const visLevels = levels.filter((l) => l.visible).sort((a, b) => a.value - b.value);
        for (let bi = 0; bi < visLevels.length - 1; bi++) {
          const lA = visLevels[bi];
          const lB = visLevels[bi + 1];
          const yA = mapper.priceToY(d.startPrice + diff * lA.value);
          const yB = mapper.priceToY(d.startPrice + diff * lB.value);
          if (yA === null || yB === null) continue;
          const topY = Math.min(yA, yB);
          const bandH = Math.abs(yA - yB);
          if (Math.abs(lA.value - 0.5) < 0.02 && Math.abs(lB.value - 0.618) < 0.02) {
            ctx.fillStyle = 'rgba(5, 150, 105, 0.14)';
          } else if (lA.value >= 0.382 && lB.value <= 0.786) {
            ctx.fillStyle = 'rgba(37, 99, 235, 0.07)';
          } else {
            ctx.fillStyle = 'rgba(100, 116, 139, 0.04)';
          }
          ctx.fillRect(lx, topY, Math.max(20, rightExtent - lx), bandH);
        }

        visLevels.forEach((fl) => {
          const price = d.startPrice! + diff * fl.value;
          const fy = mapper.priceToY(price);
          if (fy === null) return;
          const color = fl.color || '#D97706';
          ctx.strokeStyle = color;
          ctx.lineWidth = isSel ? 1.75 : 1.25;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(lx, fy);
          ctx.lineTo(Math.max(lx + 40, rightExtent), fy);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = color;
          ctx.font = 'bold 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(`${fl.value.toFixed(3)} (${formatPrice(price)})`, lx + 6, fy - 2);
        });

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
      const boxW = rawEndX !== null ? Math.min(340, Math.max(120, rawEndX - px)) : 160;

      const rPts = Math.abs(d.startPrice - d.slPrice);
      const rwPts = Math.abs(d.tpPrice - d.startPrice);
      const rr = rPts > 0 ? (rwPts / rPts).toFixed(2) : '0.00';

      // Profit zone
      const profTop = Math.min(eY, tpY);
      const profH = Math.max(2, Math.abs(tpY - eY));
      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.fillRect(px, profTop, boxW, profH);
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2;
      ctx.strokeRect(px, profTop, boxW, profH);

      // Risk zone
      const riskTop = Math.min(eY, slY);
      const riskH = Math.max(2, Math.abs(slY - eY));
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.fillRect(px, riskTop, boxW, riskH);
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 2;
      ctx.strokeRect(px, riskTop, boxW, riskH);

      // Entry line
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px, eY);
      ctx.lineTo(px + boxW, eY);
      ctx.stroke();

      // RR badge
      const centerX = px + boxW / 2;
      const badgeW = 78;
      const badgeH = 20;
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(centerX - badgeW / 2, eY - badgeH / 2, badgeW, badgeH, 4);
      ctx.fill();
      ctx.strokeStyle = isSel ? '#38BDF8' : '#334155';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`RR 1:${rr}`, centerX, eY);

      if (profH > 20) {
        ctx.fillStyle = '#065F46';
        ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`TP +${formatPrice(rwPts)}`, px + 8, (eY + tpY) / 2);
      }
      if (riskH > 20) {
        ctx.fillStyle = '#991B1B';
        ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`SL -${formatPrice(rPts)}`, px + 8, (eY + slY) / 2);
      }

      if (isSel) {
        const hx = px + 24;
        [
          { y: tpY, color: '#059669', label: 'TP' },
          { y: eY, color: '#0284C7', label: 'EN' },
          { y: slY, color: '#DC2626', label: 'SL' },
        ].forEach(({ y: hy, color, label }) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(hx, hy, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 7.5px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, hx, hy);
        });

        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.arc(px + boxW, eY, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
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
  selectedDrawingId: string | null | undefined
): { drawing: OverlayDrawingItem; handleType: DrawingHandleType } | null {
  if (x < 0 || x > mapper.plotWidth || y < 0 || y > mapper.plotHeight) return null;
  const THRESH = 14;

  const checkItem = (d: OverlayDrawingItem, isSel: boolean): { drawing: OverlayDrawingItem; handleType: DrawingHandleType } | null => {
    if (d.type === 'hline' && d.price != null) {
      const dy = mapper.priceToY(d.price);
      if (dy !== null && Math.abs(y - dy) <= THRESH) {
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
      const boxW = rawEndX !== null ? Math.min(340, Math.max(120, rawEndX - px)) : 160;
      const hx = px + 24;

      if (Math.hypot(x - hx, y - tpY) <= 18 || (x >= px - 8 && x <= px + boxW + 8 && Math.abs(y - tpY) <= THRESH)) {
        return { drawing: d, handleType: 'TP' };
      }
      if (Math.hypot(x - hx, y - slY) <= 18 || (x >= px - 8 && x <= px + boxW + 8 && Math.abs(y - slY) <= THRESH)) {
        return { drawing: d, handleType: 'SL' };
      }
      if (Math.hypot(x - hx, y - eY) <= 18 || (x >= px - 8 && x <= px + boxW + 8 && Math.abs(y - eY) <= THRESH)) {
        return { drawing: d, handleType: 'ENTRY' };
      }
      if (isSel && Math.hypot(x - (px + boxW), y - eY) <= 18) {
        return { drawing: d, handleType: 'WIDTH' };
      }
      const minY = Math.min(tpY, slY, eY);
      const maxY = Math.max(tpY, slY, eY);
      if (x >= px && x <= px + boxW && y >= minY && y <= maxY) {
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
        if (x >= minX - 8 && x <= maxX + 8 && y >= minY - 8 && y <= maxY + 8) {
          return { drawing: d, handleType: 'MOVE_ALL' };
        }
      } else if (d.type === 'fibonacci') {
        const lx = Math.min(x1, x2);
        const rx = Math.max(x1, x2);
        const rightExtent = Math.min(mapper.plotWidth - 4, Math.max(rx + 48, rx + (rx - lx) * 0.25));
        const levels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIBONACCI_LEVELS;
        const diff = d.endPrice - d.startPrice;
        if (x >= lx - 10 && x <= Math.max(lx + 40, rightExtent) + 10) {
          for (const fl of levels) {
            if (!fl.visible) continue;
            const fy = mapper.priceToY(d.startPrice + diff * fl.value);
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

  if (
    (initial.type === 'long_position' || initial.type === 'short_position') &&
    (handleType === 'ENTRY' || handleType === 'SL' || handleType === 'TP')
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
