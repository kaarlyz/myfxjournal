import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';

export type LiveTimeframe = 'M1' | 'M5' | 'M15' | 'M30' | 'H1' | 'H4' | 'D1';
export type QuoteSource = 'mt5' | 'simulator';

export const LIVE_TIMEFRAMES: LiveTimeframe[] = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'];

export const TIMEFRAME_SECONDS: Record<LiveTimeframe, number> = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D1: 86400,
};

const MAX_BARS_PER_TF = 10_000_000;
const MAX_RECORDED_TICKS = 10_000_000;
const FLUSH_INTERVAL_MS = 10_000;
const CONNECTED_THRESHOLD_MS = 6000;
const MAX_ACTIVE_SUBSCRIPTIONS = 50;
const LIVE_HISTORY_DIR = path.resolve(__dirname, '..', '..', 'data', 'live-history');

export const DEEP_SEED_TARGETS: Record<LiveTimeframe, number> = {
  M1: 10_000_000,
  M5: 5_000_000,
  M15: 2_000_000,
  M30: 1_000_000,
  H1: 500_000,
  H4: 250_000,
  D1: 100_000,
};

export interface HistoryDownloadProgress {
  symbol: string;
  timeframe: LiveTimeframe;
  state: 'idle' | 'queued' | 'downloading' | 'complete';
  loadedBars: number;
  targetBars: number;
  brokerTotalBars: number | null;
  oldestTime: number | null;
  newestTime: number | null;
  startedAt: number | null;
  startBars: number;
  lastChunkBars: number;
  chunksReceived: number;
  barsPerSec: number;
  etaSeconds: number | null;
  updatedAt: number;
}

export interface TickHistoryDownloadProgress {
  symbol: string;
  state: 'idle' | 'queued' | 'downloading' | 'complete';
  loadedTicks: number;
  targetDays: number;
  oldestTimeMs: number | null;
  newestTimeMs: number | null;
  startedAt: number | null;
  startTicks: number;
  lastChunkTicks: number;
  chunksReceived: number;
  ticksPerSec: number;
  updatedAt: number;
}

export interface RecordedLiveTick {
  timeMs: number;
  bid: number;
  ask: number;
  spreadPoints: number;
}

export interface LiveHistorySummary {
  symbol: string;
  source: QuoteSource;
  connected: boolean;
  digits: number;
  pointSize: number;
  contractSize: number;
  spreadPoints: number;
  barCount: number;
  firstBarTime: number | null;
  lastBarTime: number | null;
  barsByTf: Record<LiveTimeframe, { count: number; firstTime: number | null; lastTime: number | null }>;
  tickCount: number;
  firstTickMs: number | null;
  lastTickMs: number | null;
}

function sanitizeHistoryFileKey(symbol: string, source: QuoteSource): string {
  const cleanSym = symbol.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${cleanSym}__${source}`;
}

function classifySymbolCategory(path: string, symbol: string): string {
  const p = path.toLowerCase();
  const s = symbol.toUpperCase();
  if (p.includes('crypto') || /BTC|ETH|SOL|BNB|XRP|LTC|ADA|DOGE|AVAX|DOT/.test(s)) return 'Crypto';
  if (p.includes('metal') || /XAU|XAG|XPT|XPD|GOLD|SILVER/.test(s)) return 'Metals';
  if (p.includes('energ') || p.includes('oil') || /USOIL|UKOIL|XTI|XBR|NGAS|WTI/.test(s)) return 'Energies';
  if (p.includes('indic') || p.includes('index') || /US30|US500|USTEC|NAS100|NSX|SPX|DE30|DAX|JP225|UK100|HK50|FR40|STOXX|DXY/.test(s)) return 'Indices';
  if (p.includes('stock') || p.includes('share') || p.includes('equit')) return 'Stocks';
  if (p.includes('forex') || /^[A-Z]{6}[a-zA-Z]?$/.test(symbol)) return 'Forex';
  return 'Other';
}

export interface LiveQuote {
  symbol: string;
  bid: number;
  ask: number;
  spreadPoints: number;
  pointSize: number;
  digits: number;
  contractSize: number;
  tickSize: number;
  tickValueProfit: number;
  tickValueLoss: number;
  marginPerLot: number;
  swapLong: number;
  swapShort: number;
  minLot: number;
  lotStep: number;
  maxBrokerLot: number;
  accountCurrency: string;
  leverage: number;
  stopOutLevelPct: number;
  currencyProfit: string;
  pingMs: number | null;
  eaPushMs: number | null;
  volume: number;
  timeMs: number;
  receivedAt: number;
  source: QuoteSource;
}

export interface LiveBar {
  time: number; // Unix seconds (UTC), matching lightweight-charts UTCTimestamp
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TerminalMeta {
  broker: string | null;
  server: string | null;
  accountCurrency: string | null;
  leverage: number | null;
  pingMs: number | null;
  eaPushMs: number | null;
  lastHeartbeatAt: number;
  source: QuoteSource;
}

export interface BrokerCatalogSymbol {
  symbol: string;
  path: string;
  category: string;
  description: string;
  digits: number;
  pointSize: number;
  contractSize: number;
  currencyProfit: string;
  currencyBase: string;
  spreadPoints: number;
  tradeMode: number;
  visible: boolean;
  updatedAt: number;
}

export interface EaCommandsResponse {
  syncCatalog: boolean;
  active: string;
  seed: string;
  deepSeed: string;
  deepTicks: string;
}

export interface TickPayload {
  symbol: string;
  bid: number;
  ask: number;
  spreadPoints?: number;
  pointSize?: number;
  digits?: number;
  contractSize?: number;
  tickSize?: number;
  tickValueProfit?: number;
  tickValueLoss?: number;
  marginPerLot?: number;
  swapLong?: number;
  swapShort?: number;
  minLot?: number;
  lotStep?: number;
  maxBrokerLot?: number;
  stopOutLevelPct?: number;
  currencyProfit?: string;
  pingMs?: number | null;
  eaPushMs?: number | null;
  volume?: number;
  timeMs?: number;
  broker?: string;
  server?: string;
  accountCurrency?: string;
  leverage?: number;
  source?: QuoteSource;
}

export interface TickEventPayload {
  symbol: string;
  quote: LiveQuote;
  barsByTf: Record<LiveTimeframe, LiveBar>;
  sourceSwitched?: boolean;
}

interface SymbolStore {
  quote: LiveQuote;
  bars: Record<LiveTimeframe, LiveBar[]>;
  recentTickTimestamps: number[];
  tickLog: RecordedLiveTick[];
  dirty: boolean;
  dirtyTfs: Set<LiveTimeframe>;
  ticksDirty: boolean;
  lastTfFlushAt: Record<LiveTimeframe, number>;
  hasLegacyJson: boolean;
}

function pruneTimestamps(arr: number[], cutoff: number): number {
  let drop = 0;
  while (drop < arr.length && arr[drop] < cutoff) {
    drop++;
  }
  if (drop > 0) {
    arr.splice(0, drop);
  }
  return arr.length;
}

function optionalNonNegative(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function defaultDigitsForSymbol(symbol: string): number {
  const s = symbol.toUpperCase();
  if (s.includes('BTC') || s.includes('ETH') || s.includes('SOL') || s.includes('BNB')) return 2;
  if (s.includes('XAU') || s.includes('XAG') || s.includes('JPY')) return 3;
  if (s.includes('NSX') || s.includes('NAS') || s.includes('US30') || s.includes('US500') || s.includes('SPX')) return 2;
  return 5;
}

function defaultContractSizeForSymbol(symbol: string): number {
  const s = symbol.toUpperCase();
  const isCent = symbol.endsWith('c') || symbol.endsWith('C');
  if (s.includes('BTC') || s.includes('ETH') || s.includes('SOL') || s.includes('BNB')) return isCent ? 0.01 : 1;
  if (s.includes('XAU') || s.includes('GOLD')) return isCent ? 1 : 100;
  return isCent ? 1000 : 100000;
}

class LiveQuoteHub extends EventEmitter {
  private symbols = new Map<string, SymbolStore>();
  private catalog = new Map<string, BrokerCatalogSymbol>();
  private catalogStaging = new Map<string, BrokerCatalogSymbol>();
  private catalogUpdatedAt: number | null = null;
  private syncCatalogRequested = false;
  private activeSubscriptions: string[] = [];
  private seedQueue = new Set<string>();
  private deepSeedQueue = new Set<string>();
  private deepTicksQueue = new Set<string>();
  private downloadProgress = new Map<string, HistoryDownloadProgress>();
  private tickDownloadProgress = new Map<string, TickHistoryDownloadProgress>();
  private autoSeedCooldown = new Map<string, number>();
  private terminalMeta: TerminalMeta | null = null;
  private simTimer: NodeJS.Timeout | null = null;
  private simSymbol: string | null = null;
  private simBid = 0;
  private simSpreadPrice = 6.4;
  private simPointSize = 0.01;
  private simDigits = 2;
  private flushTimer: NodeJS.Timeout | null = null;
  private flushInFlight = false;
  private historyLoaded = false;

  constructor() {
    super();
    this.setMaxListeners(100);
    this.loadPersistedHistory();
  }

  private ensureFlushTimer() {
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => {
      this.flushDirtyStores();
    }, FLUSH_INTERVAL_MS);
    this.flushTimer.unref?.();
  }

  private getLegacyBarsFilePath(symbol: string, source: QuoteSource): string {
    return path.join(LIVE_HISTORY_DIR, `${sanitizeHistoryFileKey(symbol, source)}.bars.json`);
  }

  private getMetaFilePath(symbol: string, source: QuoteSource): string {
    return path.join(LIVE_HISTORY_DIR, `${sanitizeHistoryFileKey(symbol, source)}.meta.json`);
  }

  private getTfCsvFilePath(symbol: string, source: QuoteSource, tf: LiveTimeframe): string {
    return path.join(LIVE_HISTORY_DIR, `${sanitizeHistoryFileKey(symbol, source)}.${tf}.bars.csv`);
  }

  private getTicksFilePath(symbol: string, source: QuoteSource): string {
    return path.join(LIVE_HISTORY_DIR, `${sanitizeHistoryFileKey(symbol, source)}.ticks.jsonl`);
  }

  private parseBarsCsv(content: string): LiveBar[] {
    const lines = content.split('\n');
    const out: LiveBar[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || (i === 0 && line.startsWith('time,'))) continue;
      const parts = line.split(',');
      if (parts.length < 5) continue;
      const time = Number(parts[0]);
      const open = Number(parts[1]);
      const high = Number(parts[2]);
      const low = Number(parts[3]);
      const close = Number(parts[4]);
      const volume = parts.length >= 6 ? Number(parts[5]) : 0;
      if (![time, open, high, low, close].every(Number.isFinite) || open <= 0 || close <= 0) continue;
      out.push({ time, open, high, low, close, volume: Number.isFinite(volume) && volume >= 0 ? volume : 0 });
    }
    return out.slice(-MAX_BARS_PER_TF);
  }

  private serializeBarsCsv(bars: LiveBar[]): string {
    const lines = new Array<string>(bars.length + 1);
    lines[0] = 'time,open,high,low,close,volume';
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      lines[i + 1] = `${b.time},${b.open},${b.high},${b.low},${b.close},${b.volume}`;
    }
    return `${lines.join('\n')}\n`;
  }

  private loadTicksIntoStore(store: SymbolStore, symbol: string, source: QuoteSource) {
    const ticksPath = this.getTicksFilePath(symbol, source);
    if (!fs.existsSync(ticksPath)) return;
    const lines = fs.readFileSync(ticksPath, 'utf8').split('\n').filter(Boolean);
    const ticks: RecordedLiveTick[] = [];
    for (const line of lines.slice(-MAX_RECORDED_TICKS)) {
      try {
        const t = JSON.parse(line);
        if (Number.isFinite(t.timeMs) && Number.isFinite(t.bid) && Number.isFinite(t.ask) && t.bid > 0) {
          ticks.push({
            timeMs: Number(t.timeMs),
            bid: Number(t.bid),
            ask: Number(t.ask),
            spreadPoints: Number.isFinite(Number(t.spreadPoints)) ? Number(t.spreadPoints) : 0,
          });
        }
      } catch {
        // skip corrupted trailing line
      }
    }
    store.tickLog = ticks;
  }

  private loadPersistedHistory() {
    if (this.historyLoaded) return;
    this.historyLoaded = true;
    try {
      if (!fs.existsSync(LIVE_HISTORY_DIR)) return;
      const files = fs.readdirSync(LIVE_HISTORY_DIR);
      const loadedKeys = new Set<string>();

      // 1. Load new compact CSV + meta.json format first
      const metaFiles = files
        .filter((f) => f.endsWith('.meta.json'))
        .sort((a, b) => (a.includes('__mt5.') ? 1 : 0) - (b.includes('__mt5.') ? 1 : 0));

      for (const file of metaFiles) {
        try {
          const raw = fs.readFileSync(path.join(LIVE_HISTORY_DIR, file), 'utf8');
          const parsed = JSON.parse(raw);
          const symbol = String(parsed?.symbol || '').trim();
          const source: QuoteSource = parsed?.source === 'simulator' ? 'simulator' : 'mt5';
          if (!symbol) continue;
          const digits = Number.isFinite(Number(parsed.digits)) ? Math.round(Number(parsed.digits)) : defaultDigitsForSymbol(symbol);
          const pointSize = Number.isFinite(Number(parsed.pointSize)) && Number(parsed.pointSize) > 0
            ? Number(parsed.pointSize)
            : Math.pow(10, -digits);
          const contractSize = Number.isFinite(Number(parsed.contractSize)) && Number(parsed.contractSize) > 0
            ? Number(parsed.contractSize)
            : defaultContractSizeForSymbol(symbol);
          const store = this.getOrCreateStore(symbol, digits, pointSize, contractSize, source);
          // Meta files are sorted with __mt5 last so real MT5 history cleanly supersedes simulator state
          store.quote.source = source;
          store.quote.digits = digits;
          store.quote.pointSize = pointSize;
          store.quote.contractSize = contractSize;
          store.quote.spreadPoints = Number.isFinite(Number(parsed.spreadPoints)) ? Number(parsed.spreadPoints) : store.quote.spreadPoints;
          store.quote.receivedAt = 0;

          for (const tf of LIVE_TIMEFRAMES) {
            const csvPath = this.getTfCsvFilePath(symbol, source, tf);
            if (fs.existsSync(csvPath)) {
              store.bars[tf] = this.parseBarsCsv(fs.readFileSync(csvPath, 'utf8'));
            }
          }
          const lastM1 = store.bars.M1[store.bars.M1.length - 1];
          if (lastM1) {
            store.quote.bid = Number(parsed.lastBid) > 0 ? Number(parsed.lastBid) : lastM1.close;
            store.quote.ask = Number(parsed.lastAsk) > 0
              ? Number(parsed.lastAsk)
              : store.quote.bid + store.quote.spreadPoints * pointSize;
            store.quote.timeMs = Number(parsed.lastTimeMs) > 0 ? Number(parsed.lastTimeMs) : lastM1.time * 1000;
          }
          this.loadTicksIntoStore(store, symbol, source);
          store.dirty = false;
          store.dirtyTfs.clear();
          store.ticksDirty = false;
          loadedKeys.add(sanitizeHistoryFileKey(symbol, source));
        } catch {
          // skip unreadable meta file
        }
      }

      // 2. Fallback: load legacy .bars.json files not yet migrated to CSV
      const barsFiles = files
        .filter((f) => f.endsWith('.bars.json'))
        .sort((a, b) => (a.includes('__mt5.') ? 1 : 0) - (b.includes('__mt5.') ? 1 : 0));
      for (const file of barsFiles) {
        try {
          const baseKey = file.replace(/\.bars\.json$/, '');
          if (loadedKeys.has(baseKey)) continue;
          const raw = fs.readFileSync(path.join(LIVE_HISTORY_DIR, file), 'utf8');
          const parsed = JSON.parse(raw);
          const symbol = String(parsed?.symbol || '').trim();
          const source: QuoteSource = parsed?.source === 'simulator' ? 'simulator' : 'mt5';
          if (!symbol) continue;
          const digits = Number.isFinite(Number(parsed.digits)) ? Math.round(Number(parsed.digits)) : defaultDigitsForSymbol(symbol);
          const pointSize = Number.isFinite(Number(parsed.pointSize)) && Number(parsed.pointSize) > 0
            ? Number(parsed.pointSize)
            : Math.pow(10, -digits);
          const contractSize = Number.isFinite(Number(parsed.contractSize)) && Number(parsed.contractSize) > 0
            ? Number(parsed.contractSize)
            : defaultContractSizeForSymbol(symbol);
          const store = this.getOrCreateStore(symbol, digits, pointSize, contractSize, source);
          store.quote.source = source;
          store.quote.digits = digits;
          store.quote.pointSize = pointSize;
          store.quote.contractSize = contractSize;
          store.quote.spreadPoints = Number.isFinite(Number(parsed.spreadPoints)) ? Number(parsed.spreadPoints) : store.quote.spreadPoints;
          // Mark persisted bars as stale (receivedAt = 0) so UI never mistakes disk history for live streaming
          store.quote.receivedAt = 0;
          if (parsed.bars && typeof parsed.bars === 'object') {
            for (const tf of LIVE_TIMEFRAMES) {
              if (Array.isArray(parsed.bars[tf])) {
                store.bars[tf] = parsed.bars[tf].slice(-MAX_BARS_PER_TF);
                if (store.bars[tf].length > 0) store.dirtyTfs.add(tf);
              }
            }
          }
          const lastM1 = store.bars.M1[store.bars.M1.length - 1];
          if (lastM1) {
            store.quote.bid = Number(parsed.lastBid) > 0 ? Number(parsed.lastBid) : lastM1.close;
            store.quote.ask = Number(parsed.lastAsk) > 0
              ? Number(parsed.lastAsk)
              : store.quote.bid + store.quote.spreadPoints * pointSize;
            store.quote.timeMs = Number(parsed.lastTimeMs) > 0 ? Number(parsed.lastTimeMs) : lastM1.time * 1000;
          }
          this.loadTicksIntoStore(store, symbol, source);
          store.hasLegacyJson = true;
          store.dirty = true;
          store.ticksDirty = false;
          this.ensureFlushTimer();
        } catch {
          // skip unreadable file
        }
      }
    } catch {
      // ignore missing/unreadable history directory
    }
  }

  flushDirtyStores(force = false) {
    let anyDirty = false;
    for (const store of this.symbols.values()) {
      if (store.dirty || store.hasLegacyJson || store.ticksDirty || store.dirtyTfs.size > 0) {
        anyDirty = true;
        break;
      }
    }
    if (!anyDirty) return;
    if (!force && this.flushInFlight) return;
    const now = Date.now();

    if (force) {
      // Synchronous flush strictly on forced shutdown
      try {
        fs.mkdirSync(LIVE_HISTORY_DIR, { recursive: true });
        for (const store of this.symbols.values()) {
          if (!store.dirty && !store.hasLegacyJson && !store.ticksDirty && store.dirtyTfs.size === 0) continue;
          const symbol = store.quote.symbol;
          const source = store.quote.source;
          for (const tf of Array.from(store.dirtyTfs)) {
            const csvPath = this.getTfCsvFilePath(symbol, source, tf);
            const csvTmp = `${csvPath}.tmp`;
            fs.writeFileSync(csvTmp, this.serializeBarsCsv(store.bars[tf]));
            fs.renameSync(csvTmp, csvPath);
            store.lastTfFlushAt[tf] = now;
            store.dirtyTfs.delete(tf);
          }
          if (store.dirty || store.hasLegacyJson) {
            const metaPath = this.getMetaFilePath(symbol, source);
            const metaTmp = `${metaPath}.tmp`;
            fs.writeFileSync(metaTmp, JSON.stringify({
              symbol,
              source,
              digits: store.quote.digits,
              pointSize: store.quote.pointSize,
              contractSize: store.quote.contractSize,
              spreadPoints: store.quote.spreadPoints,
              lastBid: store.quote.bid,
              lastAsk: store.quote.ask,
              lastTimeMs: store.quote.timeMs,
            }));
            fs.renameSync(metaTmp, metaPath);
          }
          if (store.ticksDirty) {
            const ticksPath = this.getTicksFilePath(symbol, source);
            const ticksTmp = `${ticksPath}.tmp`;
            const jsonl = store.tickLog.map((t) => JSON.stringify(t)).join('\n');
            fs.writeFileSync(ticksTmp, jsonl ? `${jsonl}\n` : '');
            fs.renameSync(ticksTmp, ticksPath);
            store.ticksDirty = false;
          }
          store.dirty = false;
        }
      } catch {
        // non-fatal disk flush error
      }
      return;
    }

    this.flushInFlight = true;
    void (async () => {
      try {
        await fs.promises.mkdir(LIVE_HISTORY_DIR, { recursive: true });
        for (const store of this.symbols.values()) {
          if (!store.dirty && !store.hasLegacyJson && !store.ticksDirty && store.dirtyTfs.size === 0) continue;
          const symbol = store.quote.symbol;
          const source = store.quote.source;
          const writtenTfs: LiveTimeframe[] = [];
          let pendingTfsRemain = false;

          for (const tf of Array.from(store.dirtyTfs)) {
            const list = store.bars[tf];
            // Throttle giant 50k-250k CSV flushes to every 2 minutes so live SSE/HTTP stays silky smooth
            const minInterval = list.length > 50_000 ? 120_000 : list.length > 10_000 ? 45_000 : 12_000;
            if (!store.hasLegacyJson && store.lastTfFlushAt[tf] > 0 && now - store.lastTfFlushAt[tf] < minInterval) {
              pendingTfsRemain = true;
              continue;
            }
            const csvPath = this.getTfCsvFilePath(symbol, source, tf);
            const csvTmp = `${csvPath}.tmp`;
            await fs.promises.writeFile(csvTmp, this.serializeBarsCsv(list));
            await fs.promises.rename(csvTmp, csvPath);
            store.lastTfFlushAt[tf] = now;
            writtenTfs.push(tf);
          }
          for (const tf of writtenTfs) {
            store.dirtyTfs.delete(tf);
          }

          if (store.dirty || store.hasLegacyJson || writtenTfs.length > 0) {
            const metaPath = this.getMetaFilePath(symbol, source);
            const metaTmp = `${metaPath}.tmp`;
            const metaPayload = {
              symbol,
              source,
              digits: store.quote.digits,
              pointSize: store.quote.pointSize,
              contractSize: store.quote.contractSize,
              spreadPoints: store.quote.spreadPoints,
              lastBid: store.quote.bid,
              lastAsk: store.quote.ask,
              lastTimeMs: store.quote.timeMs,
            };
            await fs.promises.writeFile(metaTmp, JSON.stringify(metaPayload));
            await fs.promises.rename(metaTmp, metaPath);
          }

          if (store.hasLegacyJson && !pendingTfsRemain) {
            const legacyPath = this.getLegacyBarsFilePath(symbol, source);
            try {
              if (fs.existsSync(legacyPath)) await fs.promises.unlink(legacyPath);
            } catch {
              // non-fatal cleanup error
            }
            store.hasLegacyJson = false;
          }

          if (store.ticksDirty) {
            const ticksPath = this.getTicksFilePath(symbol, source);
            const ticksTmp = `${ticksPath}.tmp`;
            const jsonl = store.tickLog.map((t) => JSON.stringify(t)).join('\n');
            await fs.promises.writeFile(ticksTmp, jsonl ? `${jsonl}\n` : '');
            await fs.promises.rename(ticksTmp, ticksPath);
            store.ticksDirty = false;
          }

          store.dirty = pendingTfsRemain;
        }
      } catch {
        // non-fatal disk flush error
      } finally {
        this.flushInFlight = false;
      }
    })();
  }

  private getOrCreateStore(rawSymbol: string, digits: number, pointSize: number, contractSize: number, source: QuoteSource): SymbolStore {
    const symbol = rawSymbol.trim();
    const existing = this.symbols.get(symbol);
    if (existing) return existing;

    const emptyBars = LIVE_TIMEFRAMES.reduce((acc, tf) => {
      acc[tf] = [];
      return acc;
    }, {} as Record<LiveTimeframe, LiveBar[]>);
    const emptyFlushAt = LIVE_TIMEFRAMES.reduce((acc, tf) => {
      acc[tf] = 0;
      return acc;
    }, {} as Record<LiveTimeframe, number>);

    const store: SymbolStore = {
      quote: {
        symbol,
        bid: 0,
        ask: 0,
        spreadPoints: 0,
        pointSize,
        digits,
        contractSize,
        tickSize: pointSize,
        tickValueProfit: 0,
        tickValueLoss: 0,
        marginPerLot: 0,
        swapLong: 0,
        swapShort: 0,
        minLot: 0.01,
        lotStep: 0.01,
        maxBrokerLot: 200,
        accountCurrency: 'IDC',
        leverage: 200,
        stopOutLevelPct: 0,
        currencyProfit: 'USD',
        pingMs: null,
        eaPushMs: null,
        volume: 0,
        timeMs: Date.now(),
        receivedAt: Date.now(),
        source,
      },
      bars: emptyBars,
      recentTickTimestamps: [],
      tickLog: [],
      dirty: false,
      dirtyTfs: new Set<LiveTimeframe>(),
      ticksDirty: false,
      lastTfFlushAt: emptyFlushAt,
      hasLegacyJson: false,
    };
    this.symbols.set(symbol, store);
    return store;
  }

  ingestTick(input: TickPayload): TickEventPayload | null {
    const symbol = String(input.symbol || '').trim();
    const bid = Number(input.bid);
    const ask = Number(input.ask);
    if (!symbol || !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) {
      return null;
    }

    const source: QuoteSource = input.source === 'simulator' ? 'simulator' : 'mt5';

    // Stop simulator automatically when real MT5 data starts arriving for that symbol
    if (source === 'mt5' && this.simTimer && this.simSymbol === symbol) {
      this.stopSimulator();
    }

    const digits = Number.isFinite(Number(input.digits)) && Number(input.digits) >= 0
      ? Math.round(Number(input.digits))
      : defaultDigitsForSymbol(symbol);
    const pointSize = Number.isFinite(Number(input.pointSize)) && Number(input.pointSize) > 0
      ? Number(input.pointSize)
      : Math.pow(10, -digits);
    const contractSize = Number.isFinite(Number(input.contractSize)) && Number(input.contractSize) > 0
      ? Number(input.contractSize)
      : defaultContractSizeForSymbol(symbol);
    const spreadPoints = Number.isFinite(Number(input.spreadPoints)) && Number(input.spreadPoints) >= 0
      ? Math.round(Number(input.spreadPoints))
      : Math.max(0, Math.round((ask - bid) / pointSize));
    const volume = Number.isFinite(Number(input.volume)) && Number(input.volume) >= 0 ? Number(input.volume) : 0;
    const rawTimeMs = Number(input.timeMs);
    const timeMs = Number.isFinite(rawTimeMs) && rawTimeMs > 1e11 ? Math.round(rawTimeMs) : Date.now();
    const now = Date.now();

    const store = this.getOrCreateStore(symbol, digits, pointSize, contractSize, source);
    // Wipe stale simulated bars cleanly when real MT5 data takes over this symbol
    let sourceSwitched = false;
    if (source === 'mt5' && store.quote.source === 'simulator') {
      sourceSwitched = true;
      for (const tf of LIVE_TIMEFRAMES) {
        store.bars[tf] = [];
      }
      store.recentTickTimestamps = [];
      store.tickLog = [];
    }

    const numOr = (val: unknown, fallback: number, positiveOnly = false): number => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      if (positiveOnly && n <= 0) return fallback;
      return n;
    };

    const prevQ = store.quote;
    const sameSource = prevQ.source === source;
    const incomingPingMs = optionalNonNegative(input.pingMs);
    const incomingEaPushMs = optionalNonNegative(input.eaPushMs);
    const pingMs = source === 'mt5' ? (incomingPingMs ?? (sameSource ? prevQ.pingMs : null)) : null;
    const eaPushMs = source === 'mt5' ? (incomingEaPushMs ?? (sameSource ? prevQ.eaPushMs : null)) : null;

    store.quote = {
      symbol,
      bid,
      ask,
      spreadPoints,
      pointSize,
      digits,
      contractSize,
      tickSize: numOr(input.tickSize, prevQ.tickSize || pointSize, true),
      tickValueProfit: numOr(input.tickValueProfit, sameSource ? prevQ.tickValueProfit : 0, true),
      tickValueLoss: numOr(input.tickValueLoss, sameSource ? prevQ.tickValueLoss : 0, true),
      marginPerLot: numOr(input.marginPerLot, sameSource ? prevQ.marginPerLot : 0, true),
      swapLong: numOr(input.swapLong, sameSource ? prevQ.swapLong : 0, false),
      swapShort: numOr(input.swapShort, sameSource ? prevQ.swapShort : 0, false),
      minLot: numOr(input.minLot, prevQ.minLot || 0.01, true),
      lotStep: numOr(input.lotStep, prevQ.lotStep || 0.01, true),
      maxBrokerLot: numOr(input.maxBrokerLot, prevQ.maxBrokerLot || 200, true),
      accountCurrency: input.accountCurrency || prevQ.accountCurrency || 'IDC',
      leverage: numOr(input.leverage, prevQ.leverage || 200, true),
      stopOutLevelPct: numOr(input.stopOutLevelPct, sameSource ? prevQ.stopOutLevelPct : 0, false),
      currencyProfit: input.currencyProfit || prevQ.currencyProfit || 'USD',
      pingMs,
      eaPushMs,
      volume,
      timeMs,
      receivedAt: now,
      source,
    };

    // Record real Bid/Ask ticks (deduplicate unchanged price bursts within 1s)
    const lastRec = store.tickLog.length > 0 ? store.tickLog[store.tickLog.length - 1] : null;
    if (
      !lastRec ||
      lastRec.bid !== bid ||
      lastRec.ask !== ask ||
      timeMs - lastRec.timeMs >= 1000
    ) {
      store.tickLog.push({ timeMs, bid, ask, spreadPoints });
      if (store.tickLog.length > MAX_RECORDED_TICKS) {
        store.tickLog.splice(0, store.tickLog.length - MAX_RECORDED_TICKS);
      }
      store.ticksDirty = true;
    }
    store.dirty = true;
    this.ensureFlushTimer();

    // Track rolling tick rate (last 5 seconds) in-place without allocating a new array
    store.recentTickTimestamps.push(now);
    pruneTimestamps(store.recentTickTimestamps, now - 5000);

    if (source === 'mt5' || !this.terminalMeta || this.terminalMeta.source === 'simulator') {
      const prevMeta = this.terminalMeta?.source === source ? this.terminalMeta : null;
      this.terminalMeta = {
        broker: input.broker ?? prevMeta?.broker ?? (source === 'simulator' ? 'Simulator (Test Feed)' : null),
        server: input.server ?? prevMeta?.server ?? null,
        accountCurrency: input.accountCurrency ?? prevMeta?.accountCurrency ?? null,
        leverage: Number.isFinite(Number(input.leverage)) && Number(input.leverage) > 0
          ? Number(input.leverage)
          : prevMeta?.leverage ?? null,
        pingMs: source === 'mt5' ? (incomingPingMs ?? prevMeta?.pingMs ?? null) : null,
        eaPushMs: source === 'mt5' ? (incomingEaPushMs ?? prevMeta?.eaPushMs ?? null) : null,
        lastHeartbeatAt: now,
        source,
      };
    }

    const timeSec = Math.floor(timeMs / 1000);
    const hasListeners = this.listenerCount('tick') > 0;
    const barsByTf = {} as Record<LiveTimeframe, LiveBar>;

    for (const tf of LIVE_TIMEFRAMES) {
      const bucketSec = Math.floor(timeSec / TIMEFRAME_SECONDS[tf]) * TIMEFRAME_SECONDS[tf];
      const list = store.bars[tf];
      const last = list.length > 0 ? list[list.length - 1] : null;
      let activeBar: LiveBar;
      if (!last || bucketSec > last.time) {
        activeBar = {
          time: bucketSec,
          open: bid,
          high: bid,
          low: bid,
          close: bid,
          volume: volume > 0 ? volume : 1,
        };
        list.push(activeBar);
        if (list.length > MAX_BARS_PER_TF) {
          list.splice(0, list.length - MAX_BARS_PER_TF);
        }
        store.dirtyTfs.add(tf);
      } else if (bucketSec === last.time) {
        if (bid > last.high) last.high = bid;
        if (bid < last.low) last.low = bid;
        last.close = bid;
        last.volume += volume > 0 ? volume : 1;
        activeBar = last;
        store.dirtyTfs.add(tf);
      } else {
        // Out-of-order older tick: keep latest bar intact
        activeBar = last;
      }
      if (hasListeners) {
        barsByTf[tf] = { ...activeBar };
      }
    }

    if (source === 'mt5') {
      // Auto re-seed if backend restarted or symbol arrived without history (< 20 M1 bars)
      const m1Len = store.bars.M1.length;
      if (m1Len < 20) {
        const lastAutoSeed = this.autoSeedCooldown.get(symbol) || 0;
        if (now - lastAutoSeed >= 15_000) {
          this.autoSeedCooldown.set(symbol, now);
          this.seedQueue.add(symbol);
        }
      }
    }

    const payload: TickEventPayload = { symbol, quote: store.quote, barsByTf, sourceSwitched };
    if (hasListeners) {
      this.emit('tick', payload);
    }
    return payload;
  }

  seedBars(
    rawSymbol: string,
    rawTf: string,
    barsInput: Array<{ timeMs?: number; time?: number; open: number; high: number; low: number; close: number; volume?: number }>,
    meta?: Partial<Pick<TickPayload, 'digits' | 'pointSize' | 'contractSize' | 'currencyProfit' | 'source' | 'spreadPoints'>> & {
      deep?: boolean;
      done?: boolean;
      targetBars?: number;
      brokerTotalBars?: number;
    },
  ): number {
    const symbol = rawSymbol.trim();
    const tf = rawTf.trim().toUpperCase() as LiveTimeframe;
    if (!symbol || !LIVE_TIMEFRAMES.includes(tf) || !Array.isArray(barsInput) || barsInput.length === 0) {
      return 0;
    }

    const source: QuoteSource = meta?.source === 'simulator' ? 'simulator' : 'mt5';
    const digits = Number.isFinite(Number(meta?.digits)) ? Math.round(Number(meta?.digits)) : defaultDigitsForSymbol(symbol);
    const pointSize = Number.isFinite(Number(meta?.pointSize)) && Number(meta?.pointSize) > 0
      ? Number(meta?.pointSize)
      : Math.pow(10, -digits);
    const contractSize = Number.isFinite(Number(meta?.contractSize)) && Number(meta?.contractSize) > 0
      ? Number(meta?.contractSize)
      : defaultContractSizeForSymbol(symbol);

    const store = this.getOrCreateStore(symbol, digits, pointSize, contractSize, source);
    // Wipe stale simulated bars cleanly when real MT5 seeds this symbol
    if (source === 'mt5' && store.quote.source === 'simulator') {
      for (const t of LIVE_TIMEFRAMES) {
        store.bars[t] = [];
      }
      store.quote.source = 'mt5';
      store.quote.bid = 0;
      store.quote.tickValueProfit = 0;
      store.quote.tickValueLoss = 0;
      store.quote.marginPerLot = 0;
      store.quote.stopOutLevelPct = 0;
      store.quote.pingMs = null;
      store.quote.eaPushMs = null;
      store.recentTickTimestamps = [];
      store.tickLog = [];
    }
    const merged = new Map<number, LiveBar>();
    const tfSec = TIMEFRAME_SECONDS[tf];

    for (const existing of store.bars[tf]) {
      merged.set(existing.time, existing);
    }

    let accepted = 0;
    for (const row of barsInput) {
      const rawTime = row.timeMs ?? row.time;
      if (rawTime === undefined || rawTime === null) continue;
      const numTime = Number(rawTime);
      const sec = numTime > 1e11 ? Math.floor(numTime / 1000) : Math.floor(numTime);
      const bucket = Math.floor(sec / tfSec) * tfSec;
      const open = Number(row.open);
      const high = Number(row.high);
      const low = Number(row.low);
      const close = Number(row.close);
      if (![bucket, open, high, low, close].every(Number.isFinite) || open <= 0 || close <= 0) continue;
      merged.set(bucket, {
        time: bucket,
        open,
        high,
        low,
        close,
        volume: Number.isFinite(Number(row.volume)) && Number(row.volume) >= 0 ? Number(row.volume) : 0,
      });
      accepted++;
    }

    const sorted = Array.from(merged.values()).sort((a, b) => a.time - b.time);
    store.bars[tf] = sorted.slice(-MAX_BARS_PER_TF);

    // Auto-aggregate missing intermediate/higher timeframes so M30, H4, D1 never show just 1-2 giant bars
    const aggregateFrom = (srcTf: LiveTimeframe, dstTf: LiveTimeframe) => {
      const src = store.bars[srcTf];
      if (src.length < 5) return;
      if (store.bars[dstTf].length >= 25) return;
      const dstSec = TIMEFRAME_SECONDS[dstTf];
      const buckets = new Map<number, LiveBar>();
      for (const b of src) {
        const k = Math.floor(b.time / dstSec) * dstSec;
        const ex = buckets.get(k);
        if (!ex) {
          buckets.set(k, { time: k, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume });
        } else {
          if (b.high > ex.high) ex.high = b.high;
          if (b.low < ex.low) ex.low = b.low;
          ex.close = b.close;
          ex.volume += b.volume;
        }
      }
      store.bars[dstTf] = Array.from(buckets.values()).sort((a, b) => a.time - b.time).slice(-MAX_BARS_PER_TF);
      store.dirtyTfs.add(dstTf);
    };

    if (tf === 'M1') {
      aggregateFrom('M1', 'M5');
      aggregateFrom('M1', 'M15');
      aggregateFrom('M1', 'M30');
    } else if (tf === 'M15') {
      aggregateFrom('M15', 'M30');
    } else if (tf === 'H1') {
      aggregateFrom('H1', 'H4');
      aggregateFrom('H1', 'D1');
    }

    if (store.quote.bid <= 0 && store.bars[tf].length > 0) {
      const lastBar = store.bars[tf][store.bars[tf].length - 1];
      const spreadPts = Number.isFinite(Number(meta?.spreadPoints)) ? Number(meta?.spreadPoints) : 0;
      store.quote.bid = lastBar.close;
      store.quote.ask = lastBar.close + spreadPts * pointSize;
      store.quote.spreadPoints = spreadPts;
      store.quote.timeMs = lastBar.time * 1000;
      store.quote.digits = digits;
      store.quote.pointSize = pointSize;
      store.quote.contractSize = contractSize;
    }

    if (accepted > 0) {
      store.dirty = true;
      store.dirtyTfs.add(tf);
      this.ensureFlushTimer();
    }

    const listNow = store.bars[tf];
    const oldestTime = listNow.length > 0 ? listNow[0].time : null;
    const newestTime = listNow.length > 0 ? listNow[listNow.length - 1].time : null;
    const pKey = `${symbol.toLowerCase()}:${tf}`;
    const prevProg = this.downloadProgress.get(pKey);
    if (meta?.deep) {
      const nowMs = Date.now();
      const brokerTotal =
        Number.isFinite(Number(meta.brokerTotalBars)) && Number(meta.brokerTotalBars) > 0
          ? Number(meta.brokerTotalBars)
          : (prevProg?.brokerTotalBars ?? null);
      const rawTarget =
        Number.isFinite(Number(meta.targetBars)) && Number(meta.targetBars) > 0
          ? Number(meta.targetBars)
          : DEEP_SEED_TARGETS[tf];
      const hasRealTarget = Boolean(brokerTotal && brokerTotal > 0) || rawTarget < 1_000_000;
      const effectiveTarget = brokerTotal && brokerTotal < rawTarget ? brokerTotal : rawTarget;
      const target = Math.max(listNow.length, effectiveTarget);
      const isDone = Boolean(meta.done) || (hasRealTarget && listNow.length >= target);
      const startedAt = prevProg?.startedAt && prevProg.state !== 'complete' ? prevProg.startedAt : nowMs;
      const startBars = prevProg?.startedAt && prevProg.state !== 'complete' ? prevProg.startBars : Math.max(0, listNow.length - accepted);
      const chunksReceived = (prevProg && prevProg.state !== 'complete' ? prevProg.chunksReceived : 0) + (barsInput.length > 0 ? 1 : 0);
      const elapsedSec = Math.max(0.25, (nowMs - startedAt) / 1000);
      const gained = Math.max(0, listNow.length - startBars);
      const barsPerSec = gained > 0 ? Math.round(gained / elapsedSec) : (prevProg?.barsPerSec ?? 0);
      const remaining = Math.max(0, target - listNow.length);
      const etaSeconds = !isDone && hasRealTarget && barsPerSec > 0 ? Math.max(1, Math.round(remaining / barsPerSec)) : null;

      const nextProg: HistoryDownloadProgress = {
        symbol,
        timeframe: tf,
        state: isDone ? 'complete' : 'downloading',
        loadedBars: listNow.length,
        targetBars: isDone ? listNow.length : target,
        brokerTotalBars: brokerTotal,
        oldestTime,
        newestTime,
        startedAt,
        startBars,
        lastChunkBars: barsInput.length,
        chunksReceived,
        barsPerSec,
        etaSeconds,
        updatedAt: nowMs,
      };
      this.downloadProgress.set(pKey, nextProg);
      if (this.listenerCount('progress') > 0) {
        this.emit('progress', nextProg);
      }
    } else if (prevProg && prevProg.state === 'downloading') {
      prevProg.loadedBars = listNow.length;
      prevProg.oldestTime = oldestTime;
      prevProg.newestTime = newestTime;
      prevProg.updatedAt = Date.now();
    }

    if (source === 'mt5' && accepted > 0 && !meta?.deep && this.listenerCount('seeded') > 0) {
      this.emit('seeded', { symbol, timeframe: tf });
    } else if (source === 'mt5' && accepted > 0 && meta?.deep && meta?.done) {
      this.flushDirtyStores(true);
      if (this.listenerCount('seeded') > 0) {
        this.emit('seeded', { symbol, timeframe: tf });
      }
    }

    return accepted;
  }

  requestDeepHistory(rawSymbol: string, rawTf: string = 'M1', allTimeframes = false): {
    queued: string[];
    progress: HistoryDownloadProgress[];
  } {
    const symbol = rawSymbol.trim();
    if (!symbol) return { queued: [], progress: [] };
    const cleanTf = rawTf.trim().toUpperCase() as LiveTimeframe;
    const tfs: LiveTimeframe[] = allTimeframes
      ? ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1']
      : [LIVE_TIMEFRAMES.includes(cleanTf) ? cleanTf : 'M1'];

    // Ensure symbol is actively subscribed so EA knows about it
    this.activeSubscriptions = [
      symbol,
      ...this.activeSubscriptions.filter((s) => s.toLowerCase() !== symbol.toLowerCase()),
    ].slice(0, MAX_ACTIVE_SUBSCRIPTIONS);

    const queued: string[] = [];
    const progress: HistoryDownloadProgress[] = [];
    const nowMs = Date.now();
    for (const tf of tfs) {
      const key = `${symbol}:${tf}`;
      const pKey = `${symbol.toLowerCase()}:${tf}`;
      this.deepSeedQueue.add(key);
      queued.push(key);
      const store = this.findStoreCI(symbol);
      const list = store?.bars[tf] || [];
      const prev = this.downloadProgress.get(pKey);
      const prog: HistoryDownloadProgress = {
        symbol,
        timeframe: tf,
        state: 'queued',
        loadedBars: list.length,
        targetBars: Math.max(list.length, prev?.brokerTotalBars ?? DEEP_SEED_TARGETS[tf]),
        brokerTotalBars: prev?.brokerTotalBars ?? null,
        oldestTime: list.length > 0 ? list[0].time : null,
        newestTime: list.length > 0 ? list[list.length - 1].time : null,
        startedAt: nowMs,
        startBars: list.length,
        lastChunkBars: 0,
        chunksReceived: 0,
        barsPerSec: 0,
        etaSeconds: null,
        updatedAt: nowMs,
      };
      this.downloadProgress.set(pKey, prog);
      progress.push(prog);
      if (this.listenerCount('progress') > 0) {
        this.emit('progress', prog);
      }
    }
    return { queued, progress };
  }

  getDownloadProgress(rawSymbol: string, rawTf: string = 'M1'): HistoryDownloadProgress {
    const symbol = rawSymbol.trim();
    const tf = (LIVE_TIMEFRAMES.includes(rawTf.toUpperCase() as LiveTimeframe) ? rawTf.toUpperCase() : 'M1') as LiveTimeframe;
    const pKey = `${symbol.toLowerCase()}:${tf}`;
    const existing = this.downloadProgress.get(pKey);
    const store = this.findStoreCI(symbol);
    const list = store?.bars[tf] || [];
    if (existing) {
      return {
        ...existing,
        loadedBars: list.length,
        oldestTime: list.length > 0 ? list[0].time : existing.oldestTime,
        newestTime: list.length > 0 ? list[list.length - 1].time : existing.newestTime,
      };
    }
    return {
      symbol,
      timeframe: tf,
      state: 'idle',
      loadedBars: list.length,
      targetBars: DEEP_SEED_TARGETS[tf],
      brokerTotalBars: null,
      oldestTime: list.length > 0 ? list[0].time : null,
      newestTime: list.length > 0 ? list[list.length - 1].time : null,
      startedAt: null,
      startBars: list.length,
      lastChunkBars: 0,
      chunksReceived: 0,
      barsPerSec: 0,
      etaSeconds: null,
      updatedAt: 0,
    };
  }

  getAllDownloadProgress(rawSymbol: string): HistoryDownloadProgress[] {
    return LIVE_TIMEFRAMES.map((tf) => this.getDownloadProgress(rawSymbol, tf));
  }

  requestDeepTicks(rawSymbol: string, rawDays = 0): { queued: string; progress: TickHistoryDownloadProgress } {
    const symbol = rawSymbol.trim();
    const targetDays = Math.max(0, Math.round(Number(rawDays) || 0));
    if (!symbol) {
      return {
        queued: '',
        progress: {
          symbol: '',
          state: 'idle',
          loadedTicks: 0,
          targetDays,
          oldestTimeMs: null,
          newestTimeMs: null,
          startedAt: null,
          startTicks: 0,
          lastChunkTicks: 0,
          chunksReceived: 0,
          ticksPerSec: 0,
          updatedAt: 0,
        },
      };
    }

    // Ensure symbol stays subscribed so EA reads the deepTicks command quickly
    this.activeSubscriptions = [
      symbol,
      ...this.activeSubscriptions.filter((s) => s.toLowerCase() !== symbol.toLowerCase()),
    ].slice(0, MAX_ACTIVE_SUBSCRIPTIONS);

    const key = `${symbol}:${targetDays}`;
    for (const prevKey of Array.from(this.deepTicksQueue)) {
      if (prevKey.toLowerCase().startsWith(`${symbol.toLowerCase()}:`)) {
        this.deepTicksQueue.delete(prevKey);
      }
    }
    this.deepTicksQueue.add(key);

    const store = this.findStoreCI(symbol);
    const list = store?.tickLog || [];
    const nowMs = Date.now();
    const prog: TickHistoryDownloadProgress = {
      symbol,
      state: 'queued',
      loadedTicks: list.length,
      targetDays,
      oldestTimeMs: list.length > 0 ? list[0].timeMs : null,
      newestTimeMs: list.length > 0 ? list[list.length - 1].timeMs : null,
      startedAt: nowMs,
      startTicks: list.length,
      lastChunkTicks: 0,
      chunksReceived: 0,
      ticksPerSec: 0,
      updatedAt: nowMs,
    };
    this.tickDownloadProgress.set(symbol.toLowerCase(), prog);
    return { queued: key, progress: prog };
  }

  getTickDownloadProgress(rawSymbol: string): TickHistoryDownloadProgress {
    const symbol = rawSymbol.trim();
    const existing = this.tickDownloadProgress.get(symbol.toLowerCase());
    const store = this.findStoreCI(symbol);
    const list = store?.tickLog || [];
    if (existing) {
      return {
        ...existing,
        loadedTicks: list.length,
        oldestTimeMs: list.length > 0 ? list[0].timeMs : existing.oldestTimeMs,
        newestTimeMs: list.length > 0 ? list[list.length - 1].timeMs : existing.newestTimeMs,
      };
    }
    return {
      symbol,
      state: 'idle',
      loadedTicks: list.length,
      targetDays: 0,
      oldestTimeMs: list.length > 0 ? list[0].timeMs : null,
      newestTimeMs: list.length > 0 ? list[list.length - 1].timeMs : null,
      startedAt: null,
      startTicks: list.length,
      lastChunkTicks: 0,
      chunksReceived: 0,
      ticksPerSec: 0,
      updatedAt: 0,
    };
  }

  ingestHistoricalTicks(
    rawSymbol: string,
    ticksInput: Array<{ timeMs?: number; bid?: number; ask?: number; spreadPoints?: number }>,
    meta?: {
      digits?: number;
      pointSize?: number;
      contractSize?: number;
      targetDays?: number;
      done?: boolean;
    },
  ): number {
    const symbol = rawSymbol.trim();
    if (!symbol) return 0;

    const digits = Number.isFinite(Number(meta?.digits)) ? Math.round(Number(meta?.digits)) : defaultDigitsForSymbol(symbol);
    const pointSize = Number.isFinite(Number(meta?.pointSize)) && Number(meta?.pointSize) > 0
      ? Number(meta?.pointSize)
      : Math.pow(10, -digits);
    const contractSize = Number.isFinite(Number(meta?.contractSize)) && Number(meta?.contractSize) > 0
      ? Number(meta?.contractSize)
      : defaultContractSizeForSymbol(symbol);

    const store = this.getOrCreateStore(symbol, digits, pointSize, contractSize, 'mt5');
    const seen = new Set<string>();
    const merged: RecordedLiveTick[] = [];

    const pushUnique = (t: RecordedLiveTick) => {
      const k = `${t.timeMs}|${t.bid}|${t.ask}`;
      if (seen.has(k)) return;
      seen.add(k);
      merged.push(t);
    };

    for (const existing of store.tickLog) pushUnique(existing);
    let accepted = 0;
    if (Array.isArray(ticksInput)) {
      for (const row of ticksInput) {
        const timeMs = Number(row?.timeMs);
        const bid = Number(row?.bid);
        const ask = Number(row?.ask);
        if (!Number.isFinite(timeMs) || timeMs <= 0 || !Number.isFinite(bid) || bid <= 0 || !Number.isFinite(ask) || ask <= 0) {
          continue;
        }
        const spreadPoints = Number.isFinite(Number(row?.spreadPoints))
          ? Number(row?.spreadPoints)
          : Math.max(0, Math.round((ask - bid) / pointSize));
        pushUnique({ timeMs: Math.round(timeMs), bid, ask, spreadPoints });
        accepted++;
      }
    }

    if (accepted > 0) {
      merged.sort((a, b) => a.timeMs - b.timeMs);
      store.tickLog = merged.slice(-MAX_RECORDED_TICKS);
      store.ticksDirty = true;
      store.dirty = true;
      this.ensureFlushTimer();
    }

    const nowMs = Date.now();
    const pKey = symbol.toLowerCase();
    const prev = this.tickDownloadProgress.get(pKey);
    const listNow = store.tickLog;
    const isDone = Boolean(meta?.done);
    const startedAt = prev?.startedAt && prev.state !== 'complete' ? prev.startedAt : nowMs;
    const startTicks = prev?.startedAt && prev.state !== 'complete' ? prev.startTicks : Math.max(0, listNow.length - accepted);
    const chunksReceived = (prev && prev.state !== 'complete' ? prev.chunksReceived : 0) + (accepted > 0 ? 1 : 0);
    const elapsedSec = Math.max(0.25, (nowMs - startedAt) / 1000);
    const gained = Math.max(0, listNow.length - startTicks);
    const ticksPerSec = gained > 0 ? Math.round(gained / elapsedSec) : (prev?.ticksPerSec ?? 0);

    this.tickDownloadProgress.set(pKey, {
      symbol,
      state: isDone ? 'complete' : 'downloading',
      loadedTicks: listNow.length,
      targetDays: Number.isFinite(Number(meta?.targetDays)) && Number(meta?.targetDays) >= 0 ? Number(meta?.targetDays) : (prev?.targetDays ?? 0),
      oldestTimeMs: listNow.length > 0 ? listNow[0].timeMs : null,
      newestTimeMs: listNow.length > 0 ? listNow[listNow.length - 1].timeMs : null,
      startedAt,
      startTicks,
      lastChunkTicks: Array.isArray(ticksInput) ? ticksInput.length : 0,
      chunksReceived,
      ticksPerSec,
      updatedAt: nowMs,
    });

    if (isDone) {
      this.flushDirtyStores(true);
    }
    return accepted;
  }

  private findStoreCI(rawSymbol: string): SymbolStore | undefined {
    const direct = this.symbols.get(rawSymbol);
    if (direct) return direct;
    const clean = rawSymbol.trim().toLowerCase();
    for (const s of this.symbols.values()) {
      if (s.quote.symbol.toLowerCase() === clean) return s;
    }
    return undefined;
  }

  getOlderBars(rawSymbol: string, rawTf: string, beforeTimeSec: number, limit = 1500): {
    bars: LiveBar[];
    hasMore: boolean;
    totalBars: number;
    oldestTime: number | null;
  } {
    const tf = (LIVE_TIMEFRAMES.includes(rawTf.toUpperCase() as LiveTimeframe) ? rawTf.toUpperCase() : 'M1') as LiveTimeframe;
    const store = this.findStoreCI(rawSymbol);
    if (!store) return { bars: [], hasMore: false, totalBars: 0, oldestTime: null };
    const list = store.bars[tf];
    const cutoff = Number(beforeTimeSec);
    if (!Number.isFinite(cutoff) || list.length === 0) {
      return { bars: [], hasMore: false, totalBars: list.length, oldestTime: list[0]?.time ?? null };
    }
    let hi = list.length - 1;
    let endIdx = -1;
    let lo = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].time < cutoff) {
        endIdx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (endIdx < 0) {
      return { bars: [], hasMore: false, totalBars: list.length, oldestTime: list[0]?.time ?? null };
    }
    const clampedLim = Math.max(50, Math.min(MAX_BARS_PER_TF, limit));
    const startIdx = Math.max(0, endIdx - clampedLim + 1);
    return {
      bars: list.slice(startIdx, endIdx + 1).map((b) => ({ ...b })),
      hasMore: startIdx > 0,
      totalBars: list.length,
      oldestTime: list[0]?.time ?? null,
    };
  }

  ingestCatalogBatch(input: {
    broker?: string;
    server?: string;
    accountCurrency?: string;
    leverage?: number;
    reset?: boolean;
    batchIndex?: number;
    totalBatches?: number;
    symbols?: Array<Partial<BrokerCatalogSymbol>>;
  }): { accepted: number; totalCatalog: number; finalized: boolean } {
    const now = Date.now();
    if (input.reset) {
      this.catalogStaging = new Map();
    }

    if (input.broker || input.server || input.accountCurrency) {
      const prevMeta = this.terminalMeta?.source === 'mt5' ? this.terminalMeta : null;
      this.terminalMeta = {
        broker: input.broker ?? prevMeta?.broker ?? null,
        server: input.server ?? prevMeta?.server ?? null,
        accountCurrency: input.accountCurrency ?? prevMeta?.accountCurrency ?? null,
        leverage: Number.isFinite(Number(input.leverage)) && Number(input.leverage) > 0
          ? Number(input.leverage)
          : prevMeta?.leverage ?? null,
        pingMs: prevMeta?.pingMs ?? null,
        eaPushMs: prevMeta?.eaPushMs ?? null,
        lastHeartbeatAt: now,
        source: 'mt5',
      };
    }

    let accepted = 0;
    const rows = Array.isArray(input.symbols) ? input.symbols : [];
    for (const raw of rows) {
      const sym = String(raw?.symbol || '').trim();
      if (!sym) continue;
      const digits = Number.isFinite(Number(raw.digits)) && Number(raw.digits) >= 0
        ? Math.round(Number(raw.digits))
        : defaultDigitsForSymbol(sym);
      const pointSize = Number.isFinite(Number(raw.pointSize)) && Number(raw.pointSize) > 0
        ? Number(raw.pointSize)
        : Math.pow(10, -digits);
      const path = String(raw.path || '');
      const entry: BrokerCatalogSymbol = {
        symbol: sym,
        path,
        category: classifySymbolCategory(path, sym),
        description: String(raw.description || ''),
        digits,
        pointSize,
        contractSize: Number.isFinite(Number(raw.contractSize)) && Number(raw.contractSize) > 0
          ? Number(raw.contractSize)
          : defaultContractSizeForSymbol(sym),
        currencyProfit: String(raw.currencyProfit || 'USD'),
        currencyBase: String(raw.currencyBase || ''),
        spreadPoints: Number.isFinite(Number(raw.spreadPoints)) && Number(raw.spreadPoints) >= 0
          ? Math.round(Number(raw.spreadPoints))
          : 0,
        tradeMode: Number.isFinite(Number(raw.tradeMode)) ? Number(raw.tradeMode) : 4,
        visible: Boolean(raw.visible),
        updatedAt: now,
      };
      this.catalogStaging.set(sym, entry);
      accepted++;
    }

    const batchIndex = Number(input.batchIndex);
    const totalBatches = Number(input.totalBatches);
    const isFinal =
      !Number.isFinite(totalBatches) ||
      totalBatches <= 1 ||
      (Number.isFinite(batchIndex) && batchIndex + 1 >= totalBatches);

    if (isFinal) {
      // Atomic swap so UI never sees an incomplete catalog during sync
      this.catalog = this.catalogStaging;
      this.catalogStaging = new Map();
      this.catalogUpdatedAt = now;
      this.syncCatalogRequested = false;
      this.emit('catalog', { count: this.catalog.size, updatedAt: now });
    }

    return { accepted, totalCatalog: isFinal ? this.catalog.size : this.catalogStaging.size, finalized: isFinal };
  }

  requestCatalogSync(): { syncPending: boolean; catalogCount: number } {
    this.syncCatalogRequested = true;
    return { syncPending: true, catalogCount: this.catalog.size };
  }

  subscribeSymbol(rawSymbol: string, seed = true): {
    symbol: string;
    activeSubscriptions: string[];
    queuedSeed: boolean;
    hasData: boolean;
  } {
    const symbol = rawSymbol.trim();
    if (!symbol) {
      return {
        symbol: '',
        activeSubscriptions: [...this.activeSubscriptions],
        queuedSeed: false,
        hasData: false,
      };
    }

    // Move symbol to front (LRU priority, never evict the currently selected pair)
    this.activeSubscriptions = [
      symbol,
      ...this.activeSubscriptions.filter((s) => s.toLowerCase() !== symbol.toLowerCase()),
    ].slice(0, MAX_ACTIVE_SUBSCRIPTIONS);

    const store = this.symbols.get(symbol);
    const hasMt5Bars = Boolean(store && store.quote.source === 'mt5' && store.bars.M1.length > 0);
    let queuedSeed = false;
    if (seed || !hasMt5Bars) {
      this.seedQueue.add(symbol);
      queuedSeed = true;
    }

    return {
      symbol,
      activeSubscriptions: [...this.activeSubscriptions],
      queuedSeed,
      hasData: hasMt5Bars,
    };
  }

  popEaCommands(): EaCommandsResponse {
    const syncCatalog = this.syncCatalogRequested;
    // Keep syncCatalogRequested until final catalog batch arrives, or flip off once dispatched?
    // Keep it true only briefly: flip off on dispatch so EA doesn't re-push in a tight loop while chunking.
    if (this.syncCatalogRequested) {
      this.syncCatalogRequested = false;
    }
    const seed = Array.from(this.seedQueue).join(',');
    this.seedQueue.clear();
    const deepSeed = Array.from(this.deepSeedQueue).join(',');
    this.deepSeedQueue.clear();
    const deepTicks = Array.from(this.deepTicksQueue).join(',');
    this.deepTicksQueue.clear();
    const active = this.activeSubscriptions.join(',');
    return { syncCatalog, active, seed, deepSeed, deepTicks };
  }

  getCatalog(opts?: { q?: string; category?: string }) {
    const q = String(opts?.q || '').trim().toLowerCase();
    const category = String(opts?.category || '').trim();
    const activeSet = new Set(this.activeSubscriptions.map((s) => s.toLowerCase()));
    const now = Date.now();
    const categories: Record<string, number> = {};

    const all = Array.from(this.catalog.values());
    for (const item of all) {
      categories[item.category] = (categories[item.category] || 0) + 1;
    }

    const filtered = all
      .filter((item) => {
        if (category && category !== 'ALL' && category !== 'LIVE') {
          if (item.category !== category) return false;
        }
        if (category === 'LIVE') {
          const st = this.symbols.get(item.symbol);
          if (!st || (now - st.quote.receivedAt > CONNECTED_THRESHOLD_MS && !activeSet.has(item.symbol.toLowerCase()))) {
            return false;
          }
        }
        if (q) {
          const hay = `${item.symbol} ${item.description} ${item.path} ${item.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((item) => {
        const st = this.symbols.get(item.symbol);
        const streaming = Boolean(st && st.quote.source === 'mt5' && now - st.quote.receivedAt <= CONNECTED_THRESHOLD_MS);
        return {
          ...item,
          streaming,
          subscribed: activeSet.has(item.symbol.toLowerCase()),
          liveSpreadPoints: streaming && st ? st.quote.spreadPoints : item.spreadPoints,
          liveBid: streaming && st ? st.quote.bid : null,
          liveAsk: streaming && st ? st.quote.ask : null,
        };
      })
      .sort((a, b) => {
        if (a.streaming !== b.streaming) return a.streaming ? -1 : 1;
        if (a.subscribed !== b.subscribed) return a.subscribed ? -1 : 1;
        if (a.visible !== b.visible) return a.visible ? -1 : 1;
        return a.symbol.localeCompare(b.symbol);
      });

    return {
      symbols: filtered,
      total: all.length,
      categories,
      catalogUpdatedAt: this.catalogUpdatedAt,
      syncPending: this.syncCatalogRequested,
      activeSubscriptions: [...this.activeSubscriptions],
      terminal: this.terminalMeta,
    };
  }

  getSnapshot(symbol: string, rawTf: string = 'M1', limit = 1500): {
    quote: LiveQuote | null;
    bars: LiveBar[];
    timeframe: LiveTimeframe;
    connected: boolean;
    ticksPerSec: number;
    totalBars: number;
    hasMoreOlder: boolean;
    downloadProgress: HistoryDownloadProgress;
  } {
    const tf = (LIVE_TIMEFRAMES.includes(rawTf.toUpperCase() as LiveTimeframe) ? rawTf.toUpperCase() : 'M1') as LiveTimeframe;
    const store = this.findStoreCI(symbol);
    const prog = this.getDownloadProgress(symbol, tf);
    if (!store) {
      return {
        quote: null,
        bars: [],
        timeframe: tf,
        connected: false,
        ticksPerSec: 0,
        totalBars: 0,
        hasMoreOlder: false,
        downloadProgress: prog,
      };
    }
    const now = Date.now();
    const recentCount = pruneTimestamps(store.recentTickTimestamps, now - 5000);
    const totalBars = store.bars[tf].length;
    const take = Math.max(10, Math.min(MAX_BARS_PER_TF, limit));
    return {
      quote: store.quote,
      bars: store.bars[tf].slice(-take),
      timeframe: tf,
      connected: now - store.quote.receivedAt <= CONNECTED_THRESHOLD_MS,
      ticksPerSec: Number((recentCount / 5).toFixed(1)),
      totalBars,
      hasMoreOlder: totalBars > take,
      downloadProgress: prog,
    };
  }

  private buildHistorySummary(store: SymbolStore, now: number): LiveHistorySummary {
    const barsByTf = LIVE_TIMEFRAMES.reduce((acc, tf) => {
      const list = store.bars[tf];
      acc[tf] = {
        count: list.length,
        firstTime: list.length > 0 ? list[0].time : null,
        lastTime: list.length > 0 ? list[list.length - 1].time : null,
      };
      return acc;
    }, {} as Record<LiveTimeframe, { count: number; firstTime: number | null; lastTime: number | null }>);
    const m1 = barsByTf.M1;
    const firstTick = store.tickLog.length > 0 ? store.tickLog[0].timeMs : null;
    const lastTick = store.tickLog.length > 0 ? store.tickLog[store.tickLog.length - 1].timeMs : null;
    return {
      symbol: store.quote.symbol,
      source: store.quote.source,
      connected: store.quote.receivedAt > 0 && now - store.quote.receivedAt <= CONNECTED_THRESHOLD_MS,
      digits: store.quote.digits,
      pointSize: store.quote.pointSize,
      contractSize: store.quote.contractSize,
      spreadPoints: store.quote.spreadPoints,
      barCount: m1.count,
      firstBarTime: m1.firstTime,
      lastBarTime: m1.lastTime,
      barsByTf,
      tickCount: store.tickLog.length,
      firstTickMs: firstTick,
      lastTickMs: lastTick,
    };
  }

  listHistory(): { items: LiveHistorySummary[] } {
    const now = Date.now();
    const items: LiveHistorySummary[] = [];
    for (const store of this.symbols.values()) {
      const hasBars = LIVE_TIMEFRAMES.some((tf) => store.bars[tf].length > 0);
      if (!hasBars && store.tickLog.length === 0) continue;
      items.push(this.buildHistorySummary(store, now));
    }
    items.sort((a, b) => {
      if (a.source !== b.source) return a.source === 'mt5' ? -1 : 1;
      if (b.tickCount !== a.tickCount) return b.tickCount - a.tickCount;
      return b.barCount - a.barCount;
    });
    return { items };
  }

  private buildBackfilledBars(store: SymbolStore, tf: LiveTimeframe): LiveBar[] {
    const targetBars = store.bars[tf];
    const targetSec = TIMEFRAME_SECONDS[tf];
    // Backfill missing earlier history for higher timeframes from finer stored bars (strictly < first existing bar)
    // so switching e.g. M5 -> H1 near the start of M5 doesn't collapse to 1 bar or jump the replay clock forward.
    const tfIdx = LIVE_TIMEFRAMES.indexOf(tf);
    let prefixBars: LiveBar[] = [];
    if (tfIdx > 0 && targetBars.length > 0) {
      let earliestNeeded = targetBars[0].time;
      const prefixMap = new Map<number, LiveBar>();
      for (let i = 0; i < tfIdx; i++) {
        const srcTf = LIVE_TIMEFRAMES[i];
        const srcBars = store.bars[srcTf];
        if (!srcBars || srcBars.length === 0) continue;
        if (srcBars[0].time >= earliestNeeded) continue;
        const limitSec = earliestNeeded;
        for (const b of srcBars) {
          if (b.time >= limitSec) break;
          const bucket = Math.floor(b.time / targetSec) * targetSec;
          if (bucket >= targetBars[0].time) break;
          const ex = prefixMap.get(bucket);
          if (!ex) {
            prefixMap.set(bucket, {
              time: bucket,
              open: b.open,
              high: b.high,
              low: b.low,
              close: b.close,
              volume: b.volume,
            });
          } else {
            if (b.high > ex.high) ex.high = b.high;
            if (b.low < ex.low) ex.low = b.low;
            ex.close = b.close;
            ex.volume += b.volume;
          }
        }
        earliestNeeded = Math.min(earliestNeeded, Math.floor(srcBars[0].time / targetSec) * targetSec);
      }
      if (prefixMap.size > 0) {
        prefixBars = Array.from(prefixMap.values()).sort((a, b) => a.time - b.time);
      }
    }
    return prefixBars.length > 0
      ? [...prefixBars, ...targetBars].slice(-MAX_BARS_PER_TF).map((b) => ({ ...b }))
      : targetBars.map((b) => ({ ...b }));
  }

  private findPreferredHistoryStoreCI(rawSymbol: string): SymbolStore | undefined {
    const clean = rawSymbol.trim().toLowerCase();
    let fallback: SymbolStore | undefined;
    for (const s of this.symbols.values()) {
      if (s.quote.symbol.toLowerCase() !== clean) continue;
      if (s.quote.source === 'mt5') return s;
      fallback = s;
    }
    return fallback;
  }

  getBacktestBars(symbol: string, rawTf: string = 'M1'): {
    symbol: string;
    source: QuoteSource;
    bars: LiveBar[];
  } | null {
    const store = this.findPreferredHistoryStoreCI(symbol);
    if (!store) return null;
    const tf = (LIVE_TIMEFRAMES.includes(rawTf.toUpperCase() as LiveTimeframe) ? rawTf.toUpperCase() : 'M1') as LiveTimeframe;
    const bars = this.buildBackfilledBars(store, tf);
    if (bars.length === 0) return null;
    return { symbol: store.quote.symbol, source: store.quote.source, bars };
  }

  getBacktestBounds(symbol: string, rawTf: string = 'M1'): {
    symbol: string;
    source: QuoteSource;
    dateFrom: string;
    dateTo: string;
    candleCount: number;
  } | null {
    const res = this.getBacktestBars(symbol, rawTf);
    if (!res || res.bars.length === 0) return null;
    return {
      symbol: res.symbol,
      source: res.source,
      dateFrom: new Date(res.bars[0].time * 1000).toISOString(),
      dateTo: new Date(res.bars[res.bars.length - 1].time * 1000).toISOString(),
      candleCount: res.bars.length,
    };
  }

  getReplayData(symbol: string, rawTf: string = 'M1'): {
    found: boolean;
    summary: LiveHistorySummary | null;
    timeframe: LiveTimeframe;
    bars: LiveBar[];
    ticks: RecordedLiveTick[];
  } {
    const tf = (LIVE_TIMEFRAMES.includes(rawTf.toUpperCase() as LiveTimeframe) ? rawTf.toUpperCase() : 'M1') as LiveTimeframe;
    const store = this.findPreferredHistoryStoreCI(symbol);
    if (!store) {
      return { found: false, summary: null, timeframe: tf, bars: [], ticks: [] };
    }
    const mergedBars = this.buildBackfilledBars(store, tf);
    return {
      found: true,
      summary: this.buildHistorySummary(store, Date.now()),
      timeframe: tf,
      bars: mergedBars,
      ticks: store.tickLog.slice(-MAX_RECORDED_TICKS),
    };
  }

  listSymbols() {
    const now = Date.now();
    const cutoff = now - 5000;
    const items = Array.from(this.symbols.values()).map((s) => {
      const recentCount = pruneTimestamps(s.recentTickTimestamps, cutoff);
      return {
        symbol: s.quote.symbol,
        quote: s.quote,
        connected: now - s.quote.receivedAt <= CONNECTED_THRESHOLD_MS,
        ticksPerSec: Number((recentCount / 5).toFixed(1)),
        barCounts: LIVE_TIMEFRAMES.reduce((acc, tf) => {
          acc[tf] = s.bars[tf].length;
          return acc;
        }, {} as Record<LiveTimeframe, number>),
      };
    });
    return {
      symbols: items,
      terminal: this.terminalMeta,
      simulatorRunning: Boolean(this.simTimer),
      simulatorSymbol: this.simSymbol,
      catalogCount: this.catalog.size,
      catalogUpdatedAt: this.catalogUpdatedAt,
      syncPending: this.syncCatalogRequested,
      activeSubscriptions: [...this.activeSubscriptions],
    };
  }

  startSimulator(opts?: { symbol?: string; basePrice?: number; spreadPoints?: number; intervalMs?: number }) {
    this.stopSimulator();
    const symbol = (opts?.symbol || 'BTCUSDc').trim();
    const basePrice = Number.isFinite(Number(opts?.basePrice)) && Number(opts?.basePrice) > 0
      ? Number(opts?.basePrice)
      : 46811.41;
    const digits = defaultDigitsForSymbol(symbol);
    const pointSize = Math.pow(10, -digits);
    const spreadPoints = Number.isFinite(Number(opts?.spreadPoints)) && Number(opts?.spreadPoints) >= 0
      ? Math.round(Number(opts?.spreadPoints))
      : 640;
    const intervalMs = Math.max(100, Math.min(1000, Number(opts?.intervalMs) || 250));

    this.simSymbol = symbol;
    this.simBid = basePrice;
    this.simPointSize = pointSize;
    this.simDigits = digits;
    this.simSpreadPrice = spreadPoints * pointSize;

    // Seed 180 realistic M1 bars (and derived M5/M15/H1) only if symbol has no bars yet
    const existing = this.symbols.get(symbol);
    if (!existing || existing.bars.M1.length === 0) {
      const nowMinSec = Math.floor(Date.now() / 60_000) * 60;
      const m1Bars: LiveBar[] = [];
      let p = basePrice - 80;
      for (let i = 180; i >= 1; i--) {
        const t = nowMinSec - i * 60;
        const delta = (Math.random() - 0.48) * 18;
        const o = p;
        const c = Number((o + delta).toFixed(digits));
        const h = Number((Math.max(o, c) + Math.random() * 10).toFixed(digits));
        const l = Number((Math.min(o, c) - Math.random() * 10).toFixed(digits));
        p = c;
        m1Bars.push({ time: t, open: o, high: h, low: l, close: c, volume: Math.floor(Math.random() * 40) + 10 });
      }
      this.simBid = p;
      this.seedBars(symbol, 'M1', m1Bars, {
        digits,
        pointSize,
        contractSize: 0.01,
        spreadPoints,
        source: 'simulator',
      });
      // Aggregate higher TFs from seeded M1 bars
      for (const tf of ['M5', 'M15', 'M30', 'H1', 'H4', 'D1'] as LiveTimeframe[]) {
        const tfSec = TIMEFRAME_SECONDS[tf];
        const buckets = new Map<number, LiveBar>();
        for (const b of m1Bars) {
          const k = Math.floor(b.time / tfSec) * tfSec;
          const ex = buckets.get(k);
          if (!ex) {
            buckets.set(k, { time: k, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume });
          } else {
            ex.high = Math.max(ex.high, b.high);
            ex.low = Math.min(ex.low, b.low);
            ex.close = b.close;
            ex.volume += b.volume;
          }
        }
        this.seedBars(symbol, tf, Array.from(buckets.values()), {
          digits,
          pointSize,
          contractSize: 0.01,
          spreadPoints,
          source: 'simulator',
        });
      }
    } else {
      this.simBid = existing.quote.bid || basePrice;
    }

    const emitSimTick = () => {
      const jitter = (Math.random() - 0.5) * (this.simBid * 0.00018);
      this.simBid = Number(Math.max(1, this.simBid + jitter).toFixed(this.simDigits));
      const ask = Number((this.simBid + this.simSpreadPrice).toFixed(this.simDigits));
      this.ingestTick({
        symbol,
        bid: this.simBid,
        ask,
        spreadPoints,
        pointSize: this.simPointSize,
        digits: this.simDigits,
        contractSize: defaultContractSizeForSymbol(symbol),
        currencyProfit: 'USD',
        volume: 1,
        timeMs: Date.now(),
        broker: 'Simulator (Test Feed)',
        accountCurrency: 'IDC',
        leverage: 200,
        source: 'simulator',
      });
    };

    emitSimTick();
    this.simTimer = setInterval(emitSimTick, intervalMs);
    return { running: true, symbol, spreadPoints, intervalMs };
  }

  stopSimulator() {
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
    this.simSymbol = null;
    return { running: false };
  }
}

export const liveQuoteHub = new LiveQuoteHub();
