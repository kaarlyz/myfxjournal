import {
  ChartCoordMapper,
  OverlayCandlePoint,
  OverlayDrawingItem,
  renderDrawingsOnCanvas,
} from './chartDrawingOverlay';
import { PolaNBox, PolaNPendingOrder, PolaNPosition } from './polaNEngine';

export interface PolaNVisualData {
  visible: boolean;
  isRunning: boolean;
  box: PolaNBox | null;
  pendingOrders: PolaNPendingOrder[];
  positions: PolaNPosition[];
  livePrice: number;
  rrRatio: number;
  digits: number;
  lastCandleTimeMs: number;
  statusText?: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function measurePillWidth(ctx: CanvasRenderingContext2D, text: string, fontSize = 9, padX = 6): number {
  ctx.save();
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const w = ctx.measureText(text).width + padX * 2;
  ctx.restore();
  return w;
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bg: string,
  fg: string,
  border?: string,
  align: 'left' | 'right' | 'center' = 'left',
  fontSize = 9,
  padX = 6,
) {
  ctx.save();
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const h = fontSize + 6;
  const w = ctx.measureText(text).width + padX * 2;
  let drawX = x;
  if (align === 'right') drawX = x - w;
  else if (align === 'center') drawX = x - w / 2;
  const drawY = y - h / 2;
  drawRoundedRect(ctx, drawX, drawY, w, h, 3);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, drawX + padX, y + 0.5);
  ctx.restore();
  return { x: drawX, y: drawY, w, h };
}

function drawTriangle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: 'down' | 'up',
  size: number,
  color: string,
) {
  ctx.save();
  ctx.beginPath();
  if (dir === 'down') {
    ctx.moveTo(x, y - 1);
    ctx.lineTo(x - size, y - size * 1.45 - 1);
    ctx.lineTo(x + size, y - size * 1.45 - 1);
  } else {
    ctx.moveTo(x, y + 1);
    ctx.lineTo(x - size, y + size * 1.45 + 1);
    ctx.lineTo(x + size, y + size * 1.45 + 1);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/**
 * TradingView-grade native Canvas2D Pola N Baku Indicator.
 * - Bounding Box (h_b / l_c / 35%-65% zones) ends cleanly at the breakout candle when a trade is open.
 * - Long/Short Position bar anchors directly from the exact fill candle (openTimeMs) to right-side projection,
 *   with crisp SL/Entry/TP borders, entry marker dot, and collision-free pill layout.
 */
export function renderPolaNIndicatorOnCanvas(
  ctx: CanvasRenderingContext2D,
  mapper: ChartCoordMapper,
  data: PolaNVisualData | null | undefined,
  candles: OverlayCandlePoint[] = [],
) {
  if (!data || !data.visible) return;
  const { box, pendingOrders, positions, livePrice, digits, isRunning, rrRatio } = data;
  if (!box && pendingOrders.length === 0 && positions.length === 0) return;

  const plotW = mapper.plotWidth;
  const plotH = mapper.plotHeight;
  const tfMs = Math.max(60, mapper.tfSec) * 1000;
  const fmt = (v: number) => v.toFixed(digits);
  const fmtDist = (entry: number) => {
    if (!(livePrice > 0)) return '';
    const diff = entry - livePrice;
    const sign = diff >= 0 ? '+' : '';
    return `${sign}${diff.toFixed(digits >= 4 ? 4 : Math.min(2, digits))}`;
  };
  const clampY = (y: number, pad = 12) => Math.max(pad, Math.min(plotH - pad, y));

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, plotW, plotH);
  ctx.clip();

  // 1. Subtle historical confirmed fractal pivot dots (skip cluttering right inside active position)
  if (box) {
    for (const h of box.recentHighs) {
      const x = mapper.timeMsToX(h.timeMs);
      const y = mapper.priceToY(h.price);
      if (x === null || y === null || x < -10 || x > plotW + 10) continue;
      ctx.fillStyle = 'rgba(5, 150, 105, 0.42)';
      ctx.beginPath();
      ctx.arc(x, y - 5, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const l of box.recentLows) {
      const x = mapper.timeMsToX(l.timeMs);
      const y = mapper.priceToY(l.price);
      if (x === null || y === null || x < -10 || x > plotW + 10) continue;
      ctx.fillStyle = 'rgba(220, 38, 38, 0.42)';
      ctx.beginPath();
      ctx.arc(x, y + 5, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const pendingHead = pendingOrders[0] ?? null;
  const activePos = positions[0] ?? null;
  const hb = pendingHead ? pendingHead.boxHb : activePos ? activePos.boxHb : box!.hb;
  const lc = pendingHead ? pendingHead.boxLc : activePos ? activePos.boxLc : box!.lc;
  const span = Math.max(1e-8, hb - lc);

  // Use exact box start time saved on pending/position so the box NEVER shifts after new swings form!
  const fallbackStartMs = box ? Math.min(box.hbTimeMs, box.lcTimeMs) : data.lastCandleTimeMs - tfMs * 6;
  const boxStartMs = activePos?.boxStartTimeMs
    ?? pendingHead?.boxStartTimeMs
    ?? (activePos ? Math.min(fallbackStartMs, activePos.openTimeMs - tfMs * 3) : fallbackStartMs);
  const actualStepMs = candles.length >= 2
    ? Math.min(tfMs * 2, Math.max(tfMs, candles[candles.length - 1].timeMs - candles[candles.length - 2].timeMs))
    : tfMs;
  const chartLastMs = candles.length > 0 ? candles[candles.length - 1].timeMs : 0;
  const safeDataLastMs = data.lastCandleTimeMs > 1e11 ? data.lastCandleTimeMs : data.lastCandleTimeMs * 1000;
  const nowMs = Math.max(chartLastMs, safeDataLastMs, box?.lastCandleTimeMs ?? 0);

  const xStartRaw = mapper.timeMsToX(boxStartMs);
  const xNowRaw = mapper.timeMsToX(nowMs);
  const xEntryRaw = activePos ? mapper.timeMsToX(activePos.openTimeMs) : null;
  const xProjRaw = mapper.timeMsToX(nowMs + actualStepMs * 6);
  const yTop = mapper.priceToY(hb);
  const yBot = mapper.priceToY(lc);

  if (xStartRaw !== null && xNowRaw !== null && yTop !== null && yBot !== null) {
    const xNow = Math.max(24, Math.min(plotW - 14, xNowRaw));
    const xProj = Math.min(plotW - 8, Math.max(xNow + 96, xProjRaw ?? xNow + 120));
    const xLeft = Math.max(4, Math.min(xNow - 24, xStartRaw));

    // When a position is OPEN, end the 3-zone bounding box cleanly AT the breakout entry candle (ZERO muddy overlap!)
    const xBoxRight = activePos && xEntryRaw !== null
      ? Math.max(xLeft + 18, Math.min(xNow, xEntryRaw))
      : Math.max(xLeft + 24, Math.min(plotW - 8, Math.max(xNow + 10, xProj - 24)));

    const boxW = Math.max(18, xBoxRight - xLeft);
    const topY = Math.min(yTop, yBot);
    const botY = Math.max(yTop, yBot);
    const boxH = Math.max(2, botY - topY);

    // 2. Three-zone translucent bounding box (softer opacity when completed behind an active trade)
    const zoneAlphaScale = activePos ? 0.48 : 1.0;
    const y65 = topY + boxH * 0.35;
    const y35 = topY + boxH * 0.65;

    ctx.fillStyle = `rgba(5, 150, 105, ${(0.085 * zoneAlphaScale).toFixed(3)})`;
    ctx.fillRect(xLeft, topY, boxW, Math.max(1, y65 - topY));
    ctx.fillStyle = `rgba(79, 70, 229, ${(0.06 * zoneAlphaScale).toFixed(3)})`;
    ctx.fillRect(xLeft, y65, boxW, Math.max(1, y35 - y65));
    ctx.fillStyle = `rgba(220, 38, 38, ${(0.085 * zoneAlphaScale).toFixed(3)})`;
    ctx.fillRect(xLeft, y35, boxW, Math.max(1, botY - y35));

    // Subtle box left/right edges when completed
    ctx.strokeStyle = activePos ? 'rgba(18, 18, 18, 0.25)' : 'rgba(18, 18, 18, 0.18)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(xLeft, topY);
    ctx.lineTo(xLeft, botY);
    if (activePos) {
      ctx.moveTo(xBoxRight, topY);
      ctx.lineTo(xBoxRight, botY);
    }
    ctx.stroke();

    // 35% / 65% divider guides
    ctx.strokeStyle = `rgba(71, 85, 105, ${(0.36 * zoneAlphaScale).toFixed(3)})`;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(xLeft, y65);
    ctx.lineTo(xBoxRight, y65);
    ctx.moveTo(xLeft, y35);
    ctx.lineTo(xBoxRight, y35);
    ctx.stroke();

    // Crisp h_b (Atap) & l_c (Lantai) lines
    ctx.setLineDash([]);
    ctx.lineWidth = activePos ? 1.25 : 1.75;
    ctx.strokeStyle = '#059669';
    ctx.beginPath();
    ctx.moveTo(xLeft, topY);
    ctx.lineTo(xBoxRight, topY);
    ctx.stroke();

    ctx.strokeStyle = '#DC2626';
    ctx.beginPath();
    ctx.moveTo(xLeft, botY);
    ctx.lineTo(xBoxRight, botY);
    ctx.stroke();

    // Micro zone labels inside right edge of the box ONLY when not crowded by an open position
    if (!activePos && boxH >= 54 && boxW >= 58) {
      ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(6, 95, 70, 0.72)';
      ctx.fillText('BUY >65%', xBoxRight - 5, topY + (y65 - topY) / 2);
      ctx.fillStyle = 'rgba(55, 48, 163, 0.72)';
      ctx.fillText('OCO', xBoxRight - 5, y65 + (y35 - y65) / 2);
      ctx.fillStyle = 'rgba(153, 27, 27, 0.72)';
      ctx.fillText('SELL <35%', xBoxRight - 5, y35 + (botY - y35) / 2);
    }

    // Exact confirmed wick anchor triangles when previewing / armed
    if (box && !pendingHead && !activePos) {
      const hbX = mapper.timeMsToX(box.hbTimeMs);
      const lcX = mapper.timeMsToX(box.lcTimeMs);
      if (hbX !== null && hbX >= 0 && hbX <= plotW) drawTriangle(ctx, hbX, topY, 'down', 4.5, '#059669');
      if (lcX !== null && lcX >= 0 && lcX <= plotW) drawTriangle(ctx, lcX, botY, 'up', 4.5, '#DC2626');
    }

    // Outside-left h_b / l_c pills (anti-collision: if box too close to left border, tuck cleanly inside)
    const leftPillAlign = xLeft > 88 ? 'right' : 'left';
    const leftPillX = leftPillAlign === 'right' ? xLeft - 6 : xLeft;
    drawPill(ctx, `h_b ${fmt(hb)}`, leftPillX, clampY(topY, 10), '#059669', '#FFFFFF', undefined, leftPillAlign, 8.2, 5);
    drawPill(ctx, `l_c ${fmt(lc)}`, leftPillX, clampY(botY, 10), '#DC2626', '#FFFFFF', undefined, leftPillAlign, 8.2, 5);

    // 3. ACTIVE POSITION: Reuse the exact built-in `long_position` / `short_position` drawing tool
    //    from chartDrawingOverlay.ts so it gets the identical two-tone darkened candle-tracking PnL fill,
    //    horizontal tracking ray, endpoint dot, slim 0.9px borders, RR badge, and live R pill!
    if (activePos) {
      const isBuy = activePos.side === 'BUY';
      // Always stretch cleanly from exact fill candle -> current live candle + breathing room
      // (scales extra bars dynamically when zoomed out so dot & R pill never crowd the right border!)
      const extraBars = Math.max(6, Math.ceil(28 / Math.max(1, mapper.barSpacingPx)));
      const endTimeMs = Math.max(
        chartLastMs + actualStepMs * extraBars,
        nowMs + actualStepMs * extraBars,
        activePos.openTimeMs + actualStepMs * Math.max(12, extraBars),
      );
      const posDrawing: OverlayDrawingItem = {
        id: `__polan_live_pos_${activePos.id}`,
        type: isBuy ? 'long_position' : 'short_position',
        startTime: activePos.openTimeMs,
        endTime: endTimeMs,
        startPrice: activePos.openPrice,
        endPrice: activePos.tpPrice,
        slPrice: activePos.slPrice,
        tpPrice: activePos.tpPrice,
        lockRR: true,
      };
      // Feed live candle price into the progress tracker so the darkened 0.38 fill updates on every tick!
      // Also widen the fill candle's high/low to include openPrice (handles spread-adjusted BUY/SELL stop fills).
      const liveCandles: OverlayCandlePoint[] = candles.length > 0
        ? candles.map((c, idx) => {
            const isLast = idx === candles.length - 1;
            const isFillBar = c.timeMs <= activePos.openTimeMs && activePos.openTimeMs < c.timeMs + actualStepMs;
            let h = isLast ? Math.max(c.high, livePrice || c.high) : c.high;
            let l = isLast ? Math.min(c.low, livePrice || c.low) : c.low;
            if (isFillBar) {
              h = Math.max(h, activePos.openPrice);
              l = Math.min(l, activePos.openPrice);
            }
            return { ...c, high: h, low: l, close: isLast && livePrice > 0 ? livePrice : c.close };
          })
        : [{ timeMs: activePos.openTimeMs, high: Math.max(activePos.openPrice, livePrice), low: Math.min(activePos.openPrice, livePrice), close: livePrice || activePos.openPrice }];

      // Render using the shared drawing tool renderer (unclip temporarily handled inside renderDrawingsOnCanvas)
      renderDrawingsOnCanvas(ctx, mapper, [posDrawing], null, null, null, fmt, liveCandles, null);

      const move = isBuy ? livePrice - activePos.openPrice : activePos.openPrice - livePrice;
      const liveR = activePos.riskPrice > 0 ? move / activePos.riskPrice : 0;
      const slY = mapper.priceToY(activePos.slPrice);
      const tpY = mapper.priceToY(activePos.tpPrice);
      const entryY = mapper.priceToY(activePos.openPrice);
      const xPosLeft = xEntryRaw !== null ? Math.max(xLeft, Math.min(xNow, xEntryRaw)) : xNow;
      if (slY !== null && tpY !== null && entryY !== null) {
        // Place compact live Pola N tag neatly beside the shared tool's top-left `RR 1:X` badge (zero collision!)
        const overallTopY = Math.min(topY, slY, tpY, entryY);
        const hudY = overallTopY >= 19 ? overallTopY - 10.5 : overallTopY + 10.5;
        const hudText = `POLA N LIVE ${activePos.side} • ${activePos.lot}L`;
        drawPill(ctx, hudText, xPosLeft + 62, hudY, liveR >= 0 ? '#059669' : '#DC2626', '#FFFFFF', '#FFFFFF', 'left', 8.3, 5);
      }
      ctx.restore();
      return;
    }

    // 4. Non-position HUD pill (strictly clear above box top edge)
    const posPct = Math.round(((livePrice - lc) / span) * 100);
    let badgeText = `POLA N • ${posPct}% • SPAN ${fmt(span)}`;
    let badgeBg = '#1E293B';
    if (pendingHead) {
      const modeLbl = pendingOrders.length === 2 ? 'OCO ARMED' : pendingHead.orderType.replace('_', ' ');
      badgeText = `POLA N • ${modeLbl} • EXP ${pendingHead.barsWaited}/${pendingHead.maxBars}b`;
      badgeBg = '#1040C0';
    } else if (box?.isRolloverWib) {
      badgeText = 'POLA N • ROLLOVER WIB (HOLD)';
      badgeBg = '#D97706';
    } else if (box?.alreadyBroken) {
      badgeText = `POLA N • TEMBUS ${box.posRatio > 1 ? 'h_b' : 'l_c'} (WAIT)`;
      badgeBg = '#B45309';
    } else if (isRunning) {
      const shortNote = data.statusText && /Skip|Hold|Rollover|Tunggu|Pause/i.test(data.statusText)
        ? ` • ${data.statusText.replace(/^AKTIF\s*\(?|\)?$/g, '').slice(0, 26)}`
        : ` • ${box?.mode === 'STRADDLE_OCO' ? 'OCO' : box?.mode === 'SINGLE_BUY_STOP' ? 'BUY' : 'SELL'} ${posPct}%`;
      badgeText = `POLA N AKTIF${shortNote}`;
      badgeBg = /Skip|Hold|Rollover|Tunggu/i.test(shortNote) ? '#B45309' : '#059669';
    } else {
      badgeText = `POLA N PREVIEW • ${posPct}% • SPAN ${fmt(span)}`;
    }
    const hudW = measurePillWidth(ctx, badgeText, 9, 6);
    const hudX = Math.max(4, Math.min(plotW - hudW - 6, xLeft));
    drawPill(ctx, badgeText, hudX, Math.max(14, topY - 18), badgeBg, '#FFFFFF', '#FFFFFF', 'left', 9, 6);

    // 5. Crisp Right-Side Pending / Preview Rays (strictly to the right of box)
    const rayX1 = xNow + 4;
    const rayX2 = Math.min(plotW - 6, Math.max(xBoxRight + 16, rayX1 + 92));

    if (pendingOrders.length > 0) {
      for (const ord of pendingOrders) {
        const ey = mapper.priceToY(ord.entryPrice);
        const tpY = mapper.priceToY(ord.tpPrice);
        const isBuy = ord.orderType === 'BUY_STOP';
        const col = isBuy ? '#0284C7' : '#D97706';
        if (ey !== null) {
          ctx.save();
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(rayX1, ey);
          ctx.lineTo(rayX2, ey);
          ctx.stroke();
          ctx.restore();
          drawPill(
            ctx,
            `${isBuy ? 'B-STOP' : 'S-STOP'} ${fmt(ord.entryPrice)} (${fmtDist(ord.entryPrice)})`,
            rayX2,
            clampY(ey, 10),
            col,
            '#FFFFFF',
            '#FFFFFF',
            'right',
            8.3,
            5,
          );
        }
        if (tpY !== null) {
          ctx.save();
          ctx.strokeStyle = isBuy ? 'rgba(5,150,105,0.55)' : 'rgba(220,38,38,0.55)';
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(rayX1, tpY);
          ctx.lineTo(rayX2, tpY);
          ctx.stroke();
          ctx.restore();
          drawPill(ctx, `TP ${rrRatio}R`, rayX2, clampY(tpY, 10), isBuy ? '#065F46' : '#991B1B', '#FFFFFF', undefined, 'right', 8, 5);
        }
      }
    } else if (box && !box.alreadyBroken) {
      const showBuy = box.mode === 'SINGLE_BUY_STOP' || box.mode === 'STRADDLE_OCO';
      const showSell = box.mode === 'SINGLE_SELL_STOP' || box.mode === 'STRADDLE_OCO';
      if (showBuy) {
        const ey = mapper.priceToY(box.buyEntry);
        if (ey !== null) drawPill(ctx, `B-STOP ${fmtDist(box.buyEntry)}`, rayX2, clampY(ey, 10), '#0284C7', '#FFFFFF', undefined, 'right', 8, 5);
      }
      if (showSell) {
        const ey = mapper.priceToY(box.sellEntry);
        if (ey !== null) drawPill(ctx, `S-STOP ${fmtDist(box.sellEntry)}`, rayX2, clampY(ey, 10), '#D97706', '#FFFFFF', undefined, 'right', 8, 5);
      }
    }
  }

  ctx.restore();
}
