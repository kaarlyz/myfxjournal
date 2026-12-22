import { DrawingItem } from '../components/backtest/TradingViewChart';
import { AiCopilotSignal } from '../components/backtest/AiReplayCopilot';

export interface AgentCandle {
  time: number | Date | string;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface AgentExecutionResult {
  summary: string;
  drawingsToAdd: DrawingItem[];
  clearDrawings?: boolean;
  signal?: AiCopilotSignal;
  executeAction?: {
    kind: 'MARKET' | 'PENDING';
    side: 'LONG' | 'SHORT';
    orderType: 'MARKET' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';
    entryPrice: number;
    slPrice: number;
    tpPrice: number;
  };
}

function toMs(t: number | Date | string): number {
  if (typeof t === 'number') return t > 1e11 ? t : t * 1000;
  return new Date(t).getTime();
}

function roundPx(px: number, ref: number): number {
  const digits = ref < 5 ? 5 : ref < 50 ? 3 : 2;
  const f = Math.pow(10, digits);
  return Math.round(px * f) / f;
}

export function normalizeMcpDrawingType(raw: string): string {
  const t = String(raw || '').toLowerCase().trim();
  if (t === 'fib') return 'fibonacci';
  if (t === 'note' || t === 'teks' || t === 'catatan' || t === 'annotation' || t === 'label') return 'text';
  if (t === 'rectangle' || t === 'zone' || t === 'box' || t === 'ob' || t === 'fvg') return 'rect';
  if (t === 'long' || t === 'buy') return 'long_position';
  if (t === 'short' || t === 'sell') return 'short_position';
  if (t === 'line' || t === 'trend') return 'trendline';
  if (t === 'horizontal' || t === 'sr') return 'hline';
  return t;
}

export function parseCustomAiCommand(
  rawCommand: string,
  opts: {
    symbol: string;
    timeframe: string;
    currentPrice: number;
    candles: AgentCandle[];
    minRR: number;
    riskPercent: number;
    allowAutoExecute: boolean;
  },
): AgentExecutionResult {
  const cmd = rawCommand.trim().toLowerCase();
  const list = opts.candles.slice(-80);
  const price = opts.currentPrice > 0 ? opts.currentPrice : (list[list.length - 1]?.close ?? 0);

  if (cmd.includes('hapus') || cmd.includes('clear') || cmd.includes('bersih') || cmd.includes('reset gambar')) {
    return {
      summary: 'Semua gambar AI & chart dibersihkan.',
      drawingsToAdd: [],
      clearDrawings: true,
    };
  }

  if (list.length < 10 || price <= 0) {
    return {
      summary: 'Data candle belum cukup (minimal 10 bar) untuk menggambar analisis.',
      drawingsToAdd: [],
    };
  }

  const lastCandle = list[list.length - 1];
  const prevCandle = list[Math.max(0, list.length - 2)];
  const lastMs = toMs(lastCandle.time);
  const stepMs = Math.max(60_000, lastMs - toMs(prevCandle.time) || 60_000);
  const futureMs = lastMs + stepMs * 16;

  // Detect swing highs & lows (simple 3-bar pivot window)
  const swingHighs: Array<{ idx: number; timeMs: number; price: number }> = [];
  const swingLows: Array<{ idx: number; timeMs: number; price: number }> = [];
  for (let i = 2; i < list.length - 2; i++) {
    const h = list[i].high;
    const l = list[i].low;
    if (h >= list[i - 1].high && h >= list[i - 2].high && h >= list[i + 1].high && h >= list[i + 2].high) {
      swingHighs.push({ idx: i, timeMs: toMs(list[i].time), price: h });
    }
    if (l <= list[i - 1].low && l <= list[i - 2].low && l <= list[i + 1].low && l <= list[i + 2].low) {
      swingLows.push({ idx: i, timeMs: toMs(list[i].time), price: l });
    }
  }

  const recentHigh = Math.max(...list.slice(-30).map((c) => c.high));
  const recentLow = Math.min(...list.slice(-30).map((c) => c.low));
  const range = Math.max(price * 0.0005, recentHigh - recentLow);
  const mid = (recentHigh + recentLow) / 2;

  const avgRange =
    list.slice(-14).reduce((sum, c) => sum + Math.max(0, c.high - c.low), 0) / Math.min(14, list.length);
  const atr = Math.max(price * 0.0004, avgRange);

  const smaShort = list.slice(-10).reduce((s, c) => s + c.close, 0) / Math.min(10, list.length);
  const smaLong = list.slice(-30).reduce((s, c) => s + c.close, 0) / Math.min(30, list.length);
  const trendBull = smaShort >= smaLong;

  // Parse requested RR (e.g. "rr 1:3" or "rr 2.5")
  let targetRR = opts.minRR || 2;
  const rrMatch = cmd.match(/rr\s*(?:1\s*[:/]\s*)?(\d+(?:\.\d+)?)/i) || cmd.match(/1\s*:\s*(\d+(?:\.\d+)?)/);
  if (rrMatch) {
    const parsed = Number(rrMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 10) targetRR = parsed;
  }

  const wantsAll =
    cmd.includes('auto') ||
    cmd.includes('semua') ||
    cmd.includes('analisis') ||
    cmd.includes('analisa') ||
    cmd.includes('charting') ||
    cmd.includes('full');
  const wantsSR =
    wantsAll ||
    cmd.includes('support') ||
    cmd.includes('resistance') ||
    cmd.includes('s/r') ||
    cmd.includes('sr') ||
    cmd.includes('level');
  const wantsTrend = wantsAll || cmd.includes('trend') || cmd.includes('garis');
  const wantsZone =
    wantsAll ||
    cmd.includes('demand') ||
    cmd.includes('supply') ||
    cmd.includes('zone') ||
    cmd.includes('zona') ||
    cmd.includes('ob') ||
    cmd.includes('order block') ||
    cmd.includes('fvg');
  const wantsFib = cmd.includes('fib');
  const textMatch = rawCommand.match(/(?:tulis(?:\s+teks)?|teks|catatan|note|label)\s*[:\-]?\s*["']?([^"'\n]{2,120})["']?/i);
  const wantsText = Boolean(textMatch);
  const wantsBuy = /\b(buy|long|bull|naik)\b/.test(cmd);
  const wantsSell = /\b(sell|short|bear|turun)\b/.test(cmd);
  const wantsSetup =
    wantsAll ||
    wantsBuy ||
    wantsSell ||
    cmd.includes('setup') ||
    cmd.includes('entry') ||
    cmd.includes('posisi') ||
    cmd.includes('open') ||
    cmd.includes('pasang');
  const wantsLimit = cmd.includes('limit');
  const wantsStop = cmd.includes('stop');
  const wantsExecute =
    cmd.includes('entry') ||
    cmd.includes('eksekusi') ||
    cmd.includes('execute') ||
    cmd.includes('open ') ||
    cmd.includes('pasang');

  const drawingsToAdd: DrawingItem[] = [];
  const actionsDone: string[] = [];
  const stamp = Date.now();

  if (wantsSR) {
    const resLevel = roundPx(recentHigh, price);
    const supLevel = roundPx(recentLow, price);
    drawingsToAdd.push(
      { id: `ai_sr_r_${stamp}`, type: 'hline', price: resLevel, color: '#DC2626' },
      { id: `ai_sr_s_${stamp}`, type: 'hline', price: supLevel, color: '#059669' },
    );
    actionsDone.push(`S/R (${supLevel} – ${resLevel})`);
  }

  if (wantsTrend) {
    if (trendBull && swingLows.length >= 2) {
      const a = swingLows[swingLows.length - 2];
      const b = swingLows[swingLows.length - 1];
      drawingsToAdd.push({
        id: `ai_tl_${stamp}`,
        type: 'trendline',
        startTime: a.timeMs,
        startPrice: roundPx(a.price, price),
        endTime: b.timeMs,
        endPrice: roundPx(b.price, price),
        color: '#059669',
      });
      actionsDone.push('Trendline Bullish');
    } else if (!trendBull && swingHighs.length >= 2) {
      const a = swingHighs[swingHighs.length - 2];
      const b = swingHighs[swingHighs.length - 1];
      drawingsToAdd.push({
        id: `ai_tl_${stamp}`,
        type: 'trendline',
        startTime: a.timeMs,
        startPrice: roundPx(a.price, price),
        endTime: b.timeMs,
        endPrice: roundPx(b.price, price),
        color: '#DC2626',
      });
      actionsDone.push('Trendline Bearish');
    } else {
      const idxA = Math.max(0, list.length - 25);
      drawingsToAdd.push({
        id: `ai_tl_${stamp}`,
        type: 'trendline',
        startTime: toMs(list[idxA].time),
        startPrice: roundPx(trendBull ? list[idxA].low : list[idxA].high, price),
        endTime: lastMs,
        endPrice: roundPx(trendBull ? lastCandle.low : lastCandle.high, price),
        color: trendBull ? '#059669' : '#DC2626',
      });
      actionsDone.push(`Trendline ${trendBull ? 'Naik' : 'Turun'}`);
    }
  }

  if (wantsZone) {
    const demandAnchor = swingLows[swingLows.length - 1] ?? {
      timeMs: toMs(list[Math.max(0, list.length - 18)].time),
      price: recentLow,
    };
    const supplyAnchor = swingHighs[swingHighs.length - 1] ?? {
      timeMs: toMs(list[Math.max(0, list.length - 18)].time),
      price: recentHigh,
    };
    drawingsToAdd.push(
      {
        id: `ai_z_dem_${stamp}`,
        type: 'rect',
        startTime: demandAnchor.timeMs,
        startPrice: roundPx(demandAnchor.price, price),
        endTime: futureMs,
        endPrice: roundPx(demandAnchor.price + atr * 0.9, price),
        color: '#059669',
      },
      {
        id: `ai_z_sup_${stamp}`,
        type: 'rect',
        startTime: supplyAnchor.timeMs,
        startPrice: roundPx(supplyAnchor.price - atr * 0.9, price),
        endTime: futureMs,
        endPrice: roundPx(supplyAnchor.price, price),
        color: '#DC2626',
      },
    );
    actionsDone.push('Zona Demand & Supply');
  }

  if (wantsFib) {
    const hiIdx = list.reduce((best, c, i) => (c.high > list[best].high ? i : best), 0);
    const loIdx = list.reduce((best, c, i) => (c.low < list[best].low ? i : best), 0);
    const startIdx = Math.min(hiIdx, loIdx);
    const endIdx = Math.max(hiIdx, loIdx);
    drawingsToAdd.push({
      id: `ai_fib_${stamp}`,
      type: 'fibonacci',
      startTime: toMs(list[startIdx].time),
      startPrice: roundPx(startIdx === loIdx ? list[loIdx].low : list[hiIdx].high, price),
      endTime: toMs(list[endIdx].time),
      endPrice: roundPx(endIdx === hiIdx ? list[hiIdx].high : list[loIdx].low, price),
      color: '#2563EB',
    });
    actionsDone.push('Fibonacci Retracement');
  }

  if (wantsText && textMatch) {
    const noteText = textMatch[1].trim();
    if (noteText.length >= 2) {
      drawingsToAdd.push({
        id: `ai_txt_${stamp}`,
        type: 'text',
        time: lastMs,
        startTime: lastMs,
        price: roundPx(price + atr * 0.4, price),
        startPrice: roundPx(price + atr * 0.4, price),
        text: noteText,
        label: noteText.slice(0, 24),
        color: '#121212',
        fontSize: 12,
        showBackground: true,
      });
      actionsDone.push(`Teks ("${noteText.slice(0, 20)}")`);
    }
  }

  let signal: AiCopilotSignal | undefined;
  let executeAction: AgentExecutionResult['executeAction'] | undefined;

  if (wantsSetup) {
    const side: 'LONG' | 'SHORT' = wantsBuy && !wantsSell ? 'LONG' : wantsSell && !wantsBuy ? 'SHORT' : trendBull ? 'LONG' : 'SHORT';
    const isLong = side === 'LONG';
    const riskDist = Math.max(atr * 1.4, range * 0.16);

    let orderType: 'MARKET' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP' = 'MARKET';
    let entryPrice = price;

    if (wantsLimit) {
      orderType = isLong ? 'BUY_LIMIT' : 'SELL_LIMIT';
      entryPrice = roundPx(isLong ? Math.min(price - atr * 0.8, mid) : Math.max(price + atr * 0.8, mid), price);
    } else if (wantsStop) {
      orderType = isLong ? 'BUY_STOP' : 'SELL_STOP';
      entryPrice = roundPx(isLong ? price + atr * 0.8 : price - atr * 0.8, price);
    } else {
      entryPrice = roundPx(price, price);
    }

    const slPrice = roundPx(isLong ? entryPrice - riskDist : entryPrice + riskDist, price);
    const tpPrice = roundPx(isLong ? entryPrice + riskDist * targetRR : entryPrice - riskDist * targetRR, price);

    drawingsToAdd.push({
      id: `ai_pos_${stamp}`,
      type: isLong ? 'long_position' : 'short_position',
      startTime: lastMs,
      startPrice: entryPrice,
      endTime: futureMs,
      endPrice: tpPrice,
      slPrice,
      tpPrice,
      lockRR: true,
      color: isLong ? '#059669' : '#DC2626',
    });

    signal = {
      action: isLong ? 'BUY' : 'SELL',
      orderType,
      confidence: trendBull === isLong ? 78 : 64,
      setupName: `AI Native ${isLong ? 'Long' : 'Short'} ${orderType === 'MARKET' ? 'Market' : orderType.replace('_', ' ')}`,
      reasoning: `Arah tren SMA10/30 ${trendBull ? 'BULLISH' : 'BEARISH'} (range ${roundPx(recentLow, price)}–${roundPx(recentHigh, price)}). Entry ${entryPrice}, SL ${slPrice}, TP ${tpPrice} (RR 1:${targetRR.toFixed(1)}).`,
      technicalEvaluation: `ATR ~${roundPx(atr, price)} • Posisi harga di zona ${price <= mid ? 'DISCOUNT' : 'PREMIUM'}.`,
      entryPrice,
      slPrice,
      tpPrice,
      plannedRR: targetRR,
      riskPercent: opts.riskPercent,
      slDistancePips: roundPx(riskDist, price),
    };
    actionsDone.push(`${isLong ? 'Long' : 'Short'} Position Tool (1:${targetRR.toFixed(1)})`);

    if (wantsExecute && opts.allowAutoExecute) {
      executeAction = {
        kind: orderType === 'MARKET' ? 'MARKET' : 'PENDING',
        side,
        orderType,
        entryPrice,
        slPrice,
        tpPrice,
      };
      actionsDone.push(`Auto-Entry ${orderType}`);
    }
  }

  if (drawingsToAdd.length === 0) {
    // Fallback: always draw helpful S/R + Trendline + setup if user wrote free text
    const resLevel = roundPx(recentHigh, price);
    const supLevel = roundPx(recentLow, price);
    drawingsToAdd.push(
      { id: `ai_sr_r_${stamp}`, type: 'hline', price: resLevel, color: '#DC2626' },
      { id: `ai_sr_s_${stamp}`, type: 'hline', price: supLevel, color: '#059669' },
    );
    actionsDone.push(`S/R (${supLevel} – ${resLevel})`);
  }

  return {
    summary: `Selesai menjalankan perintah di ${opts.symbol} ${opts.timeframe}: ${actionsDone.join(', ')}.`,
    drawingsToAdd,
    signal,
    executeAction,
  };
}
