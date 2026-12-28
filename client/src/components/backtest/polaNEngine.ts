import {
  MartingaleConfig,
  MartingaleSide,
  accountToIdr,
  applySlippage,
  calcPositionMargin,
  calcPositionPnl,
  getAccountSpec,
} from './martingaleEngine';

export type PolaNMode = 'SINGLE_BUY_STOP' | 'SINGLE_SELL_STOP' | 'STRADDLE_OCO';
export type PolaNOrderType = 'BUY_STOP' | 'SELL_STOP';
export type PolaNLotMode = 'risk_pct' | 'fixed';
export type PolaNExitReason =
  | 'TP'
  | 'SL'
  | 'MANUAL'
  | 'DD_STOP'
  | 'EXPIRED_TIME'
  | 'EXPIRED_NARROWER'
  | 'EXPIRED_BROKEN_BOX'
  | 'OCO_CANCEL';

export interface PolaNCandle {
  time: string | Date | number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface PolaNConfig {
  /** Confirmed fractal radius (1 = diapit 1 candle lebih rendah/tinggi di kiri & kanan, sesuai Blueprint PDF) */
  pivotRadius: number;
  /** Target Take Profit multiplier dari 1R (baku = 1.5, M1 NAS100 preset = 1.0) */
  rrRatio: number;
  /** Buffer Stop Loss di luar fraktal berlawanan (dalam unit harga simbol, mis. XAUUSD 0.50 atau 1.00) */
  slBufferPrice: number;
  /** Umur maksimal pending order sebelum dibatalkan (baku PDF = 12-15 candle) */
  maxPendingBars: number;
  /** Batalkan instan jika terbentuk swing high/low baru yang lebih sempit di dalam kotak */
  enableNarrowerInvalidation: boolean;
  /** Aktifkan mode Double Order Straddle + OCO saat harga di 35%-65% kotak */
  enableStraddleOco: boolean;
  /** Batas bawah zona konsolidasi tengah (baku = 0.35) */
  lowZonePct: number;
  /** Batas atas zona konsolidasi tengah (baku = 0.65) */
  highZonePct: number;
  /** Hindari pasang order baru pada jam rollover bursa 04:00-06:00 WIB (21:00-23:00 UTC) */
  skipRolloverWib: boolean;
  /** Filter rentang kotak minimum/maksimum (0 = nonaktif) */
  useSpanFilter: boolean;
  minSpanPrice: number;
  maxSpanPrice: number;
  /** Money management: persen risiko per transaksi (baku Prop Firm 0.5%, batas 0.5%-1.0%) */
  lotMode: PolaNLotMode;
  riskPercent: number;
  fixedLot: number;
  /** Max drawdown stop % (0 = nonaktif) */
  maxDrawdownStopPct: number;
  /** Tunggu minimal N candle setelah trade/cancel sebelum arm kotak baru */
  cooldownBars: number;
  /** Izinkan entry berulang otomatis ketika bot RUNNING */
  autoRearm: boolean;
  /** Tampilkan garis h_b / l_c / pending / SL / TP di chart */
  showLinesOnChart: boolean;
  /** Pessimistic stop-first saat high & low candle menyentuh SL & TP bersamaan */
  pessimisticStopFirst: boolean;
}

export interface PolaNChecklistItem {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface PolaNBox {
  hb: number;
  hbTimeMs: number;
  hbIdx: number;
  lc: number;
  lcTimeMs: number;
  lcIdx: number;
  boxCreatedTimeMs: number;
  span: number;
  posRatio: number; // raw (price - lc) / span
  posRatioClamped: number; // 0..1
  alreadyBroken: boolean;
  mode: PolaNMode;
  buyEntry: number;
  buySl: number;
  buyRisk: number;
  buyTp: number;
  sellEntry: number;
  sellSl: number;
  sellRisk: number;
  sellTp: number;
  buffer: number;
  inSpanRange: boolean;
  isRolloverWib: boolean;
  lastClosedPrice: number;
  lastCandleTimeMs: number;
  recentHighs: Array<{ timeMs: number; price: number }>;
  recentLows: Array<{ timeMs: number; price: number }>;
  checklist: PolaNChecklistItem[];
}

export interface PolaNPendingOrder {
  id: string;
  groupId: string;
  orderType: PolaNOrderType;
  side: MartingaleSide;
  entryPrice: number;
  slPrice: number;
  tpPrice: number;
  lot: number;
  riskAmountAccount: number;
  boxHb: number;
  boxLc: number;
  boxStartTimeMs?: number;
  boxCreatedTimeMs: number;
  placedTimeMs: number;
  placedBarTimeMs: number;
  barsWaited: number;
  maxBars: number;
  mode: PolaNMode;
}

export interface PolaNPosition {
  id: string;
  groupId: string;
  side: MartingaleSide;
  orderType: PolaNOrderType;
  openPrice: number;
  slPrice: number;
  tpPrice: number;
  lot: number;
  riskPrice: number;
  riskAmountAccount: number;
  openTimeMs: number;
  openTime: string;
  marginAccount: number;
  boxHb: number;
  boxLc: number;
  boxStartTimeMs?: number;
}

export interface PolaNLogRecord {
  id: string;
  kind: 'TRADE' | 'EXPIRED';
  side: MartingaleSide;
  orderType: PolaNOrderType;
  entryPrice: number;
  exitPrice: number | null;
  slPrice: number;
  tpPrice: number;
  lot: number;
  openTime: string;
  closeTime: string;
  pnlAccount: number;
  pnlIdr: number;
  pnlUsd: number;
  rMultiple: number;
  barsHeld: number;
  reason: PolaNExitReason;
  note?: string;
}

export interface PolaNState {
  isRunning: boolean;
  pendingOrders: PolaNPendingOrder[];
  positions: PolaNPosition[];
  logs: PolaNLogRecord[];
  lastProcessedBarMs: number | null;
  lastArmedBoxKey: string | null;
  cooldownLeft: number;
  peakCumR: number;
  cumR: number;
  maxDrawdownR: number;
  seq: number;
  statusNote: string;
}

export interface PolaNMetrics {
  tradesCount: number;
  wins: number;
  losses: number;
  winRatePct: number;
  breakEvenWinRatePct: number;
  alphaPct: number;
  profitFactor: number;
  netPnlAccount: number;
  netPnlIdr: number;
  netR: number;
  expectancyR: number;
  maxDrawdownR: number;
  expiredCount: number;
  floatingPnlAccount: number;
  floatingPnlIdr: number;
}

export interface PolaNSymbolPreset {
  label: string;
  slBufferPrice: number;
  minSpanPrice: number;
  maxSpanPrice: number;
  rrRatio: number;
  note: string;
}

export const DEFAULT_POLA_N_CONFIG: PolaNConfig = {
  pivotRadius: 1,
  rrRatio: 1.5,
  slBufferPrice: 0.5,
  maxPendingBars: 14,
  enableNarrowerInvalidation: true,
  enableStraddleOco: true,
  lowZonePct: 35,
  highZonePct: 65,
  skipRolloverWib: true,
  useSpanFilter: false,
  minSpanPrice: 0,
  maxSpanPrice: 0,
  lotMode: 'risk_pct',
  riskPercent: 0.5,
  fixedLot: 0.01,
  maxDrawdownStopPct: 0,
  cooldownBars: 0,
  autoRearm: true,
  showLinesOnChart: true,
  pessimisticStopFirst: true,
};

export function toTimeMs(t: string | Date | number): number {
  if (typeof t === 'number') return t > 1e11 ? Math.round(t) : Math.round(t * 1000);
  if (t instanceof Date) return t.getTime();
  const ms = new Date(t).getTime();
  return Number.isFinite(ms) ? ms : Date.now();
}

export function isRolloverHourWib(timeMs: number): boolean {
  const d = new Date(timeMs);
  const utcH = d.getUTCHours();
  // WIB = UTC+7 -> 04:00-05:59 WIB == 21:00-22:59 UTC
  return utcH === 21 || utcH === 22;
}

/**
 * Reference presets strictly matching the attached Pola N Baku PDF Forensic Report & Blueprint.
 */
export function getPolaNSymbolPreset(symbol: string, timeframe: string, refPrice = 0): PolaNSymbolPreset {
  const s = String(symbol || '').toUpperCase();
  const tf = String(timeframe || 'M30').toUpperCase();

  if (s.includes('XAU') || s.includes('GOLD')) {
    if (tf === 'M30') return { label: 'XAUUSD M30 (Sweet Spot)', slBufferPrice: 0.5, minSpanPrice: 4, maxSpanPrice: 40, rrRatio: 1.5, note: 'PDF: WR 61.14%, PF 2.37, buffer $0.50' };
    if (tf === 'M15') return { label: 'XAUUSD M15 (Prop Rush)', slBufferPrice: 0.5, minSpanPrice: 3, maxSpanPrice: 28, rrRatio: 1.5, note: 'PDF: WR 59.74%, PF 2.19, MDD -10.3R' };
    if (tf === 'H1') return { label: 'XAUUSD H1 (Swing)', slBufferPrice: 0.5, minSpanPrice: 6, maxSpanPrice: 60, rrRatio: 1.5, note: 'PDF: WR 61.58%, PF 2.33, MDD -9.9R' };
    if (tf === 'H4') return { label: 'XAUUSD H4 (Kokoh)', slBufferPrice: 1.0, minSpanPrice: 10, maxSpanPrice: 100, rrRatio: 1.5, note: 'PDF: WR 59.89%, PF 2.36, MDD -6.6R' };
    if (tf === 'M5') return { label: 'XAUUSD M5 (Scalp)', slBufferPrice: 0.5, minSpanPrice: 1.5, maxSpanPrice: 14, rrRatio: 1.5, note: 'PDF: WR 54.97%, PF 1.78' };
    return { label: 'XAUUSD M1 (Mesin)', slBufferPrice: 0.5, minSpanPrice: 0.8, maxSpanPrice: 8, rrRatio: 1.5, note: 'PDF: Wajib EA/otomatis, hindari manual M1' };
  }

  if (s.includes('USTEC') || s.includes('NAS100') || s.includes('NDX') || s.includes('NQ')) {
    if (tf === 'M30') return { label: 'NAS100 M30 (PF 3.00)', slBufferPrice: 2.0, minSpanPrice: 40, maxSpanPrice: 150, rrRatio: 1.5, note: 'PDF: Span 40-150 pts, WR 66.78%, PF 3.00' };
    if (tf === 'M15') return { label: 'NAS100 M15 (PF 2.84)', slBufferPrice: 2.0, minSpanPrice: 25, maxSpanPrice: 80, rrRatio: 1.5, note: 'PDF: Span 25-80 pts, WR 65.82%, PF 2.84' };
    if (tf === 'M1') return { label: 'NAS100 M1 (RR 1:1)', slBufferPrice: 1.5, minSpanPrice: 8, maxSpanPrice: 35, rrRatio: 1.0, note: 'PDF: Span 8-35 pts, RR 1:1, WR 71.20%' };
    return { label: `NAS100 ${tf}`, slBufferPrice: 2.0, minSpanPrice: 20, maxSpanPrice: 160, rrRatio: 1.5, note: 'Diadaptasi dari preset Nasdaq PDF' };
  }

  if (s.includes('EURUSD')) {
    return { label: `EURUSD ${tf}`, slBufferPrice: 0.0001, minSpanPrice: tf === 'M30' ? 0.0018 : 0.0008, maxSpanPrice: tf === 'M30' ? 0.005 : 0.008, rrRatio: 1.5, note: 'PDF M30: Span 18-50 pips, WR 62.5%, PF 2.45' };
  }
  if (s.includes('GBPUSD')) {
    return { label: `GBPUSD ${tf}`, slBufferPrice: 0.0001, minSpanPrice: tf === 'M30' ? 0.0022 : 0.001, maxSpanPrice: tf === 'M30' ? 0.0065 : 0.01, rrRatio: 1.5, note: 'PDF M30: Span 22-65 pips, WR 63.1%, PF 2.56' };
  }
  if (s.includes('GBPJPY')) {
    return { label: `GBPJPY ${tf}`, slBufferPrice: 0.01, minSpanPrice: tf === 'M30' ? 0.28 : 0.12, maxSpanPrice: tf === 'M30' ? 0.9 : 1.4, rrRatio: 1.5, note: 'PDF M30: Span 28-90 pips, WR 64.2%, PF 2.68' };
  }

  if (s.includes('BTC') || s.includes('ETH') || s.includes('SOL')) {
    const px = refPrice > 0 ? refPrice : s.includes('BTC') ? 45000 : 2500;
    const buf = Number((px * 0.00025).toFixed(2));
    const minS = tf === 'M1' ? Number((px * 0.0008).toFixed(2)) : Number((px * 0.003).toFixed(2));
    const maxS = tf === 'M1' ? Number((px * 0.008).toFixed(2)) : Number((px * 0.025).toFixed(2));
    return { label: `Kripto ${tf} (Adaptif)`, slBufferPrice: buf, minSpanPrice: minS, maxSpanPrice: maxS, rrRatio: 1.5, note: 'PDF: 220 koin H1 WR 51.41%, PF 1.85' };
  }

  const fallbackBuf = refPrice > 0 ? Number((refPrice * 0.0002).toFixed(5)) : 0.0005;
  return { label: `Default ${tf}`, slBufferPrice: fallbackBuf, minSpanPrice: 0, maxSpanPrice: 0, rrRatio: 1.5, note: 'Aturan baku Pola N + RR 1:1.5' };
}

export function createInitialPolaNState(): PolaNState {
  return {
    isRunning: false,
    pendingOrders: [],
    positions: [],
    logs: [],
    lastProcessedBarMs: null,
    lastArmedBoxKey: null,
    cooldownLeft: 0,
    peakCumR: 0,
    cumR: 0,
    maxDrawdownR: 0,
    seq: 1,
    statusNote: 'Siap — klik Start atau Pasang Setup Pola N.',
  };
}

function getEffectiveBuffer(config: PolaNConfig, span: number): number {
  const raw = Number(config.slBufferPrice);
  if (Number.isFinite(raw) && raw >= 0) return raw;
  return Math.max(0, span * 0.05);
}

/**
 * Finds confirmed local fractal swings (no repainting: only indices <= maxConfirmedIdx).
 */
export function findConfirmedSwings(
  candles: PolaNCandle[],
  pivotRadius: number,
  assumeLastBarForming = true,
  maxLookbackBars = 600,
): { highs: Array<{ idx: number; timeMs: number; price: number }>; lows: Array<{ idx: number; timeMs: number; price: number }> } {
  const r = Math.max(1, Math.min(5, Math.round(pivotRadius || 1)));
  const n = candles.length;
  const endLimit = assumeLastBarForming ? n - 1 - r : n - r;
  const highs: Array<{ idx: number; timeMs: number; price: number }> = [];
  const lows: Array<{ idx: number; timeMs: number; price: number }> = [];
  if (endLimit <= r) return { highs, lows };

  const startIdx = maxLookbackBars > 0 ? Math.max(r, endLimit - maxLookbackBars) : r;
  for (let i = startIdx; i < endLimit; i++) {
    const cur = candles[i];
    if (!cur || !(cur.high > 0) || !(cur.low > 0)) continue;
    let isH = true;
    let isL = true;
    for (let k = i - r; k <= i + r; k++) {
      if (k === i) continue;
      if (candles[k].high >= cur.high) isH = false;
      if (candles[k].low <= cur.low) isL = false;
    }
    const timeMs = toTimeMs(cur.time);
    if (isH) highs.push({ idx: i, timeMs, price: cur.high });
    if (isL) lows.push({ idx: i, timeMs, price: cur.low });
  }
  return { highs, lows };
}

/**
 * Detects the latest valid Pola N Baku Bounding Box (h_b, l_c) strictly from confirmed candles.
 */
export function detectPolaNBox(
  candles: PolaNCandle[],
  config: PolaNConfig,
  livePrice?: number,
  assumeLastBarForming = true,
  refTimeMs?: number,
): PolaNBox | null {
  if (!candles || candles.length < Math.max(5, config.pivotRadius * 2 + 3)) return null;
  // Bounded lookback keeps USTEC/XAU (250k+ bars) O(1) per tick instead of rescanning full history
  let { highs, lows } = findConfirmedSwings(candles, config.pivotRadius, assumeLastBarForming, 600);
  if (highs.length === 0 || lows.length === 0) {
    ({ highs, lows } = findConfirmedSwings(candles, config.pivotRadius, assumeLastBarForming, 2400));
  }
  if (highs.length === 0 || lows.length === 0) return null;

  const lastBar = candles[candles.length - 1];
  const lastMs = refTimeMs ?? toTimeMs(lastBar.time);
  const price = Number(livePrice && livePrice > 0 ? livePrice : lastBar.close);
  if (!(price > 0)) return null;

  // Walk backwards to pick latest valid pair where h_b > l_c
  let hb = highs[highs.length - 1];
  let lc = lows[lows.length - 1];
  if (hb.price <= lc.price) {
    // Try pairing latest high with prior lower low, or latest low with prior higher high
    const altLow = [...lows].reverse().find((l) => l.price < hb.price);
    const altHigh = [...highs].reverse().find((h) => h.price > lc.price);
    if (altLow && altHigh) {
      if (Math.min(hb.idx, altLow.idx) >= Math.min(altHigh.idx, lc.idx)) lc = altLow;
      else hb = altHigh;
    } else if (altLow) {
      lc = altLow;
    } else if (altHigh) {
      hb = altHigh;
    } else {
      return null;
    }
  }

  const span = hb.price - lc.price;
  if (!(span > 0)) return null;

  const posRatio = (price - lc.price) / span;
  const posRatioClamped = Math.max(0, Math.min(1, posRatio));
  const alreadyBroken = posRatio < 0 || posRatio > 1;
  const lowTh = Math.max(0.05, Math.min(0.49, (config.lowZonePct || 35) / 100));
  const highTh = Math.max(0.51, Math.min(0.95, (config.highZonePct || 65) / 100));

  let mode: PolaNMode;
  if (posRatio > highTh) mode = 'SINGLE_BUY_STOP';
  else if (posRatio < lowTh) mode = 'SINGLE_SELL_STOP';
  else mode = config.enableStraddleOco ? 'STRADDLE_OCO' : (posRatio >= 0.5 ? 'SINGLE_BUY_STOP' : 'SINGLE_SELL_STOP');

  const buffer = getEffectiveBuffer(config, span);
  const rr = Math.max(0.5, Number(config.rrRatio) || 1.5);

  const buyEntry = hb.price;
  const buySl = lc.price - buffer;
  const buyRisk = Math.max(1e-8, buyEntry - buySl);
  const buyTp = buyEntry + rr * buyRisk;

  const sellEntry = lc.price;
  const sellSl = hb.price + buffer;
  const sellRisk = Math.max(1e-8, sellSl - sellEntry);
  const sellTp = sellEntry - rr * sellRisk;

  const minOk = config.minSpanPrice > 0 ? span >= config.minSpanPrice : true;
  const maxOk = config.maxSpanPrice > 0 ? span <= config.maxSpanPrice : true;
  const inSpanRange = !config.useSpanFilter || (minOk && maxOk);
  const isRolloverWib = isRolloverHourWib(lastMs);

  const checklist: PolaNChecklistItem[] = [
    {
      id: 'box',
      label: 'Bounding Box (h_b & l_c) Jelas',
      ok: span > 0 && inSpanRange,
      detail: inSpanRange ? `Span ${span.toFixed(span < 1 ? 5 : 2)}` : `Span ${span.toFixed(span < 1 ? 5 : 2)} di luar filter`,
    },
    {
      id: 'sl',
      label: 'SL di Luar Fraktal Lawan',
      ok: buffer >= 0,
      detail: `Buffer ${buffer}`,
    },
    {
      id: 'rr',
      label: 'Target Asimetris ≥ 1:1.5R',
      ok: rr >= 1.5,
      detail: `RR 1:${rr.toFixed(2)}`,
    },
    {
      id: 'risk',
      label: 'Risiko Modal 0.5% – 1.0%',
      ok: config.lotMode === 'fixed' || (config.riskPercent > 0 && config.riskPercent <= 1.0),
      detail: config.lotMode === 'fixed' ? `Fixed ${config.fixedLot}L` : `${config.riskPercent}% / trade`,
    },
    {
      id: 'rollover',
      label: 'Bukan Jam Rollover (04–06 WIB)',
      ok: !isRolloverWib,
      detail: isRolloverWib ? 'Sedang Rollover WIB!' : 'Sesi aman',
    },
    {
      id: 'expired',
      label: 'Disiplin Expired Rule Aktif',
      ok: config.maxPendingBars > 0 && config.enableNarrowerInvalidation,
      detail: `Max ${config.maxPendingBars} bar • Sempit=${config.enableNarrowerInvalidation ? 'ON' : 'OFF'}`,
    },
  ];

  return {
    hb: hb.price,
    hbTimeMs: hb.timeMs,
    hbIdx: hb.idx,
    lc: lc.price,
    lcTimeMs: lc.timeMs,
    lcIdx: lc.idx,
    boxCreatedTimeMs: Math.max(hb.timeMs, lc.timeMs),
    span,
    posRatio,
    posRatioClamped,
    alreadyBroken,
    mode,
    buyEntry,
    buySl,
    buyRisk,
    buyTp,
    sellEntry,
    sellSl,
    sellRisk,
    sellTp,
    buffer,
    inSpanRange,
    isRolloverWib,
    lastClosedPrice: lastBar.close,
    lastCandleTimeMs: lastMs,
    recentHighs: highs.slice(-24).map((h) => ({ timeMs: h.timeMs, price: h.price })),
    recentLows: lows.slice(-24).map((l) => ({ timeMs: l.timeMs, price: l.price })),
    checklist,
  };
}

/**
 * Checks the Golden Rule ("ATURAN PEMBATALAN INSTAN"):
 * Only cancels if a NEW confirmed swing high/low forms STRICTLY AFTER the pending order was placed
 * (not an old historical swing formed before the user clicked Start!).
 */
export function checkNarrowerSwingInsideBox(
  candles: PolaNCandle[],
  hb: number,
  lc: number,
  afterTimeMs: number,
  pivotRadius: number,
  assumeLastBarForming = true,
): { invalidated: boolean; reason: 'NEW_LOWER_HIGH' | 'NEW_HIGHER_LOW' | null; price: number | null } {
  const { highs, lows } = findConfirmedSwings(candles, pivotRadius, assumeLastBarForming);
  const newHigh = highs.find((h) => h.timeMs > afterTimeMs && h.price < hb && h.price > lc);
  if (newHigh) {
    return { invalidated: true, reason: 'NEW_LOWER_HIGH', price: newHigh.price };
  }
  const newLow = lows.find((l) => l.timeMs > afterTimeMs && l.price > lc && l.price < hb);
  if (newLow) {
    return { invalidated: true, reason: 'NEW_HIGHER_LOW', price: newLow.price };
  }
  return { invalidated: false, reason: null, price: null };
}

/**
 * Calculates lot size strictly matching Exness brokerSpec / IDC / USC / USD account conversion.
 */
export function calcPolaNLot(
  balanceAccount: number,
  entryPrice: number,
  slPrice: number,
  config: PolaNConfig,
  acctCfg: MartingaleConfig,
): { lot: number; riskAmountAccount: number } {
  const minLot = acctCfg.brokerSpec?.minLot && acctCfg.brokerSpec.minLot > 0 ? acctCfg.brokerSpec.minLot : 0.01;
  const lotStep = acctCfg.brokerSpec?.lotStep && acctCfg.brokerSpec.lotStep > 0 ? acctCfg.brokerSpec.lotStep : 0.01;
  const maxLot = acctCfg.brokerSpec?.maxBrokerLot && acctCfg.brokerSpec.maxBrokerLot > 0 ? acctCfg.brokerSpec.maxBrokerLot : 50;

  if (config.lotMode === 'fixed') {
    const stepped = Math.max(minLot, Math.min(maxLot, Math.round(config.fixedLot / lotStep) * lotStep));
    const lossPerLot = Math.abs(calcPositionPnl('BUY', entryPrice, slPrice, 1, acctCfg).pnlAccount);
    return { lot: Number(stepped.toFixed(4)), riskAmountAccount: lossPerLot * stepped };
  }

  const riskBudget = Math.max(0, balanceAccount) * (Math.max(0.05, config.riskPercent) / 100);
  const lossPerLot = Math.abs(
    calcPositionPnl(entryPrice > slPrice ? 'BUY' : 'SELL', entryPrice, slPrice, 1, acctCfg).pnlAccount,
  );
  if (!(lossPerLot > 0) || !(riskBudget > 0)) {
    return { lot: minLot, riskAmountAccount: 0 };
  }
  const rawLot = riskBudget / lossPerLot;
  const stepped = Math.max(minLot, Math.min(maxLot, Math.floor(rawLot / lotStep) * lotStep));
  return { lot: Number(stepped.toFixed(4)), riskAmountAccount: lossPerLot * stepped };
}

/**
 * Arms pending Stop order(s) from the detected Pola N box (Single BUY_STOP, Single SELL_STOP, or Straddle OCO).
 */
export function armPolaNOrders(
  state: PolaNState,
  box: PolaNBox,
  balanceAccount: number,
  config: PolaNConfig,
  acctCfg: MartingaleConfig,
  nowBarMs: number,
  replaceExisting = false,
): PolaNState {
  if (!replaceExisting && (state.positions.length > 0 || state.pendingOrders.length > 0)) return state;
  if (!replaceExisting && config.skipRolloverWib && box.isRolloverWib) {
    return { ...state, statusNote: 'AKTIF (Hold): Jam Rollover bursa 04:00–06:00 WIB' };
  }
  if (!replaceExisting && box.alreadyBroken) {
    return {
      ...state,
      statusNote: `AKTIF (Tunggu kotak baru): harga sudah tembus ${box.posRatio > 1 ? 'atap h_b' : 'lantai l_c'}`,
    };
  }
  if (!replaceExisting && config.useSpanFilter && !box.inSpanRange) {
    return {
      ...state,
      statusNote: `AKTIF (Skip): Span ${box.span.toFixed(2)} di luar [${config.minSpanPrice}..${config.maxSpanPrice}]`,
    };
  }
  const groupId = `pn_grp_${state.seq}`;
  const orders: PolaNPendingOrder[] = [];
  let seq = state.seq;

  if (box.mode === 'SINGLE_BUY_STOP' || box.mode === 'STRADDLE_OCO') {
    const { lot, riskAmountAccount } = calcPolaNLot(balanceAccount, box.buyEntry, box.buySl, config, acctCfg);
    orders.push({
      id: `pn_ord_${seq++}`,
      groupId,
      orderType: 'BUY_STOP',
      side: 'BUY',
      entryPrice: box.buyEntry,
      slPrice: box.buySl,
      tpPrice: box.buyTp,
      lot,
      riskAmountAccount,
      boxHb: box.hb,
      boxLc: box.lc,
      boxStartTimeMs: Math.min(box.hbTimeMs, box.lcTimeMs),
      boxCreatedTimeMs: box.boxCreatedTimeMs,
      placedTimeMs: nowBarMs,
      placedBarTimeMs: nowBarMs,
      barsWaited: 0,
      maxBars: Math.max(1, config.maxPendingBars),
      mode: box.mode,
    });
  }

  if (box.mode === 'SINGLE_SELL_STOP' || box.mode === 'STRADDLE_OCO') {
    const { lot, riskAmountAccount } = calcPolaNLot(balanceAccount, box.sellEntry, box.sellSl, config, acctCfg);
    orders.push({
      id: `pn_ord_${seq++}`,
      groupId,
      orderType: 'SELL_STOP',
      side: 'SELL',
      entryPrice: box.sellEntry,
      slPrice: box.sellSl,
      tpPrice: box.sellTp,
      lot,
      riskAmountAccount,
      boxHb: box.hb,
      boxLc: box.lc,
      boxStartTimeMs: Math.min(box.hbTimeMs, box.lcTimeMs),
      boxCreatedTimeMs: box.boxCreatedTimeMs,
      placedTimeMs: nowBarMs,
      placedBarTimeMs: nowBarMs,
      barsWaited: 0,
      maxBars: Math.max(1, config.maxPendingBars),
      mode: box.mode,
    });
  }

  const label =
    box.mode === 'STRADDLE_OCO'
      ? `Pasang STRADDLE OCO (B-STOP ${box.buyEntry.toFixed(2)} / S-STOP ${box.sellEntry.toFixed(2)})`
      : box.mode === 'SINGLE_BUY_STOP'
        ? `Pasang BUY STOP @ ${box.buyEntry.toFixed(2)} (SL ${box.buySl.toFixed(2)}, TP ${box.buyTp.toFixed(2)})`
        : `Pasang SELL STOP @ ${box.sellEntry.toFixed(2)} (SL ${box.sellSl.toFixed(2)}, TP ${box.sellTp.toFixed(2)})`;

  return {
    ...state,
    pendingOrders: orders,
    lastArmedBoxKey: `${box.hbTimeMs}_${box.lcTimeMs}_${box.hb}_${box.lc}`,
    seq,
    statusNote: label,
  };
}

function recordClosedPosition(
  state: PolaNState,
  pos: PolaNPosition,
  exitPrice: number,
  reason: PolaNExitReason,
  closeTimeMs: number,
  acctCfg: MartingaleConfig,
): { nextState: PolaNState; log: PolaNLogRecord } {
  const pnl = calcPositionPnl(pos.side, pos.openPrice, exitPrice, pos.lot, acctCfg);
  const priceMove = pos.side === 'BUY' ? exitPrice - pos.openPrice : pos.openPrice - exitPrice;
  const rMultiple = pos.riskPrice > 0 ? priceMove / pos.riskPrice : 0;
  const cumR = state.cumR + rMultiple;
  const peakCumR = Math.max(state.peakCumR, cumR);
  const ddR = peakCumR - cumR;
  const maxDrawdownR = Math.max(state.maxDrawdownR, ddR);

  const log: PolaNLogRecord = {
    id: `pn_log_${state.seq}`,
    kind: 'TRADE',
    side: pos.side,
    orderType: pos.orderType,
    entryPrice: pos.openPrice,
    exitPrice,
    slPrice: pos.slPrice,
    tpPrice: pos.tpPrice,
    lot: pos.lot,
    openTime: pos.openTime,
    closeTime: new Date(closeTimeMs).toISOString(),
    pnlAccount: pnl.pnlAccount,
    pnlIdr: pnl.pnlIdr,
    pnlUsd: pnl.pnlUsd,
    rMultiple,
    barsHeld: Math.max(0, Math.round((closeTimeMs - pos.openTimeMs) / 60_000)),
    reason,
  };

  return {
    log,
    nextState: {
      ...state,
      positions: state.positions.filter((p) => p.id !== pos.id),
      logs: [log, ...state.logs].slice(0, 300),
      cumR,
      peakCumR,
      maxDrawdownR,
      seq: state.seq + 1,
      statusNote: `Closed ${pos.side} (${reason}) ${rMultiple >= 0 ? '+' : ''}${rMultiple.toFixed(2)}R`,
    },
  };
}

function recordExpiredOrder(
  state: PolaNState,
  ord: PolaNPendingOrder,
  reason: PolaNExitReason,
  closeTimeMs: number,
  note: string,
): PolaNState {
  const log: PolaNLogRecord = {
    id: `pn_exp_${state.seq}`,
    kind: 'EXPIRED',
    side: ord.side,
    orderType: ord.orderType,
    entryPrice: ord.entryPrice,
    exitPrice: null,
    slPrice: ord.slPrice,
    tpPrice: ord.tpPrice,
    lot: ord.lot,
    openTime: new Date(ord.placedTimeMs).toISOString(),
    closeTime: new Date(closeTimeMs).toISOString(),
    pnlAccount: 0,
    pnlIdr: 0,
    pnlUsd: 0,
    rMultiple: 0,
    barsHeld: ord.barsWaited,
    reason,
    note,
  };
  return {
    ...state,
    logs: [log, ...state.logs].slice(0, 300),
    seq: state.seq + 1,
    statusNote: note,
  };
}

export interface PolaNStepEvent {
  type: 'FILL' | 'TP' | 'SL' | 'EXPIRED' | 'ARMED';
  side?: MartingaleSide;
  message: string;
  pnlAccount?: number;
  rMultiple?: number;
}

/**
 * Evaluates live/replay ticks against Pola N pending stops (with instant OCO) & open positions (SL/TP).
 */
export function stepPolaNTick(
  prev: PolaNState,
  bid: number,
  ask: number,
  timeMs: number,
  config: PolaNConfig,
  acctCfg: MartingaleConfig,
): { state: PolaNState; events: PolaNStepEvent[] } {
  const events: PolaNStepEvent[] = [];
  if ((prev.positions.length === 0 && prev.pendingOrders.length === 0) || !(bid > 0) || !(ask > 0)) {
    return { state: prev, events };
  }
  let st = prev;

  // 1. Check open positions (pessimistic SL-first!)
  for (const pos of [...st.positions]) {
    const hitSl = pos.side === 'BUY' ? bid <= pos.slPrice : ask >= pos.slPrice;
    const hitTp = pos.side === 'BUY' ? bid >= pos.tpPrice : ask <= pos.tpPrice;
    if (hitSl || hitTp) {
      const reason: PolaNExitReason = hitSl ? 'SL' : 'TP';
      const rawExit = hitSl ? pos.slPrice : pos.tpPrice;
      const exitPrice = hitSl
        ? applySlippage(pos.side, false, rawExit, acctCfg.slippagePoints, acctCfg.pointSize)
        : rawExit;
      const res = recordClosedPosition(st, pos, exitPrice, reason, timeMs, acctCfg);
      st = { ...res.nextState, cooldownLeft: config.cooldownBars };
      events.push({
        type: reason,
        side: pos.side,
        pnlAccount: res.log.pnlAccount,
        rMultiple: res.log.rMultiple,
        message: `Pola N ${reason} ${pos.side} @ ${exitPrice.toFixed(2)} (${res.log.rMultiple >= 0 ? '+' : ''}${res.log.rMultiple.toFixed(2)}R)`,
      });
    }
  }

  // 2. Check pending Stop orders (trigger + instant OCO partner cancellation!)
  if (st.positions.length === 0 && st.pendingOrders.length > 0) {
    const triggered = st.pendingOrders.find((ord) =>
      ord.orderType === 'BUY_STOP' ? ask >= ord.entryPrice : bid <= ord.entryPrice,
    );
    if (triggered) {
      const fillPrice = applySlippage(
        triggered.side,
        true,
        triggered.side === 'BUY' ? Math.max(ask, triggered.entryPrice) : Math.min(bid, triggered.entryPrice),
        acctCfg.slippagePoints,
        acctCfg.pointSize,
      );
      const riskPrice = Math.max(1e-8, Math.abs(fillPrice - triggered.slPrice));
      const pos: PolaNPosition = {
        id: `pn_pos_${st.seq}`,
        groupId: triggered.groupId,
        side: triggered.side,
        orderType: triggered.orderType,
        openPrice: fillPrice,
        slPrice: triggered.slPrice,
        tpPrice: triggered.tpPrice,
        lot: triggered.lot,
        riskPrice,
        riskAmountAccount: triggered.riskAmountAccount,
        openTimeMs: timeMs,
        openTime: new Date(timeMs).toISOString(),
        marginAccount: calcPositionMargin(fillPrice, triggered.lot, acctCfg),
        boxHb: triggered.boxHb,
        boxLc: triggered.boxLc,
        boxStartTimeMs: triggered.boxStartTimeMs,
      };
      const ocoOthers = st.pendingOrders.filter((o) => o.id !== triggered.id);
      st = {
        ...st,
        positions: [...st.positions, pos],
        pendingOrders: [],
        seq: st.seq + 1,
        statusNote: `Fill ${triggered.orderType.replace('_', ' ')} ${triggered.lot}L @ ${fillPrice.toFixed(2)}${ocoOthers.length ? ' (OCO batal)' : ''}`,
      };
      for (const o of ocoOthers) {
        st = recordExpiredOrder(st, o, 'OCO_CANCEL', timeMs, `OCO: pasangan ${triggered.orderType} terisi`);
      }
      events.push({
        type: 'FILL',
        side: pos.side,
        message: `Pola N ${triggered.orderType.replace('_', ' ')} FILLED @ ${fillPrice.toFixed(2)}`,
      });
    }
  }

  return { state: st, events };
}

/**
 * Steps Pola N Baku on each new bar close (handles Expired Rule #1 Time, Expired Rule #2 Narrower Swing, and Auto-Arming).
 */
export function stepPolaNBar(
  prev: PolaNState,
  candles: PolaNCandle[],
  latestBar: PolaNCandle,
  balanceAccount: number,
  config: PolaNConfig,
  acctCfg: MartingaleConfig,
  assumeLastBarForming = true,
): { state: PolaNState; events: PolaNStepEvent[]; box: PolaNBox | null } {
  const events: PolaNStepEvent[] = [];
  const barMs = toTimeMs(latestBar.time);
  const spread = Math.max(0, acctCfg.spreadPoints) * Math.max(0.00001, acctCfg.pointSize);
  let st = prev;

  // 1. Intrabar SL/TP check (pessimistic stop-first!)
  if (st.positions.length > 0) {
    for (const pos of [...st.positions]) {
      const hitSl = pos.side === 'BUY' ? latestBar.low <= pos.slPrice : latestBar.high + spread >= pos.slPrice;
      const hitTp = pos.side === 'BUY' ? latestBar.high >= pos.tpPrice : latestBar.low + spread <= pos.tpPrice;
      if (hitSl && (!hitTp || config.pessimisticStopFirst)) {
        const exitPrice = applySlippage(pos.side, false, pos.slPrice, acctCfg.slippagePoints, acctCfg.pointSize);
        const res = recordClosedPosition(st, pos, exitPrice, 'SL', barMs, acctCfg);
        st = { ...res.nextState, cooldownLeft: config.cooldownBars };
        events.push({ type: 'SL', side: pos.side, pnlAccount: res.log.pnlAccount, rMultiple: res.log.rMultiple, message: `Pola N SL ${pos.side} (-1R)` });
      } else if (hitTp) {
        const res = recordClosedPosition(st, pos, pos.tpPrice, 'TP', barMs, acctCfg);
        st = { ...res.nextState, cooldownLeft: config.cooldownBars };
        events.push({ type: 'TP', side: pos.side, pnlAccount: res.log.pnlAccount, rMultiple: res.log.rMultiple, message: `Pola N TP ${pos.side} (+${res.log.rMultiple.toFixed(2)}R)` });
      }
    }
  }

  // Only advance bar timers & arm once per unique bar timestamp.
  // If time jumped backward (e.g. entering Backtest Replay or scrubbing timeline slider back), treat it as a fresh new bar!
  const jumpedBackward = st.lastProcessedBarMs !== null && barMs < st.lastProcessedBarMs;
  if (jumpedBackward) {
    st = { ...st, lastProcessedBarMs: null, lastArmedBoxKey: null, cooldownLeft: 0 };
  }
  const isNewBar = st.lastProcessedBarMs === null || barMs > st.lastProcessedBarMs;
  if (!isNewBar) {
    const box = detectPolaNBox(candles, config, latestBar.close, assumeLastBarForming, barMs);
    return { state: st, events, box };
  }

  // 2. Evaluate pending orders: check intrabar fill OR Expired Rules!
  if (st.positions.length === 0 && st.pendingOrders.length > 0) {
    const buyOrd = st.pendingOrders.find((o) => o.orderType === 'BUY_STOP');
    const sellOrd = st.pendingOrders.find((o) => o.orderType === 'SELL_STOP');
    const buyHit = Boolean(buyOrd && latestBar.high + spread >= buyOrd.entryPrice);
    const sellHit = Boolean(sellOrd && latestBar.low <= sellOrd.entryPrice);

    if (buyHit || sellHit) {
      // If both sides pierce in same bar (rare whipsaw), pick closer/first direction conservatively
      const chosen = buyHit && sellHit
        ? (Math.abs(latestBar.open - buyOrd!.entryPrice) <= Math.abs(latestBar.open - sellOrd!.entryPrice) ? buyOrd! : sellOrd!)
        : (buyHit ? buyOrd! : sellOrd!);
      const fillPrice = applySlippage(chosen.side, true, chosen.entryPrice, acctCfg.slippagePoints, acctCfg.pointSize);
      const pos: PolaNPosition = {
        id: `pn_pos_${st.seq}`,
        groupId: chosen.groupId,
        side: chosen.side,
        orderType: chosen.orderType,
        openPrice: fillPrice,
        slPrice: chosen.slPrice,
        tpPrice: chosen.tpPrice,
        lot: chosen.lot,
        riskPrice: Math.max(1e-8, Math.abs(fillPrice - chosen.slPrice)),
        riskAmountAccount: chosen.riskAmountAccount,
        openTimeMs: barMs,
        openTime: new Date(barMs).toISOString(),
        marginAccount: calcPositionMargin(fillPrice, chosen.lot, acctCfg),
        boxHb: chosen.boxHb,
        boxLc: chosen.boxLc,
        boxStartTimeMs: chosen.boxStartTimeMs,
      };
      const others = st.pendingOrders.filter((o) => o.id !== chosen.id);
      st = {
        ...st,
        positions: [pos],
        pendingOrders: [],
        seq: st.seq + 1,
        statusNote: `Fill ${chosen.orderType.replace('_', ' ')} @ ${fillPrice.toFixed(2)}`,
      };
      for (const o of others) {
        st = recordExpiredOrder(st, o, 'OCO_CANCEL', barMs, `OCO: ${chosen.orderType} terisi duluan`);
      }
      events.push({ type: 'FILL', side: pos.side, message: `Pola N ${chosen.orderType.replace('_', ' ')} FILLED @ ${fillPrice.toFixed(2)}` });
    } else {
      // Check Expired Rule #1 (Max 12-15 bars) & #2 (Narrower Swing Inside Box)
      const head = st.pendingOrders[0];
      const nextWaited = head.barsWaited + 1;
      const narrower = config.enableNarrowerInvalidation
        ? checkNarrowerSwingInsideBox(candles, head.boxHb, head.boxLc, head.placedTimeMs, config.pivotRadius, assumeLastBarForming)
        : { invalidated: false, reason: null, price: null };
      const singleBroken =
        st.pendingOrders.length === 1 &&
        ((head.orderType === 'BUY_STOP' && latestBar.low <= head.boxLc) ||
          (head.orderType === 'SELL_STOP' && latestBar.high >= head.boxHb));

      if (narrower.invalidated) {
        const note = `EXPIRED: ${narrower.reason === 'NEW_LOWER_HIGH' ? 'LH baru lebih sempit' : 'HL baru lebih sempit'} @ ${narrower.price?.toFixed(2)}`;
        const toCancel = [...st.pendingOrders];
        st = { ...st, pendingOrders: [], cooldownLeft: config.cooldownBars };
        for (const o of toCancel) st = recordExpiredOrder(st, o, 'EXPIRED_NARROWER', barMs, note);
        events.push({ type: 'EXPIRED', message: note });
      } else if (singleBroken) {
        const note = 'EXPIRED: Harga menembus batas fraktal lawan sebelum trigger';
        const toCancel = [...st.pendingOrders];
        st = { ...st, pendingOrders: [], cooldownLeft: config.cooldownBars };
        for (const o of toCancel) st = recordExpiredOrder(st, o, 'EXPIRED_BROKEN_BOX', barMs, note);
        events.push({ type: 'EXPIRED', message: note });
      } else if (nextWaited >= head.maxBars) {
        const note = `EXPIRED: Lewat ${head.maxBars} candle belum tersentuh`;
        const toCancel = [...st.pendingOrders];
        st = { ...st, pendingOrders: [], cooldownLeft: config.cooldownBars };
        for (const o of toCancel) st = recordExpiredOrder(st, o, 'EXPIRED_TIME', barMs, note);
        events.push({ type: 'EXPIRED', message: note });
      } else {
        st = {
          ...st,
          pendingOrders: st.pendingOrders.map((o) => ({ ...o, barsWaited: nextWaited })),
          statusNote: `Pending aktif (${nextWaited}/${head.maxBars} bar) — menunggu breakout`,
        };
      }
    }
  } else if (st.cooldownLeft > 0) {
    st = { ...st, cooldownLeft: st.cooldownLeft - 1 };
  }

  st = { ...st, lastProcessedBarMs: barMs };
  const box = detectPolaNBox(candles, config, latestBar.close, assumeLastBarForming, barMs);

  // 3. Auto-arm new box if bot is RUNNING and flat
  if (st.isRunning && st.positions.length === 0 && st.pendingOrders.length === 0 && st.cooldownLeft <= 0 && box && config.autoRearm) {
    const boxKey = `${box.hbTimeMs}_${box.lcTimeMs}_${box.hb}_${box.lc}`;
    const blockedRollover = config.skipRolloverWib && box.isRolloverWib;
    const blockedSpan = config.useSpanFilter && !box.inSpanRange;
    if (blockedRollover) {
      st = { ...st, statusNote: 'Pause filter: Jam Rollover bursa (04:00–06:00 WIB)' };
    } else if (box.alreadyBroken) {
      st = { ...st, statusNote: `Menunggu kotak baru — harga sudah tembus ${box.posRatio > 1 ? 'atap h_b' : 'lantai l_c'}` };
    } else if (blockedSpan) {
      st = { ...st, statusNote: `Skip: Span ${box.span.toFixed(2)} di luar [${config.minSpanPrice}..${config.maxSpanPrice}]` };
    } else if (boxKey !== st.lastArmedBoxKey) {
      st = armPolaNOrders(st, box, balanceAccount, config, acctCfg, barMs);
      events.push({ type: 'ARMED', message: st.statusNote });
    }
  }

  return { state: st, events, box };
}

export function closePolaNPositionManual(
  state: PolaNState,
  posId: string,
  bid: number,
  ask: number,
  timeMs: number,
  acctCfg: MartingaleConfig,
): PolaNState {
  const pos = state.positions.find((p) => p.id === posId);
  if (!pos) return state;
  const closePx = pos.side === 'BUY' ? bid : ask;
  if (!(closePx > 0)) return state;
  return recordClosedPosition(state, pos, closePx, 'MANUAL', timeMs, acctCfg).nextState;
}

export function cancelPolaNPending(state: PolaNState, orderId: string, timeMs: number): PolaNState {
  const ord = state.pendingOrders.find((o) => o.id === orderId);
  if (!ord) return state;
  const next = { ...state, pendingOrders: state.pendingOrders.filter((o) => o.id !== orderId) };
  return recordExpiredOrder(next, ord, 'MANUAL', timeMs, `Pending ${ord.orderType} dibatalkan manual`);
}

export function computePolaNMetrics(
  state: PolaNState,
  config: PolaNConfig,
  acctCfg: MartingaleConfig,
  bid: number,
  ask: number,
): PolaNMetrics {
  const trades = state.logs.filter((l) => l.kind === 'TRADE');
  const expiredCount = state.logs.filter((l) => l.kind === 'EXPIRED' && l.reason.startsWith('EXPIRED')).length;
  const wins = trades.filter((t) => t.pnlAccount > 0).length;
  const losses = trades.filter((t) => t.pnlAccount < 0).length;
  const grossWin = trades.filter((t) => t.pnlAccount > 0).reduce((s, t) => s + t.pnlAccount, 0);
  const grossLoss = Math.abs(trades.filter((t) => t.pnlAccount < 0).reduce((s, t) => s + t.pnlAccount, 0));
  const netPnlAccount = trades.reduce((s, t) => s + t.pnlAccount, 0);
  const netPnlIdr = accountToIdr(netPnlAccount, acctCfg);
  const winRatePct = trades.length > 0 ? (wins / trades.length) * 100 : 0;
  const breakEvenWinRatePct = (1 / (1 + Math.max(0.1, config.rrRatio))) * 100;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99 : 0;
  const expectancyR = trades.length > 0 ? state.cumR / trades.length : 0;

  let floatingPnlAccount = 0;
  let floatingPnlIdr = 0;
  for (const pos of state.positions) {
    const refPx = pos.side === 'BUY' ? bid : ask;
    if (refPx > 0) {
      const p = calcPositionPnl(pos.side, pos.openPrice, refPx, pos.lot, acctCfg);
      floatingPnlAccount += p.pnlAccount;
      floatingPnlIdr += p.pnlIdr;
    }
  }

  return {
    tradesCount: trades.length,
    wins,
    losses,
    winRatePct,
    breakEvenWinRatePct,
    alphaPct: trades.length > 0 ? winRatePct - breakEvenWinRatePct : 0,
    profitFactor,
    netPnlAccount,
    netPnlIdr,
    netR: state.cumR,
    expectancyR,
    maxDrawdownR: state.maxDrawdownR,
    expiredCount,
    floatingPnlAccount,
    floatingPnlIdr,
  };
}

export interface PolaNOverlayLine {
  id: string;
  price: number;
  title: string;
  color: string;
  lineWidth?: 1 | 2 | 3 | 4;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  axisLabelVisible?: boolean;
}

export function buildPolaNOverlayLines(
  state: PolaNState,
  _box: PolaNBox | null,
  config: PolaNConfig,
): PolaNOverlayLine[] {
  // Keep right price axis ultra-clean — the native Canvas indicator draws the box, 35%/65% zones,
  // pivot triangles, and rays! Only emit minimal axis price pills for armed pending / active orders.
  if (!config.showLinesOnChart) return [];
  const lines: PolaNOverlayLine[] = [];

  if (state.pendingOrders.length > 0) {
    for (const o of state.pendingOrders) {
      const isBuy = o.orderType === 'BUY_STOP';
      lines.push({
        id: `PN_ORD_${o.id}`,
        price: o.entryPrice,
        title: `${isBuy ? 'N:B-STP' : 'N:S-STP'} ${o.barsWaited}/${o.maxBars}b`,
        color: isBuy ? '#0284C7' : '#D97706',
        lineWidth: 1,
        lineStyle: 'dotted',
        axisLabelVisible: true,
      });
    }
    return lines;
  }

  if (state.positions.length > 0) {
    for (const p of state.positions) {
      lines.push({
        id: `PN_POS_${p.id}`,
        price: p.openPrice,
        title: `N:${p.side} ${p.lot}L`,
        color: p.side === 'BUY' ? '#1040C0' : '#BE123C',
        lineWidth: 1,
        lineStyle: 'solid',
        axisLabelVisible: true,
      });
      lines.push({ id: `PN_POS_SL_${p.id}`, price: p.slPrice, title: 'N:SL', color: '#DC2626', lineWidth: 1, lineStyle: 'dotted', axisLabelVisible: true });
      lines.push({ id: `PN_POS_TP_${p.id}`, price: p.tpPrice, title: 'N:TP', color: '#059669', lineWidth: 1, lineStyle: 'dotted', axisLabelVisible: true });
    }
    return lines;
  }

  return lines;
}

export function buildPolaNChartDrawings(box: PolaNBox, futureMs: number): Array<Record<string, any>> {
  const startMs = Math.min(box.hbTimeMs, box.lcTimeMs);
  const stamp = Date.now();
  const list: Array<Record<string, any>> = [
    {
      id: `polan_box_${stamp}`,
      type: 'rect',
      startTime: startMs,
      endTime: futureMs,
      startPrice: box.hb,
      endPrice: box.lc,
      color: '#F59E0B',
      label: `POLA N (${Math.round(box.posRatioClamped * 100)}%)`,
    },
    {
      id: `polan_hb_${stamp}`,
      type: 'trendline',
      startTime: box.hbTimeMs,
      endTime: futureMs,
      startPrice: box.hb,
      endPrice: box.hb,
      color: '#059669',
      label: 'h_b',
    },
    {
      id: `polan_lc_${stamp}`,
      type: 'trendline',
      startTime: box.lcTimeMs,
      endTime: futureMs,
      startPrice: box.lc,
      endPrice: box.lc,
      color: '#DC2626',
      label: 'l_c',
    },
  ];
  if (box.mode === 'SINGLE_BUY_STOP' || box.mode === 'STRADDLE_OCO') {
    list.push({
      id: `polan_long_${stamp}`,
      type: 'long_position',
      startTime: box.lastCandleTimeMs,
      endTime: futureMs,
      startPrice: box.buyEntry,
      endPrice: box.buyTp,
      slPrice: box.buySl,
      tpPrice: box.buyTp,
      color: '#059669',
      label: 'B-STOP',
      lockRR: true,
    });
  }
  if (box.mode === 'SINGLE_SELL_STOP' || box.mode === 'STRADDLE_OCO') {
    list.push({
      id: `polan_short_${stamp}`,
      type: 'short_position',
      startTime: box.lastCandleTimeMs,
      endTime: futureMs,
      startPrice: box.sellEntry,
      endPrice: box.sellTp,
      slPrice: box.sellSl,
      tpPrice: box.sellTp,
      color: '#DC2626',
      label: 'S-STOP',
      lockRR: true,
    });
  }
  return list;
}

export function getPolaNUnitLabel(acctCfg: MartingaleConfig): string {
  return getAccountSpec(acctCfg).unit;
}
