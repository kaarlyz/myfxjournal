export type MartingaleAccountMode = 'EXNESS_IDC' | 'EXNESS_USC' | 'STANDARD_USD';
export type MartingaleDirection = 'BUY' | 'SELL' | 'BOTH';
export type MartingaleTpMode = 'points' | 'currency';
export type MartingaleSide = 'BUY' | 'SELL';
export type CycleCloseReason = 'TP' | 'SL' | 'MANUAL' | 'STOP_OUT' | 'DD_STOP';

export interface MartingaleCandle {
  time: string | Date | number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface BrokerExactSpec {
  tickSize: number;
  tickValueProfit: number; // account currency per 1.0 lot per tickSize move (profit)
  tickValueLoss: number;   // account currency per 1.0 lot per tickSize move (loss)
  marginPerLot: number;    // exact MT5 OrderCalcMargin per 1.0 lot (account currency)
  swapLong: number;
  swapShort: number;
  minLot: number;
  lotStep: number;
  maxBrokerLot: number;
  stopOutLevelPct: number;
  accountCurrency: string;
  contractSize: number;
}

export interface MartingaleConfig {
  accountMode: MartingaleAccountMode;
  initialBalanceIdr: number;
  initialBalanceUsd: number;
  idcPerIdr: number;
  usdIdrBid: number;
  usdIdrAsk: number;
  spreadPoints: number;
  pointSize: number;
  leverage: number;
  brokerSpec?: BrokerExactSpec | null;
  direction: MartingaleDirection;
  baseLot: number;
  lotMultiplier: number;
  maxLot: number;
  gridStepPoints: number;
  gridStepMultiplier: number;
  maxLayers: number;
  tpMode: MartingaleTpMode;
  tpPoints: number;
  tpTargetAmount: number;
  useBasketSl: boolean;
  slPoints: number;
  maxDrawdownStopPct: number;
  autoRestartAfterTp: boolean;
  useIntrabarRange: boolean;
  showBidAskLines: boolean;
  showGridLines: boolean;
  enablePyramidStop?: boolean;
  pyramidStepPoints?: number;
  pyramidLotMode?: 'base' | 'last' | 'mult';
  pyramidLotMultiplier?: number;
  pyramidMaxLayers?: number;
  useRealisticDelay?: boolean;
  extraMatchingMs?: number;
  slippagePoints?: number;
}

export interface MartingalePosition {
  id: string;
  side: MartingaleSide;
  layer: number; // 1-based
  lot: number;
  openPrice: number;
  openTime: string;
  marginAccount: number;
  entryKind?: 'SEED' | 'GRID' | 'STOP' | 'MANUAL';
}

export interface MartingaleCycleRecord {
  id: string;
  side: MartingaleSide;
  layers: number;
  totalLot: number;
  avgEntry: number;
  exitPrice: number;
  openTime: string;
  closeTime: string;
  pnlAccount: number;
  pnlIdr: number;
  pnlUsd: number;
  maxDrawdownAccount: number;
  reason: CycleCloseReason;
}

export interface MartingaleState {
  isRunning: boolean;
  balance: number;
  initialBalance: number;
  positions: MartingalePosition[];
  history: MartingaleCycleRecord[];
  lastBid: number;
  lastAsk: number;
  lastCandleTime: string | null;
  peakEquity: number;
  maxDrawdownAccount: number;
  maxDrawdownPct: number;
  cyclePeakDrawdownBuy: number;
  cyclePeakDrawdownSell: number;
  seq: number;
  statusNote: string;
}

export interface AccountUnitSpec {
  unit: 'IDC' | 'USC' | 'USD';
  contractSizeBtc: number;
  initialBalance: number;
}

export interface BasketSummary {
  side: MartingaleSide;
  positions: MartingalePosition[];
  layers: number;
  totalLot: number;
  avgEntry: number;
  lastEntry: number;
  floatingPnlAccount: number;
  floatingPnlIdr: number;
  floatingPnlUsd: number;
  marginUsed: number;
  tpPrice: number | null;
  tpEstimatedPnlAccount: number | null;
  tpDistancePoints: number | null;
  slPrice: number | null;
  slEstimatedPnlAccount: number | null;
  slDistancePoints: number | null;
  nextGridPrice: number | null;
  nextGridLot: number | null;
  nextStopPrice: number | null;
  nextStopLot: number | null;
  gridLayers: number;
  stopLayers: number;
}

export interface MartingaleMetrics {
  bid: number;
  ask: number;
  spreadPrice: number;
  spreadPoints: number;
  balance: number;
  equity: number;
  floatingPnlAccount: number;
  floatingPnlIdr: number;
  floatingPnlUsd: number;
  marginUsed: number;
  freeMargin: number;
  marginLevelPct: number | null;
  realizedPnlAccount: number;
  realizedPnlIdr: number;
  realizedPnlUsd: number;
  winCycles: number;
  lossCycles: number;
  buyBasket: BasketSummary | null;
  sellBasket: BasketSummary | null;
  unit: 'IDC' | 'USC' | 'USD';
}

export const DEFAULT_MARTINGALE_CONFIG: MartingaleConfig = {
  accountMode: 'EXNESS_IDC',
  initialBalanceIdr: 100_000,
  initialBalanceUsd: 100,
  idcPerIdr: 100, // Official Exness Standard Cent IDC: 1 IDR = 100 IDC
  usdIdrBid: 18_176, // Matched to Exness MT5 BTCUSDc TP conversion
  usdIdrAsk: 18_604, // Matched to Exness MT5 BTCUSDc SL conversion
  spreadPoints: 640, // Matched to Exness MT5 BTCUSDc quote (46817.81 - 46811.41 = 6.40)
  pointSize: 0.01,
  leverage: 200,
  direction: 'BUY',
  baseLot: 0.01,
  lotMultiplier: 1.5,
  maxLot: 5.0,
  gridStepPoints: 5000, // $50.00
  gridStepMultiplier: 1.0,
  maxLayers: 8,
  tpMode: 'points',
  tpPoints: 5261, // Matched to uploaded MT5 screenshot (+9,562.40 IDC at 0.01 lot)
  tpTargetAmount: 10_000,
  useBasketSl: false,
  slPoints: 5358, // Matched to uploaded MT5 screenshot (-9,967.98 IDC at 0.01 lot)
  maxDrawdownStopPct: 0,
  autoRestartAfterTp: true,
  useIntrabarRange: true,
  showBidAskLines: true,
  showGridLines: true,
  enablePyramidStop: false,
  pyramidStepPoints: 3000, // $30.00 continuation step
  pyramidLotMode: 'base',
  pyramidLotMultiplier: 1.0,
  pyramidMaxLayers: 5,
  useRealisticDelay: false,
  extraMatchingMs: 60,
  slippagePoints: 0,
};

export function applySlippage(
  side: MartingaleSide,
  isEntry: boolean,
  price: number,
  slippagePoints: number | undefined,
  pointSize: number,
): number {
  const pts = Number(slippagePoints ?? 0);
  if (!Number.isFinite(pts) || pts <= 0 || pointSize <= 0) return price;
  const slip = pts * pointSize;
  const adverseUp = (side === 'BUY' && isEntry) || (side === 'SELL' && !isEntry);
  return Math.max(pointSize, adverseUp ? price + slip : price - slip);
}

export function getAccountSpec(config: MartingaleConfig): AccountUnitSpec {
  if (config.accountMode === 'EXNESS_IDC') {
    return {
      unit: 'IDC',
      contractSizeBtc: config.brokerSpec?.contractSize && config.brokerSpec.contractSize > 0 ? config.brokerSpec.contractSize : 0.01,
      initialBalance: Math.max(0, config.initialBalanceIdr) * Math.max(1, config.idcPerIdr),
    };
  }
  if (config.accountMode === 'EXNESS_USC') {
    return {
      unit: 'USC',
      contractSizeBtc: config.brokerSpec?.contractSize && config.brokerSpec.contractSize > 0 ? config.brokerSpec.contractSize : 0.01,
      initialBalance: Math.max(0, config.initialBalanceUsd) * 100,
    };
  }
  return {
    unit: 'USD',
    contractSizeBtc: config.brokerSpec?.contractSize && config.brokerSpec.contractSize > 0 ? config.brokerSpec.contractSize : 1.0,
    initialBalance: Math.max(0, config.initialBalanceUsd),
  };
}

export function usdToAccount(pnlUsd: number, config: MartingaleConfig): number {
  if (config.accountMode === 'EXNESS_IDC') {
    const rate = pnlUsd >= 0 ? config.usdIdrBid : config.usdIdrAsk;
    return pnlUsd * rate * Math.max(1, config.idcPerIdr);
  }
  if (config.accountMode === 'EXNESS_USC') {
    return pnlUsd * 100;
  }
  return pnlUsd;
}

export function accountToIdr(amount: number, config: MartingaleConfig): number {
  if (config.accountMode === 'EXNESS_IDC') {
    return amount / Math.max(1, config.idcPerIdr);
  }
  const midRate = (config.usdIdrBid + config.usdIdrAsk) / 2;
  if (config.accountMode === 'EXNESS_USC') {
    return (amount / 100) * midRate;
  }
  return amount * midRate;
}

export function accountToUsd(amount: number, config: MartingaleConfig): number {
  if (config.accountMode === 'EXNESS_IDC') {
    const rate = amount >= 0 ? config.usdIdrBid : config.usdIdrAsk;
    return amount / Math.max(1, config.idcPerIdr) / Math.max(1, rate);
  }
  if (config.accountMode === 'EXNESS_USC') {
    return amount / 100;
  }
  return amount;
}

export function calcPositionPnl(
  side: MartingaleSide,
  openPrice: number,
  closePrice: number,
  lot: number,
  config: MartingaleConfig,
): { pnlUsd: number; pnlAccount: number; pnlIdr: number } {
  const spec = getAccountSpec(config);
  const priceDiff = side === 'BUY' ? closePrice - openPrice : openPrice - closePrice;
  const pnlUsd = priceDiff * lot * spec.contractSizeBtc;
  const bs = config.brokerSpec;
  if (bs && bs.tickSize > 0 && bs.tickValueProfit > 0 && bs.tickValueLoss > 0) {
    const ticks = priceDiff / bs.tickSize;
    const tickVal = ticks >= 0 ? bs.tickValueProfit : bs.tickValueLoss;
    const pnlAccount = ticks * lot * tickVal;
    const pnlIdr = config.accountMode === 'EXNESS_IDC'
      ? pnlAccount / Math.max(1, config.idcPerIdr)
      : accountToIdr(pnlAccount, config);
    return { pnlUsd, pnlAccount, pnlIdr };
  }
  const pnlAccount = usdToAccount(pnlUsd, config);
  const pnlIdr = config.accountMode === 'EXNESS_IDC'
    ? pnlAccount / Math.max(1, config.idcPerIdr)
    : pnlUsd * (pnlUsd >= 0 ? config.usdIdrBid : config.usdIdrAsk);
  return { pnlUsd, pnlAccount, pnlIdr };
}

export function calcPositionMargin(openPrice: number, lot: number, config: MartingaleConfig): number {
  const bs = config.brokerSpec;
  if (bs && bs.marginPerLot > 0) {
    return lot * bs.marginPerLot;
  }
  const spec = getAccountSpec(config);
  const notionalUsd = openPrice * lot * spec.contractSizeBtc;
  const lev = Math.max(1, config.leverage || 200);
  const marginUsd = notionalUsd / lev;
  if (config.accountMode === 'EXNESS_IDC') {
    return marginUsd * config.usdIdrAsk * Math.max(1, config.idcPerIdr);
  }
  if (config.accountMode === 'EXNESS_USC') {
    return marginUsd * 100;
  }
  return marginUsd;
}

export function computeSpreadPrice(config: MartingaleConfig): number {
  return Math.max(0, config.spreadPoints) * Math.max(0.00001, config.pointSize);
}

export function computeLotForLayer(layerIndex1Based: number, config: MartingaleConfig): number {
  const minLot = config.brokerSpec?.minLot && config.brokerSpec.minLot > 0 ? config.brokerSpec.minLot : 0.01;
  const stepLot = config.brokerSpec?.lotStep && config.brokerSpec.lotStep > 0 ? config.brokerSpec.lotStep : 0.01;
  const maxBroker = config.brokerSpec?.maxBrokerLot && config.brokerSpec.maxBrokerLot > 0 ? config.brokerSpec.maxBrokerLot : config.maxLot;
  const effectiveMax = Math.min(Math.max(minLot, config.maxLot), maxBroker);
  const raw = Math.max(minLot, config.baseLot) * Math.pow(Math.max(1, config.lotMultiplier), Math.max(0, layerIndex1Based - 1));
  const stepped = Math.round(raw / stepLot) * stepLot;
  const capped = Math.min(effectiveMax, Math.max(minLot, stepped));
  return Number(capped.toFixed(4));
}

export function computeStepPriceForNextLayer(existingLayers: number, config: MartingaleConfig): number {
  const stepPoints = Math.max(1, config.gridStepPoints) * Math.pow(Math.max(1, config.gridStepMultiplier), Math.max(0, existingLayers - 1));
  return stepPoints * config.pointSize;
}

export function computeLotForPyramidStop(sidePositions: MartingalePosition[], config: MartingaleConfig): number {
  const minLot = config.brokerSpec?.minLot && config.brokerSpec.minLot > 0 ? config.brokerSpec.minLot : 0.01;
  const stepLot = config.brokerSpec?.lotStep && config.brokerSpec.lotStep > 0 ? config.brokerSpec.lotStep : 0.01;
  const maxBroker = config.brokerSpec?.maxBrokerLot && config.brokerSpec.maxBrokerLot > 0 ? config.brokerSpec.maxBrokerLot : config.maxLot;
  const effectiveMax = Math.min(Math.max(minLot, config.maxLot), maxBroker);
  const mode = config.pyramidLotMode ?? 'base';
  const stopCount = sidePositions.filter((p) => p.entryKind === 'STOP').length;
  const lastLot = sidePositions.length > 0 ? sidePositions[sidePositions.length - 1].lot : config.baseLot;

  let raw: number;
  if (mode === 'last') {
    raw = lastLot;
  } else if (mode === 'mult') {
    const mult = Math.max(0.1, config.pyramidLotMultiplier ?? 1);
    raw = Math.max(minLot, config.baseLot) * Math.pow(mult, stopCount + 1);
  } else {
    raw = Math.max(minLot, config.baseLot);
  }

  const stepped = Math.round(raw / stepLot) * stepLot;
  const capped = Math.min(effectiveMax, Math.max(minLot, stepped));
  return Number(capped.toFixed(4));
}

export function buildBasketSummary(
  side: MartingaleSide,
  positions: MartingalePosition[],
  bid: number,
  ask: number,
  config: MartingaleConfig,
): BasketSummary | null {
  const sidePos = positions.filter((p) => p.side === side);
  if (sidePos.length === 0) return null;

  const spec = getAccountSpec(config);
  let totalLot = 0;
  let weightedSum = 0;
  let floatingPnlAccount = 0;
  let floatingPnlIdr = 0;
  let floatingPnlUsd = 0;
  let marginUsed = 0;

  const closeRef = side === 'BUY' ? bid : ask;
  for (const p of sidePos) {
    totalLot += p.lot;
    weightedSum += p.openPrice * p.lot;
    const pnl = calcPositionPnl(side, p.openPrice, closeRef, p.lot, config);
    floatingPnlAccount += pnl.pnlAccount;
    floatingPnlIdr += pnl.pnlIdr;
    floatingPnlUsd += pnl.pnlUsd;
    marginUsed += p.marginAccount;
  }
  totalLot = Math.round(totalLot * 10000) / 10000;
  const avgEntry = totalLot > 0 ? weightedSum / totalLot : sidePos[0].openPrice;
  const lastEntry = sidePos[sidePos.length - 1].openPrice;

  // Basket TP calculation
  let tpPrice: number | null = null;
  if (config.tpMode === 'currency') {
    const targetAmt = Math.max(0, config.tpTargetAmount);
    const bs = config.brokerSpec;
    let delta = 0;
    if (bs && bs.tickSize > 0 && bs.tickValueProfit > 0 && totalLot > 0) {
      delta = (targetAmt / (totalLot * bs.tickValueProfit)) * bs.tickSize;
    } else if (totalLot > 0) {
      const targetUsd = accountToUsd(targetAmt, config);
      delta = targetUsd / (totalLot * spec.contractSizeBtc);
    }
    if (delta > 0) {
      tpPrice = side === 'BUY' ? avgEntry + delta : avgEntry - delta;
    }
  } else if (config.tpPoints > 0) {
    const delta = config.tpPoints * config.pointSize;
    tpPrice = side === 'BUY' ? avgEntry + delta : avgEntry - delta;
  }

  let tpEstimatedPnlAccount: number | null = null;
  let tpDistancePoints: number | null = null;
  if (tpPrice !== null) {
    tpEstimatedPnlAccount = calcPositionPnl(side, avgEntry, tpPrice, totalLot, config).pnlAccount;
    tpDistancePoints = Math.round(Math.abs(tpPrice - avgEntry) / config.pointSize);
  }

  // Optional Basket SL
  let slPrice: number | null = null;
  let slEstimatedPnlAccount: number | null = null;
  let slDistancePoints: number | null = null;
  if (config.useBasketSl && config.slPoints > 0) {
    const delta = config.slPoints * config.pointSize;
    slPrice = side === 'BUY' ? avgEntry - delta : avgEntry + delta;
    slEstimatedPnlAccount = calcPositionPnl(side, avgEntry, slPrice, totalLot, config).pnlAccount;
    slDistancePoints = Math.round(config.slPoints);
  }

  // Next adverse Martingale grid layer (anchored to extreme adverse price so STOP layers never shift grid trigger)
  const gridLayers = sidePos.filter((p) => p.entryKind !== 'STOP').length;
  const stopLayers = sidePos.filter((p) => p.entryKind === 'STOP').length;
  const minOpenPrice = Math.min(...sidePos.map((p) => p.openPrice));
  const maxOpenPrice = Math.max(...sidePos.map((p) => p.openPrice));

  let nextGridPrice: number | null = null;
  let nextGridLot: number | null = null;
  if (gridLayers < config.maxLayers) {
    const stepPrice = computeStepPriceForNextLayer(Math.max(1, gridLayers), config);
    nextGridPrice = side === 'BUY' ? minOpenPrice - stepPrice : maxOpenPrice + stepPrice;
    nextGridLot = computeLotForLayer(gridLayers + 1, config);
  }

  // Next continuation Pyramid Buy Stop / Sell Stop layer (anchored to extreme favorable price)
  let nextStopPrice: number | null = null;
  let nextStopLot: number | null = null;
  const maxStopLayers = Math.max(0, Math.round(config.pyramidMaxLayers ?? 5));
  const stopStepPts = Math.max(0, Math.round(config.pyramidStepPoints ?? 3000));
  if (config.enablePyramidStop && stopStepPts > 0 && stopLayers < maxStopLayers) {
    const stopStepPrice = stopStepPts * config.pointSize;
    nextStopPrice = side === 'BUY' ? maxOpenPrice + stopStepPrice : minOpenPrice - stopStepPrice;
    if (nextStopPrice > 0) {
      nextStopLot = computeLotForPyramidStop(sidePos, config);
    } else {
      nextStopPrice = null;
    }
  }

  return {
    side,
    positions: sidePos,
    layers: sidePos.length,
    totalLot,
    avgEntry,
    lastEntry,
    floatingPnlAccount,
    floatingPnlIdr,
    floatingPnlUsd,
    marginUsed,
    tpPrice,
    tpEstimatedPnlAccount,
    tpDistancePoints,
    slPrice,
    slEstimatedPnlAccount,
    slDistancePoints,
    nextGridPrice,
    nextGridLot,
    nextStopPrice,
    nextStopLot,
    gridLayers,
    stopLayers,
  };
}

export function computeMetrics(state: MartingaleState, config: MartingaleConfig): MartingaleMetrics {
  const spec = getAccountSpec(config);
  const spreadPrice = computeSpreadPrice(config);
  const bid = state.lastBid;
  const ask = bid > 0 ? bid + spreadPrice : state.lastAsk;
  const buyBasket = bid > 0 ? buildBasketSummary('BUY', state.positions, bid, ask, config) : null;
  const sellBasket = bid > 0 ? buildBasketSummary('SELL', state.positions, bid, ask, config) : null;

  const floatingPnlAccount = (buyBasket?.floatingPnlAccount ?? 0) + (sellBasket?.floatingPnlAccount ?? 0);
  const floatingPnlIdr = (buyBasket?.floatingPnlIdr ?? 0) + (sellBasket?.floatingPnlIdr ?? 0);
  const floatingPnlUsd = (buyBasket?.floatingPnlUsd ?? 0) + (sellBasket?.floatingPnlUsd ?? 0);
  const marginUsed = (buyBasket?.marginUsed ?? 0) + (sellBasket?.marginUsed ?? 0);
  const equity = state.balance + floatingPnlAccount;
  const freeMargin = equity - marginUsed;
  const marginLevelPct = marginUsed > 0 ? (equity / marginUsed) * 100 : null;

  let realizedPnlAccount = 0;
  let realizedPnlIdr = 0;
  let realizedPnlUsd = 0;
  let winCycles = 0;
  let lossCycles = 0;
  for (const h of state.history) {
    realizedPnlAccount += h.pnlAccount;
    realizedPnlIdr += h.pnlIdr;
    realizedPnlUsd += h.pnlUsd;
    if (h.pnlAccount >= 0) winCycles++;
    else lossCycles++;
  }

  return {
    bid,
    ask,
    spreadPrice,
    spreadPoints: config.spreadPoints,
    balance: state.balance,
    equity,
    floatingPnlAccount,
    floatingPnlIdr,
    floatingPnlUsd,
    marginUsed,
    freeMargin,
    marginLevelPct,
    realizedPnlAccount,
    realizedPnlIdr,
    realizedPnlUsd,
    winCycles,
    lossCycles,
    buyBasket,
    sellBasket,
    unit: spec.unit,
  };
}

export function createInitialMartingaleState(config: MartingaleConfig, currentBid = 0, candleTime: string | null = null): MartingaleState {
  const spec = getAccountSpec(config);
  const spreadPrice = computeSpreadPrice(config);
  return {
    isRunning: false,
    balance: spec.initialBalance,
    initialBalance: spec.initialBalance,
    positions: [],
    history: [],
    lastBid: currentBid,
    lastAsk: currentBid > 0 ? currentBid + spreadPrice : 0,
    lastCandleTime: candleTime,
    peakEquity: spec.initialBalance,
    maxDrawdownAccount: 0,
    maxDrawdownPct: 0,
    cyclePeakDrawdownBuy: 0,
    cyclePeakDrawdownSell: 0,
    seq: 1,
    statusNote: 'Ready — klik Start Bot atau entry manual BUY/SELL.',
  };
}

function toIsoTime(time: string | Date | number): string {
  if (time instanceof Date) return time.toISOString();
  if (typeof time === 'number') return new Date(time > 1e11 ? time : time * 1000).toISOString();
  return new Date(time).toISOString();
}

function closeBasketInternal(
  state: MartingaleState,
  side: MartingaleSide,
  exitPrice: number,
  closeTime: string,
  config: MartingaleConfig,
  reason: CycleCloseReason,
  excludeBasketIds?: ReadonlySet<string>,
  onlyBasket = false,
): MartingaleState {
  const isTarget = (p: MartingalePosition) =>
    p.side === side && (!onlyBasket || (p.entryKind !== 'MANUAL' && !excludeBasketIds?.has(p.id)));
  const sidePos = state.positions.filter(isTarget);
  if (sidePos.length === 0) return state;

  let totalLot = 0;
  let weightedSum = 0;
  let totalPnlAccount = 0;
  let totalPnlIdr = 0;
  let totalPnlUsd = 0;
  for (const p of sidePos) {
    totalLot += p.lot;
    weightedSum += p.openPrice * p.lot;
    const pnl = calcPositionPnl(side, p.openPrice, exitPrice, p.lot, config);
    totalPnlAccount += pnl.pnlAccount;
    totalPnlIdr += pnl.pnlIdr;
    totalPnlUsd += pnl.pnlUsd;
  }
  totalLot = Math.round(totalLot * 10000) / 10000;
  const avgEntry = totalLot > 0 ? weightedSum / totalLot : sidePos[0].openPrice;
  const peakDd = side === 'BUY' ? state.cyclePeakDrawdownBuy : state.cyclePeakDrawdownSell;

  const record: MartingaleCycleRecord = {
    id: `cyc_${state.seq}`,
    side,
    layers: sidePos.length,
    totalLot,
    avgEntry,
    exitPrice,
    openTime: sidePos[0].openTime,
    closeTime,
    pnlAccount: totalPnlAccount,
    pnlIdr: totalPnlIdr,
    pnlUsd: totalPnlUsd,
    maxDrawdownAccount: peakDd,
    reason,
  };

  const remaining = state.positions.filter((p) => !isTarget(p));
  const nextBalance = state.balance + totalPnlAccount;
  const unit = getAccountSpec(config).unit;
  const sign = totalPnlAccount >= 0 ? '+' : '';
  return {
    ...state,
    balance: nextBalance,
    positions: remaining,
    history: [record, ...state.history].slice(0, 200),
    cyclePeakDrawdownBuy: side === 'BUY' ? 0 : state.cyclePeakDrawdownBuy,
    cyclePeakDrawdownSell: side === 'SELL' ? 0 : state.cyclePeakDrawdownSell,
    seq: state.seq + 1,
    statusNote: `${side} basket closed (${reason}, ${sidePos.length}L): ${sign}${formatAccountNumber(totalPnlAccount)} ${unit}`,
  };
}

function openLayerInternal(
  state: MartingaleState,
  side: MartingaleSide,
  fillPrice: number,
  openTime: string,
  config: MartingaleConfig,
  entryKind: 'SEED' | 'GRID' | 'STOP' = 'GRID',
): MartingaleState {
  const existing = state.positions.filter((p) => p.side === side);
  if (entryKind === 'STOP') {
    const stopCount = existing.filter((p) => p.entryKind === 'STOP').length;
    if (stopCount >= Math.max(0, Math.round(config.pyramidMaxLayers ?? 5))) return state;
  } else {
    const gridCount = existing.filter((p) => p.entryKind !== 'STOP').length;
    if (gridCount >= config.maxLayers) return state;
  }

  const layerNum = existing.length + 1;
  const lot = entryKind === 'STOP'
    ? computeLotForPyramidStop(existing, config)
    : computeLotForLayer(existing.filter((p) => p.entryKind !== 'STOP').length + 1, config);
  const margin = calcPositionMargin(fillPrice, lot, config);
  const metrics = computeMetrics(state, config);
  if (metrics.freeMargin < margin && state.balance > 0) {
    return {
      ...state,
      statusNote: `Skip ${side} ${entryKind === 'STOP' ? 'STOP ' : ''}#${layerNum} (${lot}L): Free Margin tidak cukup.`,
    };
  }

  const pos: MartingalePosition = {
    id: `pos_${state.seq}`,
    side,
    layer: layerNum,
    lot,
    openPrice: fillPrice,
    openTime,
    marginAccount: margin,
    entryKind: existing.length === 0 ? 'SEED' : entryKind,
  };

  return {
    ...state,
    positions: [...state.positions, pos],
    seq: state.seq + 1,
    statusNote: `Open ${entryKind === 'STOP' ? `${side} STOP` : side} #${layerNum} ${lot.toFixed(2)}L @ ${fillPrice.toFixed(2)}`,
  };
}

function updateDrawdownStats(state: MartingaleState, config: MartingaleConfig): MartingaleState {
  const m = computeMetrics(state, config);
  const peakEquity = Math.max(state.peakEquity, m.equity);
  const ddAbs = Math.max(0, peakEquity - m.equity);
  const ddPct = peakEquity > 0 ? (ddAbs / peakEquity) * 100 : 0;
  const buyDd = Math.min(0, m.buyBasket?.floatingPnlAccount ?? 0);
  const sellDd = Math.min(0, m.sellBasket?.floatingPnlAccount ?? 0);
  return {
    ...state,
    peakEquity,
    maxDrawdownAccount: Math.max(state.maxDrawdownAccount, ddAbs),
    maxDrawdownPct: Math.max(state.maxDrawdownPct, ddPct),
    cyclePeakDrawdownBuy: Math.min(state.cyclePeakDrawdownBuy, buyDd),
    cyclePeakDrawdownSell: Math.min(state.cyclePeakDrawdownSell, sellDd),
  };
}

export function openManualSeed(
  state: MartingaleState,
  side: MartingaleSide,
  config: MartingaleConfig,
  candleTime?: string | Date | number,
): MartingaleState {
  if (state.lastBid <= 0) return state;
  const spreadPrice = computeSpreadPrice(config);
  const bid = state.lastBid;
  const ask = bid + spreadPrice;
  const rawFill = side === 'BUY' ? ask : bid;
  const fill = applySlippage(side, true, rawFill, config.slippagePoints, config.pointSize);
  const ts = candleTime ? toIsoTime(candleTime) : state.lastCandleTime || new Date().toISOString();
  const next = openLayerInternal({ ...state, lastAsk: ask }, side, fill, ts, config);
  return updateDrawdownStats(next, config);
}

export function closeSideBasket(
  state: MartingaleState,
  side: MartingaleSide,
  config: MartingaleConfig,
  reason: CycleCloseReason = 'MANUAL',
): MartingaleState {
  const spreadPrice = computeSpreadPrice(config);
  const bid = state.lastBid;
  const ask = bid + spreadPrice;
  const rawExit = side === 'BUY' ? bid : ask;
  const exitPrice = reason === 'TP'
    ? rawExit
    : applySlippage(side, false, rawExit, config.slippagePoints, config.pointSize);
  const ts = state.lastCandleTime || new Date().toISOString();
  const next = closeBasketInternal({ ...state, lastAsk: ask }, side, exitPrice, ts, config, reason);
  return updateDrawdownStats(next, config);
}

export function closeAllPositions(
  state: MartingaleState,
  config: MartingaleConfig,
  reason: CycleCloseReason = 'MANUAL',
): MartingaleState {
  let next = state;
  if (next.positions.some((p) => p.side === 'BUY')) {
    next = closeSideBasket(next, 'BUY', config, reason);
  }
  if (next.positions.some((p) => p.side === 'SELL')) {
    next = closeSideBasket(next, 'SELL', config, reason);
  }
  return next;
}

export function closeSinglePosition(
  state: MartingaleState,
  posId: string,
  config: MartingaleConfig,
): MartingaleState {
  const pos = state.positions.find((p) => p.id === posId);
  if (!pos) return state;
  const spreadPrice = computeSpreadPrice(config);
  const bid = state.lastBid;
  const ask = bid + spreadPrice;
  const rawExit = pos.side === 'BUY' ? bid : ask;
  const exitPrice = applySlippage(pos.side, false, rawExit, config.slippagePoints, config.pointSize);
  const pnl = calcPositionPnl(pos.side, pos.openPrice, exitPrice, pos.lot, config);
  const record: MartingaleCycleRecord = {
    id: `cyc_${state.seq}`,
    side: pos.side,
    layers: 1,
    totalLot: pos.lot,
    avgEntry: pos.openPrice,
    exitPrice,
    openTime: pos.openTime,
    closeTime: state.lastCandleTime || new Date().toISOString(),
    pnlAccount: pnl.pnlAccount,
    pnlIdr: pnl.pnlIdr,
    pnlUsd: pnl.pnlUsd,
    maxDrawdownAccount: Math.min(0, pnl.pnlAccount),
    reason: 'MANUAL',
  };
  const next: MartingaleState = {
    ...state,
    balance: state.balance + pnl.pnlAccount,
    positions: state.positions.filter((p) => p.id !== posId),
    history: [record, ...state.history].slice(0, 200),
    seq: state.seq + 1,
    statusNote: `Closed ${pos.side} #${pos.layer} (${pos.lot.toFixed(2)}L) manual.`,
  };
  return updateDrawdownStats(next, config);
}

export function stepMartingaleTick(
  prevState: MartingaleState,
  bid: number,
  ask: number,
  timeMs: number,
  config: MartingaleConfig,
  excludeBasketIds?: ReadonlySet<string>,
): MartingaleState {
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) {
    return prevState;
  }
  const dynamicSpreadPts = Math.max(0, Math.round((ask - bid) / Math.max(0.00001, config.pointSize)));
  const tickConfig: MartingaleConfig = {
    ...config,
    spreadPoints: dynamicSpreadPts,
    useIntrabarRange: false,
  };
  return stepMartingaleCandle(
    prevState,
    { time: timeMs, open: bid, high: bid, low: bid, close: bid },
    tickConfig,
    excludeBasketIds,
  );
}

/**
 * Advance the Martingale simulator by one candle (called once per Play/Step tick).
 */
export function stepMartingaleCandle(
  prevState: MartingaleState,
  candle: MartingaleCandle,
  config: MartingaleConfig,
  excludeBasketIds?: ReadonlySet<string>,
): MartingaleState {
  const spreadPrice = computeSpreadPrice(config);
  const bidClose = candle.close;
  const askClose = bidClose + spreadPrice;
  const bidLow = config.useIntrabarRange ? candle.low : bidClose;
  const bidHigh = config.useIntrabarRange ? candle.high : bidClose;
  const askLow = bidLow + spreadPrice;
  const askHigh = bidHigh + spreadPrice;
  const candleIso = toIsoTime(candle.time);

  let state: MartingaleState = {
    ...prevState,
    lastBid: bidClose,
    lastAsk: askClose,
    lastCandleTime: candleIso,
  };

  const activeSides: MartingaleSide[] =
    config.direction === 'BOTH' ? ['BUY', 'SELL'] : [config.direction];

  const isBasketPos = (p: MartingalePosition) =>
    p.entryKind !== 'MANUAL' && !excludeBasketIds?.has(p.id);

  // Evaluate existing Grid/Martingale baskets even when bot is paused (excludes MANUAL / custom per-position SL/TP trades!)
  for (const side of ['BUY', 'SELL'] as MartingaleSide[]) {
    const basketPositions = state.positions.filter((p) => p.side === side && isBasketPos(p));
    if (basketPositions.length === 0) continue;

    let basket = buildBasketSummary(side, basketPositions, bidClose, askClose, config);
    if (!basket) continue;

    // 1. Check Basket SL first (conservative intrabar ordering)
    if (basket.slPrice !== null) {
      const hitSl = side === 'BUY' ? bidLow <= basket.slPrice : askHigh >= basket.slPrice;
      if (hitSl) {
        const slExit = applySlippage(side, false, basket.slPrice, config.slippagePoints, config.pointSize);
        state = closeBasketInternal(state, side, slExit, candleIso, config, 'SL', excludeBasketIds, true);
        if (!config.autoRestartAfterTp) state = { ...state, isRunning: false };
        continue;
      }
    }

    // 2. Check adverse Grid Martingale trigger & continuation Pyramid Buy/Sell Stop (only when bot is running)
    if (state.isRunning) {
      let guard = 0;
      while (guard < config.maxLayers) {
        guard++;
        const curBasketPos = state.positions.filter((p) => p.side === side && isBasketPos(p));
        const curBasket = buildBasketSummary(side, curBasketPos, bidClose, askClose, config);
        if (!curBasket || curBasket.nextGridPrice === null) break;
        const triggered = side === 'BUY'
          ? askLow <= curBasket.nextGridPrice
          : askHigh >= curBasket.nextGridPrice;
        if (!triggered) break;
        const beforeLen = state.positions.length;
        state = openLayerInternal(state, side, curBasket.nextGridPrice, candleIso, config, 'GRID');
        if (state.positions.length === beforeLen) break; // margin or maxLayers reached
      }

      if (config.enablePyramidStop) {
        const maxStop = Math.max(0, Math.round(config.pyramidMaxLayers ?? 5));
        let pGuard = 0;
        while (pGuard < maxStop) {
          pGuard++;
          const curBasketPos = state.positions.filter((p) => p.side === side && isBasketPos(p));
          const curBasket = buildBasketSummary(side, curBasketPos, bidClose, askClose, config);
          if (!curBasket || curBasket.nextStopPrice === null) break;
          const stopTriggered = side === 'BUY'
            ? askHigh >= curBasket.nextStopPrice
            : bidLow <= curBasket.nextStopPrice;
          if (!stopTriggered) break;
          const fillStop = applySlippage(side, true, curBasket.nextStopPrice, config.slippagePoints, config.pointSize);
          const beforeLen = state.positions.length;
          state = openLayerInternal(state, side, fillStop, candleIso, config, 'STOP');
          if (state.positions.length === beforeLen) break; // margin or pyramidMaxLayers reached
        }
      }
    }

    // 3. Recompute Basket TP after potential grid additions and check TP hit
    const finalBasketPos = state.positions.filter((p) => p.side === side && isBasketPos(p));
    basket = buildBasketSummary(side, finalBasketPos, bidClose, askClose, config);
    if (basket && basket.tpPrice !== null) {
      const hitTp = side === 'BUY' ? bidHigh >= basket.tpPrice : askLow <= basket.tpPrice;
      if (hitTp) {
        state = closeBasketInternal(state, side, basket.tpPrice, candleIso, config, 'TP', excludeBasketIds, true);
        if (!config.autoRestartAfterTp) {
          state = { ...state, isRunning: false };
        }
      }
    }
  }

  // 4. Seed initial Layer 1 if running and allowed side has no open positions
  if (state.isRunning) {
    for (const side of activeSides) {
      if (!state.positions.some((p) => p.side === side)) {
        const shouldOpen = state.history.length === 0 || config.autoRestartAfterTp;
        if (shouldOpen) {
          const rawFill = side === 'BUY' ? askClose : bidClose;
          const fill = applySlippage(side, true, rawFill, config.slippagePoints, config.pointSize);
          state = openLayerInternal(state, side, fill, candleIso, config);
        }
      }
    }
  }

  state = updateDrawdownStats(state, config);

  // 5. Stop-Out / Max Drawdown Guard (uses broker ACCOUNT_MARGIN_SO_SO when live)
  const m = computeMetrics(state, config);
  const soLevel = config.brokerSpec?.stopOutLevelPct ?? 0;
  const hitBrokerStopOut = m.equity <= 0 || (soLevel > 0 && m.marginLevelPct !== null && m.marginLevelPct <= soLevel);
  if (state.positions.length > 0 && hitBrokerStopOut) {
    state = closeAllPositions(state, config, 'STOP_OUT');
    state = { ...state, isRunning: false, statusNote: `STOP OUT (ML ≤ ${soLevel}%)!` };
  } else if (
    config.maxDrawdownStopPct > 0 &&
    state.positions.length > 0 &&
    m.balance > 0 &&
    ((-m.floatingPnlAccount) / m.balance) * 100 >= config.maxDrawdownStopPct
  ) {
    state = closeAllPositions(state, config, 'DD_STOP');
    state = {
      ...state,
      isRunning: false,
      statusNote: `DD STOP — Floating loss ≥ ${config.maxDrawdownStopPct}% saldo.`,
    };
  }

  return state;
}

export function buildMartingalePreviewLayers(config: MartingaleConfig): Array<{
  layer: number;
  lot: number;
  cumulativeLot: number;
  stepFromPrevPts: number;
  distanceFromEntryPts: number;
}> {
  const rows: Array<{
    layer: number;
    lot: number;
    cumulativeLot: number;
    stepFromPrevPts: number;
    distanceFromEntryPts: number;
  }> = [];
  let cumLot = 0;
  let distPts = 0;
  for (let i = 1; i <= Math.min(config.maxLayers, 15); i++) {
    const lot = computeLotForLayer(i, config);
    const stepPts = i === 1 ? 0 : Math.round(config.gridStepPoints * Math.pow(config.gridStepMultiplier, i - 2));
    cumLot = Math.round((cumLot + lot) * 10000) / 10000;
    distPts += stepPts;
    rows.push({
      layer: i,
      lot,
      cumulativeLot: cumLot,
      stepFromPrevPts: stepPts,
      distanceFromEntryPts: distPts,
    });
  }
  return rows;
}

export function formatAccountNumber(value: number, decimals = 2): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatIdr(value: number): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}Rp ${Math.abs(value).toLocaleString('id-ID', { maximumFractionDigits: 0 })}`;
}
