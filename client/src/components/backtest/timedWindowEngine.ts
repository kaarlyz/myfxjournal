import {
  MartingaleConfig,
  MartingaleSide,
  calcPositionMargin,
  calcPositionPnl,
  getAccountSpec,
} from './martingaleEngine';

export type TimedLotMode = 'FIXED' | 'PERCENT';
export type TimedDirectionMode = 'FIXED_BUY' | 'FIXED_SELL' | 'EMA_TREND';
export type TimedEmaMode = 'PRICE_VS_EMA' | 'EMA_CROSS';

export interface TimedEmaSnapshot {
  emaFast: number | null;
  emaSlow: number | null;
  refClose: number | null;
  resolvedSide: MartingaleSide | null;
  biasLabel: string;
}

export interface TimedWindowConfig {
  side: MartingaleSide;
  /** Fixed BUY, Fixed SELL, or dynamic EMA trend direction resolved at entry window */
  directionMode?: TimedDirectionMode;
  emaMode?: TimedEmaMode;
  emaFastPeriod?: number;
  emaPeriod?: number;
  entryHour: number;
  entryMinute: number;
  exitHour: number;
  exitMinute: number;
  /** Offset in hours from UTC (default 7 = WIB / Asia/Jakarta) */
  timezoneOffsetHours: number;
  lotMode: TimedLotMode;
  fixedLot: number;
  /** Equity/Balance percentage (used as Risk % when slPoints > 0, or Margin % when slPoints === 0) */
  percentValue: number;
  /** Optional SL distance in points (0 = OFF, pure time exit) */
  slPoints: number;
  /** Optional TP distance in points (0 = OFF, pure time exit) */
  tpPoints: number;
  skipWeekends: boolean;
  showLinesOnChart: boolean;
}

export const DEFAULT_TIMED_WINDOW_CONFIG: TimedWindowConfig = {
  side: 'BUY',
  directionMode: 'FIXED_BUY',
  emaMode: 'PRICE_VS_EMA',
  emaFastPeriod: 20,
  emaPeriod: 50,
  entryHour: 4,
  entryMinute: 0,
  exitHour: 16,
  exitMinute: 0,
  timezoneOffsetHours: 7,
  lotMode: 'FIXED',
  fixedLot: 0.01,
  percentValue: 1,
  slPoints: 0,
  tpPoints: 0,
  skipWeekends: true,
  showLinesOnChart: true,
};

export interface TimedWindowPosition {
  id: string;
  side: MartingaleSide;
  lot: number;
  entryPrice: number;
  slPrice: number | null;
  tpPrice: number | null;
  openTime: string;
  openTimeMs: number;
  windowKey: string;
  marginAccount: number;
  signalNote?: string;
}

export type TimedWindowCloseReason = 'TIME_EXIT' | 'SL' | 'TP' | 'MANUAL';

export interface TimedWindowTradeRecord {
  id: string;
  side: MartingaleSide;
  lot: number;
  entryPrice: number;
  exitPrice: number;
  openTime: string;
  closeTime: string;
  pnlAccount: number;
  pnlIdr: number;
  pnlUsd: number;
  reason: TimedWindowCloseReason;
  windowKey: string;
  signalNote?: string;
}

export interface TimedWindowEvent {
  type: 'ENTRY' | 'TIME_EXIT' | 'SL' | 'TP' | 'MANUAL';
  message: string;
  trade?: TimedWindowTradeRecord;
}

export interface TimedWindowState {
  isRunning: boolean;
  position: TimedWindowPosition | null;
  history: TimedWindowTradeRecord[];
  realizedPnlAccount: number;
  lastEntryWindowKey: string | null;
  statusNote: string;
  seq: number;
}

export interface TimedWindowMetrics {
  floatingPnlAccount: number;
  netPnlAccount: number;
  wins: number;
  losses: number;
  winRatePct: number;
  previewLot: number;
  previewSizingLabel: string;
  inWindow: boolean;
  localClockLabel: string;
  emaFast: number | null;
  emaSlow: number | null;
  resolvedSide: MartingaleSide | null;
  biasLabel: string;
}

export function getEffectiveDirectionMode(cfg: TimedWindowConfig): TimedDirectionMode {
  if (cfg.directionMode === 'EMA_TREND' || cfg.directionMode === 'FIXED_BUY' || cfg.directionMode === 'FIXED_SELL') {
    return cfg.directionMode;
  }
  return cfg.side === 'SELL' ? 'FIXED_SELL' : 'FIXED_BUY';
}

/**
 * Computes classic Exponential Moving Average (EMA) on a bounded tail of closes.
 * Seeded with SMA of the first `period` values. Returns null when insufficient bars.
 */
export function computeEmaFromCloses(closes: number[], period: number): number | null {
  const p = Math.max(2, Math.min(500, Math.round(period || 50)));
  if (!closes || closes.length < p) return null;
  let sma = 0;
  for (let i = 0; i < p; i++) sma += closes[i];
  let ema = sma / p;
  const k = 2 / (p + 1);
  for (let i = p; i < closes.length; i++) {
    ema = closes[i] * k + ema * (1 - k);
  }
  return Number.isFinite(ema) ? ema : null;
}

/**
 * Fast bounded O(1) EMA snapshot using strictly confirmed closed candles (excludes forming tail bar).
 * Keeps 250k+ bar USTEC/XAU charts instant during playback & live ticks.
 */
export function computeTimedEmaSnapshot(
  candles: Array<{ close: number }> | null | undefined,
  cfg: TimedWindowConfig,
  livePrice?: number,
): TimedEmaSnapshot {
  const mode = getEffectiveDirectionMode(cfg);
  if (mode === 'FIXED_BUY') {
    return { emaFast: null, emaSlow: null, refClose: livePrice ?? null, resolvedSide: 'BUY', biasLabel: 'Fixed BUY' };
  }
  if (mode === 'FIXED_SELL') {
    return { emaFast: null, emaSlow: null, refClose: livePrice ?? null, resolvedSide: 'SELL', biasLabel: 'Fixed SELL' };
  }

  const slowP = Math.max(2, Math.min(500, Math.round(cfg.emaPeriod || 50)));
  const fastP = Math.max(2, Math.min(slowP - 1, Math.round(cfg.emaFastPeriod || 20)));
  const emaMode: TimedEmaMode = cfg.emaMode === 'EMA_CROSS' ? 'EMA_CROSS' : 'PRICE_VS_EMA';
  const total = candles ? candles.length : 0;
  // Exclude forming candle when enough bars exist so bias has zero intrabar lookahead/whipsaw
  const endIdx = total > slowP ? total - 1 : total;
  const maxTail = Math.max(slowP * 4, 250);
  const startIdx = Math.max(0, endIdx - maxTail);

  const closes: number[] = [];
  if (candles) {
    for (let i = startIdx; i < endIdx; i++) {
      const c = candles[i]?.close;
      if (typeof c === 'number' && Number.isFinite(c) && c > 0) closes.push(c);
    }
  }

  const emaSlow = computeEmaFromCloses(closes, slowP);
  const refClose =
    typeof livePrice === 'number' && Number.isFinite(livePrice) && livePrice > 0
      ? livePrice
      : closes.length > 0
        ? closes[closes.length - 1]
        : null;

  if (emaSlow === null) {
    return {
      emaFast: null,
      emaSlow: null,
      refClose,
      resolvedSide: null,
      biasLabel: `Butuh ≥${slowP} bar`,
    };
  }

  if (emaMode === 'EMA_CROSS') {
    const emaFast = computeEmaFromCloses(closes, fastP);
    if (emaFast === null) {
      return { emaFast: null, emaSlow, refClose, resolvedSide: null, biasLabel: `Butuh ≥${fastP} bar` };
    }
    const side: MartingaleSide = emaFast >= emaSlow ? 'BUY' : 'SELL';
    return {
      emaFast,
      emaSlow,
      refClose,
      resolvedSide: side,
      biasLabel: side === 'BUY' ? `EMA${fastP}>EMA${slowP} → BUY` : `EMA${fastP}<EMA${slowP} → SELL`,
    };
  }

  const px = refClose ?? emaSlow;
  const side: MartingaleSide = px >= emaSlow ? 'BUY' : 'SELL';
  return {
    emaFast: null,
    emaSlow,
    refClose: px,
    resolvedSide: side,
    biasLabel: side === 'BUY' ? `Harga≥EMA${slowP} → BUY` : `Harga<EMA${slowP} → SELL`,
  };
}

export function createInitialTimedWindowState(): TimedWindowState {
  return {
    isRunning: false,
    position: null,
    history: [],
    realizedPnlAccount: 0,
    lastEntryWindowKey: null,
    statusNote: 'Siap • Entry 04:00 → Close 16:00',
    seq: 1,
  };
}

export function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function formatTimeHm(hour: number, minute: number): string {
  return `${pad2(hour % 24)}:${pad2(minute % 60)}`;
}

export function formatTzLabel(offsetHours: number): string {
  if (offsetHours === 7) return 'WIB (UTC+7)';
  if (offsetHours === 8) return 'WITA (UTC+8)';
  if (offsetHours === 9) return 'WIT (UTC+9)';
  if (offsetHours === 0) return 'UTC';
  return `UTC${offsetHours >= 0 ? '+' : ''}${offsetHours}`;
}

export interface ShiftedWallClock {
  dateKey: string;
  prevDateKey: string;
  dayOfWeek: number; // 0=Sun..6=Sat
  hour: number;
  minute: number;
  minutesOfDay: number;
  clockLabel: string;
}

export function getShiftedClock(timeMs: number, offsetHours: number): ShiftedWallClock {
  const shiftedMs = timeMs + offsetHours * 3_600_000;
  const d = new Date(shiftedMs);
  const prev = new Date(shiftedMs - 86_400_000);
  const fmtDate = (dt: Date) =>
    `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  return {
    dateKey: fmtDate(d),
    prevDateKey: fmtDate(prev),
    dayOfWeek: d.getUTCDay(),
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    clockLabel: `${pad2(hour)}:${pad2(minute)}`,
  };
}

export interface WindowEval {
  inWindow: boolean;
  windowKey: string;
  clock: ShiftedWallClock;
  isWeekend: boolean;
}

export function evaluateTimedWindow(timeMs: number, cfg: TimedWindowConfig): WindowEval {
  const clock = getShiftedClock(timeMs, cfg.timezoneOffsetHours);
  const entryMin = Math.max(0, Math.min(23, Math.floor(cfg.entryHour))) * 60 + Math.max(0, Math.min(59, Math.floor(cfg.entryMinute)));
  const exitMin = Math.max(0, Math.min(23, Math.floor(cfg.exitHour))) * 60 + Math.max(0, Math.min(59, Math.floor(cfg.exitMinute)));
  const m = clock.minutesOfDay;
  const isWeekend = clock.dayOfWeek === 0 || clock.dayOfWeek === 6;

  let inWindow = false;
  let windowKey = clock.dateKey;

  if (entryMin === exitMin) {
    inWindow = false;
  } else if (entryMin < exitMin) {
    // Same-day window, e.g. 04:00 -> 16:00
    inWindow = m >= entryMin && m < exitMin;
    windowKey = clock.dateKey;
  } else {
    // Overnight window, e.g. 22:00 -> 06:00
    if (m >= entryMin) {
      inWindow = true;
      windowKey = clock.dateKey;
    } else if (m < exitMin) {
      inWindow = true;
      windowKey = clock.prevDateKey;
    }
  }

  return { inWindow, windowKey, clock, isWeekend };
}

function clampLotToBroker(rawLot: number, acctCfg: MartingaleConfig): number {
  const minLot = acctCfg.brokerSpec?.minLot && acctCfg.brokerSpec.minLot > 0 ? acctCfg.brokerSpec.minLot : 0.01;
  const step = acctCfg.brokerSpec?.lotStep && acctCfg.brokerSpec.lotStep > 0 ? acctCfg.brokerSpec.lotStep : 0.01;
  const maxLot = Math.min(
    acctCfg.maxLot > 0 ? acctCfg.maxLot : 200,
    acctCfg.brokerSpec?.maxBrokerLot && acctCfg.brokerSpec.maxBrokerLot > 0 ? acctCfg.brokerSpec.maxBrokerLot : 200,
  );
  if (!Number.isFinite(rawLot) || rawLot <= 0) return minLot;
  const stepped = Math.floor(rawLot / step + 1e-9) * step;
  const clamped = Math.max(minLot, Math.min(maxLot, stepped));
  return Math.round(clamped * 1000) / 1000;
}

export function calcTimedWindowLot(
  balanceAccount: number,
  price: number,
  cfg: TimedWindowConfig,
  acctCfg: MartingaleConfig,
  sideOverride?: MartingaleSide,
): { lot: number; label: string } {
  if (cfg.lotMode === 'FIXED') {
    return {
      lot: clampLotToBroker(cfg.fixedLot, acctCfg),
      label: 'Fixed Lot',
    };
  }
  const pct = Math.max(0.01, Math.min(100, Number(cfg.percentValue) || 0.01));
  const safeBal = Math.max(0, Number(balanceAccount) || 0);
  if (safeBal <= 0 || !(price > 0)) {
    return {
      lot: clampLotToBroker(cfg.fixedLot, acctCfg),
      label: cfg.slPoints > 0 ? `${pct}% Risk` : `${pct}% Margin`,
    };
  }

  const budgetAccount = (safeBal * pct) / 100;
  const pt = acctCfg.pointSize > 0 ? acctCfg.pointSize : 0.01;
  const side = sideOverride ?? (getEffectiveDirectionMode(cfg) === 'FIXED_SELL' ? 'SELL' : 'BUY');

  if (cfg.slPoints > 0) {
    const slDist = cfg.slPoints * pt;
    const stopPrice = side === 'BUY' ? price - slDist : price + slDist;
    const lossPerLot = Math.abs(calcPositionPnl(side, price, stopPrice, 1.0, acctCfg).pnlAccount);
    if (lossPerLot > 0) {
      return {
        lot: clampLotToBroker(budgetAccount / lossPerLot, acctCfg),
        label: `${pct}% Risk (SL)`,
      };
    }
  }

  const marginPerLot = calcPositionMargin(price, 1.0, acctCfg);
  if (marginPerLot > 0) {
    return {
      lot: clampLotToBroker(budgetAccount / marginPerLot, acctCfg),
      label: `${pct}% Margin`,
    };
  }
  return {
    lot: clampLotToBroker(cfg.fixedLot, acctCfg),
    label: `${pct}%`,
  };
}

function makeCloseRecord(
  pos: TimedWindowPosition,
  exitPrice: number,
  timeMs: number,
  reason: TimedWindowCloseReason,
  acctCfg: MartingaleConfig,
  seq: number,
): TimedWindowTradeRecord {
  const pnl = calcPositionPnl(pos.side, pos.entryPrice, exitPrice, pos.lot, acctCfg);
  return {
    id: `tw_${seq}_${timeMs}`,
    side: pos.side,
    lot: pos.lot,
    entryPrice: pos.entryPrice,
    exitPrice,
    openTime: pos.openTime,
    closeTime: new Date(timeMs).toISOString(),
    pnlAccount: pnl.pnlAccount,
    pnlIdr: pnl.pnlIdr,
    pnlUsd: pnl.pnlUsd,
    reason,
    windowKey: pos.windowKey,
    ...(pos.signalNote ? { signalNote: pos.signalNote } : {}),
  };
}

function createPosition(
  side: MartingaleSide,
  lot: number,
  entryPrice: number,
  timeMs: number,
  windowKey: string,
  cfg: TimedWindowConfig,
  acctCfg: MartingaleConfig,
  seq: number,
  signalNote?: string,
): TimedWindowPosition {
  const pt = acctCfg.pointSize > 0 ? acctCfg.pointSize : 0.01;
  const slPrice =
    cfg.slPoints > 0
      ? side === 'BUY'
        ? entryPrice - cfg.slPoints * pt
        : entryPrice + cfg.slPoints * pt
      : null;
  const tpPrice =
    cfg.tpPoints > 0
      ? side === 'BUY'
        ? entryPrice + cfg.tpPoints * pt
        : entryPrice - cfg.tpPoints * pt
      : null;
  return {
    id: `twpos_${seq}_${timeMs}`,
    side,
    lot,
    entryPrice,
    slPrice,
    tpPrice,
    openTime: new Date(timeMs).toISOString(),
    openTimeMs: timeMs,
    windowKey,
    marginAccount: calcPositionMargin(entryPrice, lot, acctCfg),
    ...(signalNote ? { signalNote } : {}),
  };
}

export function openTimedWindowManual(
  prev: TimedWindowState,
  bid: number,
  ask: number,
  timeMs: number,
  balanceAccount: number,
  cfg: TimedWindowConfig,
  acctCfg: MartingaleConfig,
  emaSnap?: TimedEmaSnapshot | null,
): { state: TimedWindowState; event: TimedWindowEvent | null } {
  if (prev.position || !(bid > 0) || !(ask > 0)) return { state: prev, event: null };
  const dirMode = getEffectiveDirectionMode(cfg);
  const chosenSide: MartingaleSide =
    dirMode === 'EMA_TREND'
      ? (emaSnap?.resolvedSide ?? cfg.side)
      : dirMode === 'FIXED_SELL'
        ? 'SELL'
        : 'BUY';
  const sigNote = dirMode === 'EMA_TREND' && emaSnap?.biasLabel ? emaSnap.biasLabel : undefined;
  const ev = evaluateTimedWindow(timeMs, cfg);
  const entryPrice = chosenSide === 'BUY' ? ask : bid;
  const { lot } = calcTimedWindowLot(balanceAccount, entryPrice, cfg, acctCfg, chosenSide);
  const pos = createPosition(chosenSide, lot, entryPrice, timeMs, ev.windowKey, cfg, acctCfg, prev.seq, sigNote);
  const note = `Manual ${chosenSide} ${lot.toFixed(2)}L @ ${entryPrice.toFixed(2)} (${sigNote || ev.clock.clockLabel})`;
  return {
    state: {
      ...prev,
      position: pos,
      lastEntryWindowKey: ev.windowKey,
      seq: prev.seq + 1,
      statusNote: note,
    },
    event: { type: 'ENTRY', message: note },
  };
}

export function closeTimedWindowPositionManual(
  prev: TimedWindowState,
  bid: number,
  ask: number,
  timeMs: number,
  acctCfg: MartingaleConfig,
): { state: TimedWindowState; event: TimedWindowEvent | null } {
  if (!prev.position || !(bid > 0) || !(ask > 0)) return { state: prev, event: null };
  const pos = prev.position;
  const exitPrice = pos.side === 'BUY' ? bid : ask;
  const rec = makeCloseRecord(pos, exitPrice, timeMs, 'MANUAL', acctCfg, prev.seq);
  const note = `Close Manual ${pos.side} ${pos.lot.toFixed(2)}L @ ${exitPrice.toFixed(2)}`;
  return {
    state: {
      ...prev,
      position: null,
      history: [rec, ...prev.history].slice(0, 300),
      realizedPnlAccount: prev.realizedPnlAccount + rec.pnlAccount,
      seq: prev.seq + 1,
      statusNote: note,
    },
    event: { type: 'MANUAL', message: note, trade: rec },
  };
}

export function stepTimedWindowTick(
  prev: TimedWindowState,
  bid: number,
  ask: number,
  timeMs: number,
  balanceAccount: number,
  cfg: TimedWindowConfig,
  acctCfg: MartingaleConfig,
  getEmaSnap?: () => TimedEmaSnapshot,
): { state: TimedWindowState; events: TimedWindowEvent[] } {
  if (!prev.isRunning && !prev.position) return { state: prev, events: [] };
  if (!(bid > 0) || !(ask > 0) || !Number.isFinite(timeMs)) return { state: prev, events: [] };

  const events: TimedWindowEvent[] = [];
  let next = prev;
  const evalW = evaluateTimedWindow(timeMs, cfg);

  // 1. Evaluate open position (SL first, then TP, then Time Exit)
  if (next.position) {
    const pos = next.position;
    const markClose = pos.side === 'BUY' ? bid : ask;
    const hitSl =
      pos.slPrice !== null &&
      pos.slPrice > 0 &&
      (pos.side === 'BUY' ? bid <= pos.slPrice : ask >= pos.slPrice);
    const hitTp =
      pos.tpPrice !== null &&
      pos.tpPrice > 0 &&
      (pos.side === 'BUY' ? bid >= pos.tpPrice : ask <= pos.tpPrice);

    if (hitSl || hitTp) {
      const reason: TimedWindowCloseReason = hitSl ? 'SL' : 'TP';
      const exitPrice = hitSl ? pos.slPrice! : pos.tpPrice!;
      const rec = makeCloseRecord(pos, exitPrice, timeMs, reason, acctCfg, next.seq);
      const note = `${pos.side} hit ${reason} @ ${exitPrice.toFixed(2)} (${evalW.clock.clockLabel})`;
      next = {
        ...next,
        position: null,
        history: [rec, ...next.history].slice(0, 300),
        realizedPnlAccount: next.realizedPnlAccount + rec.pnlAccount,
        seq: next.seq + 1,
        statusNote: note,
      };
      events.push({ type: reason, message: note, trade: rec });
    } else if (!evalW.inWindow && timeMs > pos.openTimeMs) {
      const rec = makeCloseRecord(pos, markClose, timeMs, 'TIME_EXIT', acctCfg, next.seq);
      const exitStr = formatTimeHm(cfg.exitHour, cfg.exitMinute);
      const note = `Time Exit ${exitStr} ${pos.side} ${pos.lot.toFixed(2)}L @ ${markClose.toFixed(2)}`;
      next = {
        ...next,
        position: null,
        history: [rec, ...next.history].slice(0, 300),
        realizedPnlAccount: next.realizedPnlAccount + rec.pnlAccount,
        seq: next.seq + 1,
        statusNote: note,
      };
      events.push({ type: 'TIME_EXIT', message: note, trade: rec });
    }
  }

  // 2. Evaluate entry when running, flat, inside window, not weekend-skipped, once per windowKey
  if (
    next.isRunning &&
    !next.position &&
    evalW.inWindow &&
    (!cfg.skipWeekends || !evalW.isWeekend) &&
    next.lastEntryWindowKey !== evalW.windowKey
  ) {
    const dirMode = getEffectiveDirectionMode(cfg);
    let chosenSide: MartingaleSide | null = dirMode === 'FIXED_SELL' ? 'SELL' : 'BUY';
    let sigNote: string | undefined;
    if (dirMode === 'EMA_TREND') {
      const snap = getEmaSnap ? getEmaSnap() : null;
      if (!snap || !snap.resolvedSide) {
        const waitNote = snap?.biasLabel || 'Menunggu data EMA cukup...';
        if (next.statusNote !== waitNote) {
          next = { ...next, statusNote: waitNote };
        }
        return { state: next, events };
      }
      chosenSide = snap.resolvedSide;
      sigNote = snap.biasLabel;
    }
    const entryPrice = chosenSide === 'BUY' ? ask : bid;
    const { lot } = calcTimedWindowLot(balanceAccount, entryPrice, cfg, acctCfg, chosenSide);
    const pos = createPosition(chosenSide, lot, entryPrice, timeMs, evalW.windowKey, cfg, acctCfg, next.seq, sigNote);
    const entryStr = formatTimeHm(cfg.entryHour, cfg.entryMinute);
    const note = `Entry ${entryStr} ${chosenSide} ${lot.toFixed(2)}L @ ${entryPrice.toFixed(2)}${sigNote ? ` · ${sigNote}` : ''}`;
    next = {
      ...next,
      position: pos,
      lastEntryWindowKey: evalW.windowKey,
      seq: next.seq + 1,
      statusNote: note,
    };
    events.push({ type: 'ENTRY', message: note });
  }

  return { state: next, events };
}

export function stepTimedWindowBar(
  prev: TimedWindowState,
  bar: { time: number | string | Date; open: number; high: number; low: number; close: number },
  spreadPrice: number,
  balanceAccount: number,
  cfg: TimedWindowConfig,
  acctCfg: MartingaleConfig,
  getEmaSnap?: () => TimedEmaSnapshot,
): { state: TimedWindowState; events: TimedWindowEvent[] } {
  const timeMs = typeof bar.time === 'number' ? (bar.time > 1e12 ? bar.time : bar.time * 1000) : new Date(bar.time).getTime();
  if (!Number.isFinite(timeMs)) return { state: prev, events: [] };
  const sp = Math.max(0, spreadPrice);
  const seq = bar.close >= bar.open ? [bar.open, bar.low, bar.high, bar.close] : [bar.open, bar.high, bar.low, bar.close];
  let cur = prev;
  const allEvents: TimedWindowEvent[] = [];
  for (let i = 0; i < seq.length; i++) {
    const r = stepTimedWindowTick(cur, seq[i], seq[i] + sp, timeMs + i * 1000, balanceAccount, cfg, acctCfg, getEmaSnap);
    cur = r.state;
    if (r.events.length > 0) allEvents.push(...r.events);
  }
  return { state: cur, events: allEvents };
}

export function computeTimedWindowMetrics(
  state: TimedWindowState,
  cfg: TimedWindowConfig,
  acctCfg: MartingaleConfig,
  balanceAccount: number,
  bid: number,
  ask: number,
  refTimeMs?: number,
  emaSnap?: TimedEmaSnapshot | null,
): TimedWindowMetrics {
  const floatingPnlAccount =
    state.position && bid > 0 && ask > 0
      ? calcPositionPnl(
          state.position.side,
          state.position.entryPrice,
          state.position.side === 'BUY' ? bid : ask,
          state.position.lot,
          acctCfg,
        ).pnlAccount
      : 0;
  let wins = 0;
  let losses = 0;
  for (const h of state.history) {
    if (h.pnlAccount > 0.0001) wins++;
    else if (h.pnlAccount < -0.0001) losses++;
  }
  const total = wins + losses;
  const dirMode = getEffectiveDirectionMode(cfg);
  const resolvedSide: MartingaleSide | null =
    dirMode === 'EMA_TREND'
      ? (emaSnap?.resolvedSide ?? null)
      : dirMode === 'FIXED_SELL'
        ? 'SELL'
        : 'BUY';
  const sideForPreview: MartingaleSide = resolvedSide ?? cfg.side;
  const refPx = sideForPreview === 'BUY' ? (ask > 0 ? ask : bid) : bid;
  const preview = calcTimedWindowLot(balanceAccount, refPx, cfg, acctCfg, sideForPreview);
  const evalW = evaluateTimedWindow(refTimeMs && refTimeMs > 0 ? refTimeMs : Date.now(), cfg);
  const spec = getAccountSpec(acctCfg);
  void spec;

  return {
    floatingPnlAccount,
    netPnlAccount: state.realizedPnlAccount + floatingPnlAccount,
    wins,
    losses,
    winRatePct: total > 0 ? (wins / total) * 100 : 0,
    previewLot: preview.lot,
    previewSizingLabel: preview.label,
    inWindow: evalW.inWindow,
    localClockLabel: evalW.clock.clockLabel,
    emaFast: emaSnap?.emaFast ?? null,
    emaSlow: emaSnap?.emaSlow ?? null,
    resolvedSide,
    biasLabel: emaSnap?.biasLabel ?? (dirMode === 'FIXED_SELL' ? 'Fixed SELL' : 'Fixed BUY'),
  };
}

export function buildTimedWindowOverlayLines(
  state: TimedWindowState,
  cfg: TimedWindowConfig,
  emaSnap?: TimedEmaSnapshot | null,
): Array<{
  id: string;
  price: number;
  color: string;
  lineWidth: 1 | 2;
  lineStyle: 'solid' | 'dashed' | 'dotted';
  axisLabelVisible: boolean;
  title: string;
}> {
  if (!cfg.showLinesOnChart) return [];
  const lines: Array<{
    id: string;
    price: number;
    color: string;
    lineWidth: 1 | 2;
    lineStyle: 'solid' | 'dashed' | 'dotted';
    axisLabelVisible: boolean;
    title: string;
  }> = [];

  if (getEffectiveDirectionMode(cfg) === 'EMA_TREND' && emaSnap) {
    const slowP = Math.max(2, Math.min(500, Math.round(cfg.emaPeriod || 50)));
    const fastP = Math.max(2, Math.min(slowP - 1, Math.round(cfg.emaFastPeriod || 20)));
    if (emaSnap.emaSlow !== null && emaSnap.emaSlow > 0) {
      lines.push({
        id: 'TW_EMA_SLOW',
        price: emaSnap.emaSlow,
        color: '#1040C0',
        lineWidth: 1,
        lineStyle: 'dotted',
        axisLabelVisible: true,
        title: `EMA${slowP}`,
      });
    }
    if (emaSnap.emaFast !== null && emaSnap.emaFast > 0) {
      lines.push({
        id: 'TW_EMA_FAST',
        price: emaSnap.emaFast,
        color: '#7C3AED',
        lineWidth: 1,
        lineStyle: 'dotted',
        axisLabelVisible: true,
        title: `EMA${fastP}`,
      });
    }
  }

  if (!state.position) return lines;
  const p = state.position;
  lines.push({
    id: 'TW_ENTRY',
    price: p.entryPrice,
    color: p.side === 'BUY' ? '#059669' : '#DC2626',
    lineWidth: 2,
    lineStyle: 'dashed',
    axisLabelVisible: true,
    title: `JAM ${formatTimeHm(cfg.entryHour, cfg.entryMinute)}→${formatTimeHm(cfg.exitHour, cfg.exitMinute)} ${p.side} ${p.lot.toFixed(2)}L`,
  });
  if (p.slPrice !== null && p.slPrice > 0) {
    lines.push({
      id: 'TW_SL',
      price: p.slPrice,
      color: '#DC2626',
      lineWidth: 1,
      lineStyle: 'dotted',
      axisLabelVisible: true,
      title: 'TW SL',
    });
  }
  if (p.tpPrice !== null && p.tpPrice > 0) {
    lines.push({
      id: 'TW_TP',
      price: p.tpPrice,
      color: '#059669',
      lineWidth: 1,
      lineStyle: 'dotted',
      axisLabelVisible: true,
      title: 'TW TP',
    });
  }
  return lines;
}
