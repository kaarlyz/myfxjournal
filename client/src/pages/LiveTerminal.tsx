import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ChevronLeft,
  Radio,
  Settings2,
  X,
  Copy,
  Check,
  Play,
  Square,
  ShieldCheck,
  BarChart3,
  BookOpen,
  PlayCircle,
  PenTool,
  Database,
  Sparkles,
  MousePointer2,
  Crosshair,
  Minus,
  SplitSquareVertical,
  TrendingUp,
  Type,
  Binary,
  Ruler,
  ArrowUpRight,
  ArrowDownRight,
  Lock,
  Unlock,
  Trash2,
  Eraser,
  History,
  Pause,
  RotateCcw,
  ChevronRight,
  Download,
  Volume2,
  VolumeX,
  Save,
  ShieldAlert,
  MoreHorizontal,
  ReceiptText,
  Bot,
  CandlestickChart as CandleIcon,
} from 'lucide-react';
import { apiFetch, apiUrl } from '../utils/api';
import {
  BACKDROP_VARIANTS,
  MICRO_SPRING,
  MODAL_VARIANTS,
  REPLAY_BAR_VARIANTS,
} from '../utils/motionPresets';
import {
  RealMt5ControlModal,
  type Mt5TradeStatus,
} from '../components/live/RealMt5ControlModal';
import {
  CandlestickChart,
  CandlestickChartHandle,
  ChartCandle,
  ChartIndicators,
  ChartOverlayLine,
  DrawingItem,
  PlannedOrderPreview,
} from '../components/backtest/TradingViewChart';
import { DrawingToolbar, DrawingTool } from '../components/backtest/DrawingToolbar';
import { MobileDrawingRail } from '../components/backtest/MobileDrawingRail';
import { MobileDockedOrderBar } from '../components/backtest/MobileDockedOrderBar';
import { loadSavedFibTemplate } from '../components/backtest/chartDrawingOverlay';
import { OrderPanel, type OrderPanelHandle } from '../components/backtest/OrderPanel';
import { AiReplayCopilot, type AiCopilotSignal } from '../components/backtest/AiReplayCopilot';
import { BotStrategyPanel, type ActiveBotStrategy } from '../components/backtest/BotStrategyPanel';
import {
  DEFAULT_POLA_N_CONFIG,
  PolaNConfig,
  PolaNState,
  armPolaNOrders,
  buildPolaNOverlayLines,
  cancelPolaNPending,
  calcPolaNLot,
  checkNarrowerSwingInsideBox,
  closePolaNPositionManual,
  computePolaNMetrics,
  createInitialPolaNState,
  detectPolaNBox,
  getPolaNSymbolPreset,
  stepPolaNBar,
  stepPolaNTick,
  toTimeMs,
} from '../components/backtest/polaNEngine';
import {
  DEFAULT_TIMED_WINDOW_CONFIG,
  TimedWindowConfig,
  TimedWindowState,
  buildTimedWindowOverlayLines,
  closeTimedWindowPositionManual,
  computeTimedEmaSnapshot,
  computeTimedWindowMetrics,
  createInitialTimedWindowState,
  openTimedWindowManual,
  stepTimedWindowTick,
} from '../components/backtest/timedWindowEngine';
import { QuickTradePill } from '../components/backtest/QuickTradePill';
import { buildSyntheticCandlePath } from '../components/backtest/microTickHelper';
import { TradeNotificationToast, type TradeToastItem } from '../components/backtest/TradeNotificationToast';
import {
  isTradeSoundEnabled,
  setTradeSoundEnabled,
  playTradeSound,
  unlockTradeAudio,
} from '../utils/tradeSounds';
import { normalizeMcpDrawingType } from '../utils/aiChartAgent';
import {
  PendingOrderRecord,
  OrderExecutionType,
  OrderDirection,
  deconstructOrderType,
  getEffectiveOrderType,
  validateOrderPrices,
} from '../components/backtest/OrderTypes';
import {
  BacktestTradeRecord,
  TradeSide,
  calculateAdaptiveOffsets,
  calculatePositionSize,
  calculateRR,
  calculateTPFromRR,
  getSymbolContractSize,
} from '../shared/backtestEngine';
import { BrokerSymbolPicker } from '../components/live/BrokerSymbolPicker';
import {
  LiveBacktestModal,
  LiveReplayBar,
  LiveReplayMode,
  LiveReplayTick,
  StartLiveBacktestPayload,
} from '../components/live/LiveBacktestModal';
import {
  DownloadProgressCard,
  HistoryProgressSnapshot,
  fmtBarsRate,
} from '../components/live/DownloadProgressCard';
import {
  DEFAULT_MARTINGALE_CONFIG,
  MartingaleConfig,
  MartingaleCycleRecord,
  MartingalePosition,
  MartingaleSide,
  MartingaleState,
  accountToIdr,
  accountToUsd,
  applySlippage,
  calcPositionMargin,
  calcPositionPnl,
  closeAllPositions,
  closeSideBasket,
  closeSinglePosition,
  computeLotForLayer,
  computeLotForPyramidStop,
  computeMetrics,
  computeStepPriceForNextLayer,
  createInitialMartingaleState,
  formatAccountNumber,
  getAccountSpec,
  openManualSeed,
  stepMartingaleTick,
} from '../components/backtest/martingaleEngine';

type LiveTimeframe = 'M1' | 'M5' | 'M15' | 'M30' | 'H1' | 'H4' | 'D1';
const TIMEFRAMES: LiveTimeframe[] = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'];

interface LiveQuote {
  symbol: string;
  bid: number;
  ask: number;
  spreadPoints: number;
  pointSize: number;
  digits: number;
  contractSize: number;
  tickSize?: number;
  tickValueProfit?: number;
  tickValueLoss?: number;
  marginPerLot?: number;
  swapLong?: number;
  swapShort?: number;
  minLot?: number;
  lotStep?: number;
  maxBrokerLot?: number;
  accountCurrency?: string;
  leverage?: number;
  stopOutLevelPct?: number;
  currencyProfit: string;
  pingMs?: number | null;
  eaPushMs?: number | null;
  volume: number;
  timeMs: number;
  receivedAt: number;
  source: 'mt5' | 'simulator';
}

interface LiveBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface SymbolEntry {
  symbol: string;
  quote: LiveQuote;
  connected: boolean;
  ticksPerSec: number;
}

interface TerminalMeta {
  broker: string | null;
  server: string | null;
  accountCurrency: string | null;
  leverage: number | null;
  pingMs?: number | null;
  eaPushMs?: number | null;
  lastHeartbeatAt: number;
  source: 'mt5' | 'simulator';
}

type PendingExecInput =
  | { kind: 'OPEN'; side: MartingaleSide }
  | { kind: 'CLOSE_ALL' }
  | { kind: 'CLOSE_SIDE'; side: MartingaleSide }
  | { kind: 'CLOSE_ONE'; posId: string };

type PendingExecAction = PendingExecInput & {
  id: string;
  readyAtMs: number;
  requestedAtMs: number;
};

const LIVE_CONFIG_STORAGE_KEY = 'replayfx_live_terminal_cfg_v1';
const LIVE_LAST_SYMBOL_STORAGE_KEY = 'replayfx_live_terminal_last_symbol_v1';

function loadSavedLiveConfig(): MartingaleConfig {
  try {
    const raw = localStorage.getItem(LIVE_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_MARTINGALE_CONFIG;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_MARTINGALE_CONFIG;
    return { ...DEFAULT_MARTINGALE_CONFIG, ...parsed, brokerSpec: null };
  } catch {
    return DEFAULT_MARTINGALE_CONFIG;
  }
}

function loadLastSymbol(): string {
  try {
    return (localStorage.getItem(LIVE_LAST_SYMBOL_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

function saveLastSymbol(sym: string) {
  try {
    if (sym.trim()) localStorage.setItem(LIVE_LAST_SYMBOL_STORAGE_KEY, sym.trim());
  } catch {
    // ignore storage quota
  }
}

function areBrokerSpecsEqual(a: MartingaleConfig['brokerSpec'], b: MartingaleConfig['brokerSpec']): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.tickSize === b.tickSize &&
    a.tickValueProfit === b.tickValueProfit &&
    a.tickValueLoss === b.tickValueLoss &&
    a.marginPerLot === b.marginPerLot &&
    a.swapLong === b.swapLong &&
    a.swapShort === b.swapShort &&
    a.minLot === b.minLot &&
    a.lotStep === b.lotStep &&
    a.maxBrokerLot === b.maxBrokerLot &&
    a.stopOutLevelPct === b.stopOutLevelPct &&
    a.accountCurrency === b.accountCurrency &&
    a.contractSize === b.contractSize
  );
}

function hasConfigDiff(prev: MartingaleConfig, next: MartingaleConfig): boolean {
  return (
    prev.accountMode !== next.accountMode ||
    prev.spreadPoints !== next.spreadPoints ||
    prev.pointSize !== next.pointSize ||
    prev.leverage !== next.leverage ||
    prev.usdIdrBid !== next.usdIdrBid ||
    prev.usdIdrAsk !== next.usdIdrAsk ||
    !areBrokerSpecsEqual(prev.brokerSpec, next.brokerSpec)
  );
}

function buildBrokerSpecPatch(q: LiveQuote, prev: MartingaleConfig): Partial<MartingaleConfig> | null {
  if (q.source !== 'mt5') return null;
  const tvp = Number(q.tickValueProfit || 0);
  const tvl = Number(q.tickValueLoss || 0);
  const ts = Number(q.tickSize || q.pointSize || 0);
  const patch: Partial<MartingaleConfig> = {};
  if (q.accountCurrency === 'IDC') patch.accountMode = 'EXNESS_IDC';
  else if (q.accountCurrency === 'USC') patch.accountMode = 'EXNESS_USC';
  else if (q.accountCurrency === 'USD') patch.accountMode = 'STANDARD_USD';

  if (q.leverage && q.leverage > 0 && q.leverage !== prev.leverage) {
    patch.leverage = q.leverage;
  }

  if (tvp > 0 && tvl > 0 && ts > 0) {
    const cs = q.contractSize > 0 ? q.contractSize : 0.01;
    if ((q.accountCurrency === 'IDC' || prev.accountMode === 'EXNESS_IDC') && q.currencyProfit === 'USD') {
      const denom = ts * cs * Math.max(1, prev.idcPerIdr);
      if (denom > 0) {
        patch.usdIdrBid = Math.round(tvp / denom);
        patch.usdIdrAsk = Math.round(tvl / denom);
      }
    }
    patch.brokerSpec = {
      tickSize: ts,
      tickValueProfit: tvp,
      tickValueLoss: tvl,
      marginPerLot: Number(q.marginPerLot || 0),
      swapLong: Number(q.swapLong || 0),
      swapShort: Number(q.swapShort || 0),
      minLot: Number(q.minLot || 0.01),
      lotStep: Number(q.lotStep || 0.01),
      maxBrokerLot: Number(q.maxBrokerLot || 200),
      stopOutLevelPct: Number(q.stopOutLevelPct || 0),
      accountCurrency: q.accountCurrency || 'IDC',
      contractSize: cs,
    };
  }
  return patch;
}

function toChartCandle(b: LiveBar): ChartCandle {
  return {
    time: b.time,
    open: b.open,
    high: b.high,
    low: b.low,
    close: b.close,
    tickVolume: b.volume,
  };
}

export default function LiveTerminal() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const resumedSessionParamRef = useRef<string | null>(null);

  // Feed & symbol catalog state
  const [symbols, setSymbols] = useState<SymbolEntry[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('');
  const [catalogCount, setCatalogCount] = useState<number>(0);
  const [catalogUpdatedAt, setCatalogUpdatedAt] = useState<number | null>(null);
  const [catalogSyncSignal, setCatalogSyncSignal] = useState<number>(0);
  const [awaitingBars, setAwaitingBars] = useState<boolean>(false);
  const [timeframe, setTimeframe] = useState<LiveTimeframe>('M1');
  const [terminalMeta, setTerminalMeta] = useState<TerminalMeta | null>(null);
  const [liveQuote, setLiveQuote] = useState<LiveQuote | null>(null);
  const [candles, setCandles] = useState<ChartCandle[]>([]);
  const [streamStatus, setStreamStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [streamTransport, setStreamTransport] = useState<'SSE' | 'HTTP/2'>('SSE');
  const [simulatorRunning, setSimulatorRunning] = useState<boolean>(false);
  const [useBrokerSpread, setUseBrokerSpread] = useState<boolean>(true);
  const [tickAgeMs, setTickAgeMs] = useState<number>(0);
  const [followLive, setFollowLive] = useState<boolean>(true);

  // Reused Chart Replay UI state (TradingViewChart + DrawingToolbar + OrderPanel + AiReplayCopilot)
  const [mobileNav, setMobileNav] = useState<'chart' | 'order' | 'bot' | 'ai'>('chart');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [mobileLot, setMobileLot] = useState<number>(() => {
    const base = loadSavedLiveConfig().baseLot;
    return base && base > 0 ? Math.round(base * 100) / 100 : 0.01;
  });
  // Persistent LEFT drawing rail defaults OPEN on desktop; mobile uses collapsible 32px glass MobileDrawingRail
  const [showDrawingTools, setShowDrawingTools] = useState<boolean>(true);
  const [isAiCopilotOpen, setIsAiCopilotOpen] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(isTradeSoundEnabled);
  const [mcpEnabled, setMcpEnabled] = useState<boolean>(true);
  const [mcpStatus, setMcpStatus] = useState<{
    chartConnected: boolean;
    mcpActiveRecently: boolean;
    pendingCount: number;
    mcpScriptPath?: string;
    recentCommands?: Array<{ id: string; type: string; status: string; source: string }>;
  } | null>(null);
  const [isSavingLiveBacktest, setIsSavingLiveBacktest] = useState<boolean>(false);
  const [savedLiveBacktestSessionId, setSavedLiveBacktestSessionId] = useState<string | null>(null);
  const savedLiveBacktestSessionPromiseRef = useRef<Promise<string | null> | null>(null);
  const savedLiveBacktestSessionNameRef = useRef<string | null>(null);
  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  const [drawings, setDrawings] = useState<DrawingItem[]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [lockRR, setLockRR] = useState<boolean>(false);
  const [indicators, setIndicators] = useState<ChartIndicators>({
    sma20: false,
    sma50: false,
    sma200: false,
  });
  const [riskPercent, setRiskPercent] = useState<number>(1.0);
  const [tradeSide, setTradeSide] = useState<TradeSide>('LONG');
  const [plannedTrade, setPlannedTrade] = useState<PlannedOrderPreview | null>(null);
  const [isVisualOrderActive, setIsVisualOrderActive] = useState<boolean>(false);
  const isVisualOrderActiveRef = useRef<boolean>(false);
  const [controlledEntryPrice, setControlledEntryPrice] = useState<number | null>(null);
  const [controlledSlPrice, setControlledSlPrice] = useState<number | null>(null);
  const [controlledTpPrice, setControlledTpPrice] = useState<number | null>(null);
  const [orderTypeOverride, setOrderTypeOverride] = useState<OrderExecutionType | undefined>(undefined);
  const [pendingOrders, setPendingOrders] = useState<PendingOrderRecord[]>([]);
  const [positionSlTp, setPositionSlTp] = useState<Record<string, { slPrice: number | null; tpPrice: number | null }>>({});
  const [toast, setToast] = useState<TradeToastItem | null>(null);

  // Modal & SQLite persistence state
  const [showSetupModal, setShowSetupModal] = useState<boolean>(false);
  const [showBacktestModal, setShowBacktestModal] = useState<boolean>(false);
  const [isReplayActive, setIsReplayActive] = useState<boolean>(false);
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 5 | 10 | 25>(1);
  const [replayMode, setReplayMode] = useState<LiveReplayMode>('bar');
  const [replayPlaybackStyle, setReplayPlaybackStyle] = useState<'tick' | 'bar'>('tick');
  const [replaySource, setReplaySource] = useState<'mt5' | 'simulator'>('mt5');
  const [replaySymbol, setReplaySymbol] = useState<string>('');
  const [replayTimeframe, setReplayTimeframe] = useState<LiveTimeframe>('M1');
  const [replaySwitchingTf, setReplaySwitchingTf] = useState<boolean>(false);
  const [replayCursor, setReplayCursor] = useState<number>(0);
  const [replayTotal, setReplayTotal] = useState<number>(0);
  const [replayCurrentTimeMs, setReplayCurrentTimeMs] = useState<number>(0);
  const [replayEndTimeMs, setReplayEndTimeMs] = useState<number>(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [totalBrokerBars, setTotalBrokerBars] = useState<number>(0);
  const [hasMoreOlder, setHasMoreOlder] = useState<boolean>(false);
  const [loadingOlder, setLoadingOlder] = useState<boolean>(false);
  const [edgeReachedNotice, setEdgeReachedNotice] = useState<{
    oldestTime: number;
    loadedBars: number;
    brokerTotalBars: number | null;
    remaining: number;
  } | null>(null);
  const [historyProgress, setHistoryProgress] = useState<HistoryProgressSnapshot | null>(null);
  const [allHistoryProgress, setAllHistoryProgress] = useState<Record<string, HistoryProgressSnapshot>>({});
  const [hideDownloadCard, setHideDownloadCard] = useState<boolean>(false);
  const [pendingExecCount, setPendingExecCount] = useState<number>(0);
  const [dbAccountId, setDbAccountId] = useState<string | null>(null);
  const [dbAccountName, setDbAccountName] = useState<string | null>(null);
  const [dbHydrated, setDbHydrated] = useState<boolean>(false);
  const [isSyncingDashboard, setIsSyncingDashboard] = useState<boolean>(false);
  const [execMode, setExecMode] = useState<'PAPER' | 'REAL_MT5'>('PAPER');
  const [showRealMt5Modal, setShowRealMt5Modal] = useState<boolean>(false);
  const [mt5Status, setMt5Status] = useState<Mt5TradeStatus | null>(null);
  const [realGridRunning, setRealGridRunning] = useState<boolean>(false);
  const [realPolaNRunning, setRealPolaNRunning] = useState<boolean>(false);

  const [config, setConfig] = useState<MartingaleConfig>(loadSavedLiveConfig);
  const [simState, setSimState] = useState<MartingaleState>(() =>
    createInitialMartingaleState(loadSavedLiveConfig()),
  );
  const simStateRef = useRef<MartingaleState>(simState);
  simStateRef.current = simState;
  const [activeBotStrategy, setActiveBotStrategy] = useState<ActiveBotStrategy>(() => {
    try {
      const saved = localStorage.getItem('replayfx_bot_strategy_v1');
      return saved === 'POLA_N' || saved === 'GRID' || saved === 'TIMED' ? saved : 'GRID';
    } catch {
      return 'GRID';
    }
  });
  const [timedConfig, setTimedConfig] = useState<TimedWindowConfig>(() => {
    try {
      const raw = localStorage.getItem('replayfx_timed_cfg_v1');
      if (raw) return { ...DEFAULT_TIMED_WINDOW_CONFIG, ...JSON.parse(raw) };
    } catch {}
    return { ...DEFAULT_TIMED_WINDOW_CONFIG };
  });
  const timedConfigRef = useRef<TimedWindowConfig>(timedConfig);
  timedConfigRef.current = timedConfig;
  const [timedState, setTimedState] = useState<TimedWindowState>(() => createInitialTimedWindowState());
  const timedStateRef = useRef<TimedWindowState>(timedState);
  timedStateRef.current = timedState;
  useEffect(() => {
    try {
      if (!isReplayActive) localStorage.setItem('replayfx_timed_cfg_v1', JSON.stringify(timedConfig));
    } catch {}
  }, [timedConfig, isReplayActive]);
  const [aiStrategyHint, setAiStrategyHint] = useState<'ALL' | 'POLA_N' | undefined>(undefined);
  const [polaNConfig, setPolaNConfig] = useState<PolaNConfig>(() => {
    try {
      const raw = localStorage.getItem('replayfx_polan_cfg_v1');
      if (raw) return { ...DEFAULT_POLA_N_CONFIG, ...JSON.parse(raw) };
    } catch {}
    return DEFAULT_POLA_N_CONFIG;
  });
  const [polaNState, setPolaNState] = useState<PolaNState>(createInitialPolaNState);
  useEffect(() => {
    try {
      if (!isReplayActive) localStorage.setItem('replayfx_bot_strategy_v1', activeBotStrategy);
    } catch {}
  }, [activeBotStrategy, isReplayActive]);
  useEffect(() => {
    try {
      if (!isReplayActive) localStorage.setItem('replayfx_polan_cfg_v1', JSON.stringify(polaNConfig));
    } catch {}
  }, [polaNConfig, isReplayActive]);
  useEffect(() => {
    if (isReplayActive || !selectedSymbol || polaNSymbolRef.current !== selectedSymbol) return;
    try {
      localStorage.setItem(`replayfx_polan_state_v1:${selectedSymbol}`, JSON.stringify(polaNState));
    } catch {}
  }, [polaNState, selectedSymbol, isReplayActive]);
  const polaNConfigRef = useRef<PolaNConfig>(polaNConfig);
  polaNConfigRef.current = polaNConfig;
  const polaNStateRef = useRef<PolaNState>(polaNState);
  polaNStateRef.current = polaNState;
  const candlesRef = useRef<ChartCandle[]>([]);
  candlesRef.current = candles;
  const polaNLastBarMsRef = useRef<number | null>(null);
  const polaNSymbolRef = useRef<string>('');

  // Refs
  const chartAreaRef = useRef<HTMLDivElement | null>(null);
  const editingPendingOrderIdRef = useRef<string | null>(null);
  const originalPendingOrderRef = useRef<PendingOrderRecord | null>(null);
  const orderPanelRef = useRef<OrderPanelHandle | null>(null);
  const configRef = useRef<MartingaleConfig>(config);
  const useBrokerSpreadRef = useRef<boolean>(useBrokerSpread);
  const liveQuoteRef = useRef<LiveQuote | null>(null);
  const barsRef = useRef<LiveBar[]>([]);
  const lastReceivedAtRef = useRef<number>(0);
  const lastServerReceivedAtRef = useRef<number>(0);
  const pendingOrdersRef = useRef<PendingOrderRecord[]>([]);
  const positionSlTpRef = useRef<Record<string, { slPrice: number | null; tpPrice: number | null }>>({});
  const pendingExecsRef = useRef<PendingExecAction[]>([]);
  const pendingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pendingSeqRef = useRef<number>(1);
  const posSeqRef = useRef<number>(1);
  const drawingsSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncedPosMapRef = useRef<Map<string, { pos: MartingalePosition; dbId: string; symbol: string }>>(new Map());
  const hydratedSymbolRef = useRef<string>('');
  const lastSyncedHistTopIdRef = useRef<string | null>(null);
  const lastToastedHistIdRef = useRef<string | null | undefined>(undefined);
  const drawingsRef = useRef<DrawingItem[]>([]);
  drawingsRef.current = drawings;
  const skipDbDiffRef = useRef<boolean>(false);
  const lastSnapshotPushRef = useRef<number>(0);
  const lastQuoteSourceRef = useRef<'mt5' | 'simulator' | null>(null);
  const loadingOlderRef = useRef<boolean>(false);
  const lastPullReqRef = useRef<number>(0);
  const autoPulledEdgeRef = useRef<Record<string, boolean>>({});
  const allHistoryProgressRef = useRef<Record<string, HistoryProgressSnapshot>>({});
  allHistoryProgressRef.current = allHistoryProgress;
  const hasMoreOlderRef = useRef<boolean>(false);
  hasMoreOlderRef.current = hasMoreOlder;
  const execModeRef = useRef<'PAPER' | 'REAL_MT5'>('PAPER');
  execModeRef.current = execMode;
  const mt5StatusRef = useRef<Mt5TradeStatus | null>(null);
  mt5StatusRef.current = mt5Status;
  const realGridRunningRef = useRef<boolean>(false);
  realGridRunningRef.current = realGridRunning;
  const realPolaNRunningRef = useRef<boolean>(false);
  realPolaNRunningRef.current = realPolaNRunning;
  const realGridLastActionAtRef = useRef<number>(0);
  const realGridCooldownUntilRef = useRef<number>(0);
  const realPolaNLastActionAtRef = useRef<number>(0);
  const chartHandleRef = useRef<CandlestickChartHandle | null>(null);
  const replayChartCandlesRef = useRef<ChartCandle[]>([]);
  const replayBuiltBarsRef = useRef<LiveBar[]>([]);
  const replayBuiltBarsCursorRef = useRef<number>(-1);
  const replayLastUiFlushRef = useRef<number>(0);
  const replayLastCandlesFlushMsRef = useRef<number>(0);
  const realPolaNArmedBoxKeyRef = useRef<string>('');
  const realPolaNPlacedAtBarRef = useRef<Record<number, number>>({});
  const realToastedCmdIdsRef = useRef<Set<string>>(new Set());
  const realSeedCmdsPrimedRef = useRef<boolean>(false);
  const isReplayActiveRef = useRef<boolean>(false);
  const replayCursorRef = useRef<number>(0);
  const replayModeRef = useRef<LiveReplayMode>('bar');
  const replayPlaybackStyleRef = useRef<'tick' | 'bar'>('tick');
  const replayMicroIdxRef = useRef<number>(0);
  const replayMicroPathRef = useRef<number[]>([]);
  const replayMicroBarIdxRef = useRef<number>(-1);
  const replaySymbolRef = useRef<string>('');
  const replayTimeframeRef = useRef<LiveTimeframe>('M1');
  const replayCurrentTimeMsRef = useRef<number>(0);
  const replayTfAbortRef = useRef<AbortController | null>(null);
  const replaySourceRef = useRef<'mt5' | 'simulator'>('mt5');
  const replayBarsRef = useRef<LiveReplayBar[]>([]);
  const replayTicksRef = useRef<LiveReplayTick[]>([]);
  const replayMetaRef = useRef<{ digits: number; pointSize: number; contractSize: number; spreadPoints: number }>({
    digits: 2,
    pointSize: 0.01,
    contractSize: 0.01,
    spreadPoints: 640,
  });
  const liveSnapshotRef = useRef<{
    selectedSymbol: string;
    timeframe: LiveTimeframe;
    simState: MartingaleState;
    pendingOrders: PendingOrderRecord[];
    positionSlTp: Record<string, { slPrice: number | null; tpPrice: number | null }>;
    bars: LiveBar[];
    candles: ChartCandle[];
    liveQuote: LiveQuote | null;
    followLive: boolean;
    brokerSpec: MartingaleConfig['brokerSpec'];
    polaNState: PolaNState;
    polaNLastBarMs: number | null;
    timedState: TimedWindowState;
    activeBotStrategy: ActiveBotStrategy;
    accountMode: MartingaleConfig['accountMode'];
    initialBalanceIdr: number;
    initialBalanceUsd: number;
    spreadPoints: number;
    pointSize: number;
  } | null>(null);

  isReplayActiveRef.current = isReplayActive;
  replayCursorRef.current = replayCursor;
  replayModeRef.current = replayMode;
  replayPlaybackStyleRef.current = replayPlaybackStyle;
  replaySymbolRef.current = replaySymbol;
  replayTimeframeRef.current = replayTimeframe;
  replayCurrentTimeMsRef.current = replayCurrentTimeMs;
  replaySourceRef.current = replaySource;

  configRef.current = config;
  useBrokerSpreadRef.current = useBrokerSpread;

  const pushToast = useCallback((item: Omit<TradeToastItem, 'id'>) => {
    setToast({ ...item, id: `tst_${Date.now()}_${Math.floor(Math.random() * 1000)}` });
  }, []);

  // Persist user settings (excluding transient live brokerSpec)
  const persistableConfigJson = useMemo(() => {
    const { brokerSpec: _ignored, ...rest } = config;
    return JSON.stringify(rest);
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(LIVE_CONFIG_STORAGE_KEY, persistableConfigJson);
    } catch {
      // ignore storage quota
    }
  }, [persistableConfigJson]);

  // Clean up timers on unmount
  useEffect(() => {
    const timers = pendingTimersRef.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      if (drawingsSaveTimerRef.current) clearTimeout(drawingsSaveTimerRef.current);
    };
  }, []);

  // Single 1s interval for age telemetry
  useEffect(() => {
    const timer = setInterval(() => {
      if (lastReceivedAtRef.current > 0) {
        setTickAgeMs(Math.max(0, Date.now() - lastReceivedAtRef.current));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Escape & drawing shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showSetupModal) {
          setShowSetupModal(false);
          return;
        }
        setActiveTool('cursor');
        setSelectedDrawingId(null);
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      if (showSetupModal) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDrawingId) {
        e.preventDefault();
        handleDrawingsChange(drawings.filter((d) => d.id !== selectedDrawingId));
        setSelectedDrawingId(null);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const map: Record<string, DrawingTool> = {
          c: 'crosshair',
          h: 'hline',
          v: 'vline',
          t: 'trendline',
          r: 'rect',
          x: 'text',
          f: 'fibonacci',
          m: 'measure',
          l: 'long_position',
          s: 'short_position',
        };
        const mapped = map[e.key.toLowerCase()];
        if (mapped) setActiveTool(mapped);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDrawingId, showSetupModal, drawings]);

  // ── Persisted Drawings (SQLite per symbol, explicit save only) ──
  useEffect(() => {
    const sym = selectedSymbol.trim().toUpperCase();
    if (!sym) {
      setDrawings([]);
      return;
    }
    let cancelled = false;
    setSelectedDrawingId(null);
    apiFetch(apiUrl(`/live-terminal/drawings/${encodeURIComponent(sym)}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled) return;
        setDrawings(Array.isArray(json?.drawings) ? json.drawings : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedSymbol]);

  const handleDrawingsChange = useCallback(
    (next: DrawingItem[]) => {
      setDrawings(next);
      const sym = selectedSymbol.trim().toUpperCase();
      if (!sym) return;
      if (drawingsSaveTimerRef.current) clearTimeout(drawingsSaveTimerRef.current);
      drawingsSaveTimerRef.current = setTimeout(() => {
        void apiFetch(apiUrl(`/live-terminal/drawings/${encodeURIComponent(sym)}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ drawings: next }),
        }).catch(() => {});
      }, 300);
    },
    [selectedSymbol],
  );

  // ── SQLite Forward-Test Account Hydration & Diff-Sync ──
  const hydrateAccountFromDb = useCallback(async (accMode: MartingaleConfig['accountMode'], symbolFilter?: string) => {
    if (isReplayActiveRef.current) return;
    const cleanSym = (symbolFilter || '').trim();
    const cfg = configRef.current;
    const spec = getAccountSpec({ ...cfg, accountMode: accMode });
    try {
      const ensureRes = await apiFetch(apiUrl('/live-terminal/account/ensure'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currency: spec.unit,
          initialBalance: spec.initialBalance,
          centMultiplier: accMode === 'EXNESS_IDC' ? cfg.idcPerIdr : accMode === 'EXNESS_USC' ? 100 : 1,
          broker: 'Exness',
          leverage: `1:${cfg.leverage}`,
          name: `Live Forward Test (${spec.unit})`,
        }),
      });
      if (!ensureRes.ok) return;
      const ensured = await ensureRes.json();
      const account = ensured?.account;
      if (!account?.id) return;

      setDbAccountId(account.id);
      setDbAccountName(account.name || null);

      const stRes = await apiFetch(apiUrl(`/live-terminal/state?accountId=${encodeURIComponent(account.id)}`));
      if (!stRes.ok) return;
      const stJson = await stRes.json();
      const openRows: any[] = Array.isArray(stJson.openTrades) ? stJson.openTrades : [];
      const closedRows: any[] = Array.isArray(stJson.closedTrades) ? stJson.closedTrades : [];

      const relevantOpen = cleanSym
        ? openRows.filter((r) => String(r.symbol).toLowerCase() === cleanSym.toLowerCase())
        : [];

      const slTpHydrated: Record<string, { slPrice: number | null; tpPrice: number | null }> = {};
      const hydratedPositions: MartingalePosition[] = relevantOpen.map((r, idx) => {
        let layer = idx + 1;
        let marginAccount = 0;
        let entryKind: MartingalePosition['entryKind'] = undefined;
        try {
          const parsed = r.notes ? JSON.parse(r.notes) : null;
          if (parsed?.layer) layer = Number(parsed.layer);
          if (parsed?.marginAccount) marginAccount = Number(parsed.marginAccount);
          if (parsed?.entryKind === 'SEED' || parsed?.entryKind === 'GRID' || parsed?.entryKind === 'STOP' || parsed?.entryKind === 'MANUAL') {
            entryKind = parsed.entryKind;
          }
        } catch {
          // plain text note
        }
        if (marginAccount <= 0) {
          marginAccount = calcPositionMargin(Number(r.entryPrice), Number(r.lot), configRef.current);
        }
        const id = String(r.positionId || `lt_${r.id}`);
        if (r.stopLoss || r.takeProfit) {
          slTpHydrated[id] = {
            slPrice: r.stopLoss ? Number(r.stopLoss) : null,
            tpPrice: r.takeProfit ? Number(r.takeProfit) : null,
          };
        }
        return {
          id,
          side: String(r.side).toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
          layer,
          lot: Number(r.lot),
          openPrice: Number(r.entryPrice),
          openTime: new Date(r.openTime).toISOString(),
          marginAccount,
          entryKind,
        };
      });

      const hydratedHistory: MartingaleCycleRecord[] = closedRows.slice(0, 200).map((r) => {
        const profit = Number(r.profit || 0);
        return {
          id: `db_${r.id}`,
          side: String(r.side).toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
          layers: 1,
          totalLot: Number(r.lot || 0),
          avgEntry: Number(r.entryPrice || 0),
          exitPrice: Number(r.closePrice || r.entryPrice || 0),
          openTime: new Date(r.openTime).toISOString(),
          closeTime: new Date(r.closeTime || r.openTime).toISOString(),
          pnlAccount: profit,
          pnlIdr: accountToIdr(profit, configRef.current),
          pnlUsd: accountToUsd(profit, configRef.current),
          maxDrawdownAccount: Math.min(0, profit),
          reason: String(r.notes || '').includes('SL')
            ? 'SL'
            : String(r.notes || '').includes('TP')
              ? 'TP'
              : String(r.notes || '').includes('STOP_OUT')
                ? 'STOP_OUT'
                : String(r.notes || '').includes('DD_STOP')
                  ? 'DD_STOP'
                  : 'MANUAL',
        };
      });

      const nextMap = new Map<string, { pos: MartingalePosition; dbId: string; symbol: string }>();
      for (const p of hydratedPositions) {
        nextMap.set(p.id, { pos: p, dbId: p.id, symbol: cleanSym });
      }
      lastSyncedPosMapRef.current = nextMap;
      hydratedSymbolRef.current = cleanSym;
      lastSyncedHistTopIdRef.current = hydratedHistory[0]?.id ?? null;
      lastToastedHistIdRef.current = hydratedHistory[0]?.id ?? null;
      skipDbDiffRef.current = true;
      positionSlTpRef.current = slTpHydrated;
      setPositionSlTp(slTpHydrated);

      setSimState((prev) => ({
        ...prev,
        balance: Number(account.currentBalance ?? spec.initialBalance),
        initialBalance: Number(account.initialBalance ?? spec.initialBalance),
        peakEquity: Math.max(Number(account.initialBalance ?? spec.initialBalance), Number(account.currentBalance ?? spec.initialBalance)),
        positions: hydratedPositions,
        history: hydratedHistory,
        statusNote: hydratedPositions.length > 0
          ? `DB Synced: ${hydratedPositions.length} posisi terbuka dipulihkan.`
          : `DB Synced (${account.name}) — siap live forward test.`,
      }));
      setDbHydrated(true);
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    void hydrateAccountFromDb(config.accountMode, selectedSymbol || undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.accountMode, selectedSymbol]);

  useEffect(() => {
    if (isReplayActiveRef.current) return;
    if (!dbAccountId || !dbHydrated || !hydratedSymbolRef.current) return;
    if (skipDbDiffRef.current) {
      skipDbDiffRef.current = false;
      return;
    }

    const prevMap = lastSyncedPosMapRef.current;
    const currentById = new Map<string, MartingalePosition>();
    for (const p of simState.positions) currentById.set(p.id, p);

    const activeSym = hydratedSymbolRef.current;
    const newlyOpened: Array<{ pos: MartingalePosition; dbId: string; symbol: string }> = [];
    const newlyClosed: Array<{ pos: MartingalePosition; dbId: string; symbol: string }> = [];

    for (const pos of simState.positions) {
      if (!prevMap.has(pos.id)) {
        const dbId = pos.id.startsWith('lt_')
          ? pos.id
          : `lt_${Date.now()}_${pos.id}_${Math.floor(Math.random() * 10000)}`;
        const entry = { pos, dbId, symbol: activeSym };
        prevMap.set(pos.id, entry);
        newlyOpened.push(entry);
      }
    }

    for (const [id, entry] of Array.from(prevMap.entries())) {
      if (!currentById.has(id)) {
        newlyClosed.push(entry);
        prevMap.delete(id);
      }
    }

    for (const item of newlyOpened) {
      const sltp = positionSlTpRef.current[item.pos.id];
      void apiFetch(apiUrl('/live-terminal/trade/open'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: dbAccountId,
          positionId: item.dbId,
          symbol: item.symbol,
          side: item.pos.side,
          lot: item.pos.lot,
          entryPrice: item.pos.openPrice,
          stopLoss: sltp?.slPrice ?? null,
          takeProfit: sltp?.tpPrice ?? null,
          openTime: item.pos.openTime,
          layer: item.pos.layer,
          marginAccount: item.pos.marginAccount,
          entryKind: item.pos.entryKind,
        }),
      }).catch(() => {});
    }

    if (newlyClosed.length > 0) {
      const m = computeMetrics(simState, configRef.current);
      const latestHist = simState.history[0];
      const closeReason = latestHist?.id !== lastSyncedHistTopIdRef.current ? latestHist?.reason || 'MANUAL' : 'MANUAL';
      lastSyncedHistTopIdRef.current = latestHist?.id ?? lastSyncedHistTopIdRef.current;

      const tradesPayload = newlyClosed.map((entry) => {
        const exitPrice = latestHist?.side === entry.pos.side && latestHist?.exitPrice > 0
          ? latestHist.exitPrice
          : (entry.pos.side === 'BUY' ? m.bid : m.ask) || entry.pos.openPrice;
        const pnl = calcPositionPnl(entry.pos.side, entry.pos.openPrice, exitPrice, entry.pos.lot, configRef.current);
        return {
          positionId: entry.dbId,
          symbol: entry.symbol,
          side: entry.pos.side,
          lot: entry.pos.lot,
          entryPrice: entry.pos.openPrice,
          openTime: entry.pos.openTime,
          layer: entry.pos.layer,
          closePrice: exitPrice,
          closeTime: simState.lastCandleTime || new Date().toISOString(),
          profit: pnl.pnlAccount,
          reason: closeReason,
        };
      });

      void apiFetch(apiUrl('/live-terminal/trade/close'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: dbAccountId,
          trades: tradesPayload,
          currentBalance: m.balance,
          currentEquity: m.equity,
          freeMargin: m.freeMargin,
        }),
      }).catch(() => {});
      lastSnapshotPushRef.current = Date.now();
    } else if (simState.positions.length > 0 && Date.now() - lastSnapshotPushRef.current >= 4000) {
      const m = computeMetrics(simState, configRef.current);
      lastSnapshotPushRef.current = Date.now();
      void apiFetch(apiUrl('/live-terminal/account/snapshot'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: dbAccountId,
          currentBalance: m.balance,
          currentEquity: m.equity,
          freeMargin: m.freeMargin,
          broker: terminalMeta?.broker || undefined,
          brokerServer: terminalMeta?.server || undefined,
          leverage: `1:${configRef.current.leverage}`,
        }),
      }).catch(() => {});
    }
  }, [simState, dbAccountId, dbHydrated, selectedSymbol, terminalMeta]);

  // ── Delayed Manual Execution Queue (Real Ping + Est. Matching Sim) ──
  const applyPendingAction = useCallback(
    (state: MartingaleState, action: PendingExecAction, cfg: MartingaleConfig): MartingaleState => {
      const waitMs = Math.max(0, Date.now() - action.requestedAtMs);
      if (action.kind === 'OPEN') {
        const next = openManualSeed(state, action.side, cfg, state.lastCandleTime ?? undefined);
        return { ...next, statusNote: `${next.statusNote} (delay ${waitMs}ms)` };
      }
      if (action.kind === 'CLOSE_ALL') {
        const next = closeAllPositions(state, cfg, 'MANUAL');
        return { ...next, statusNote: `${next.statusNote} (delay ${waitMs}ms)` };
      }
      if (action.kind === 'CLOSE_SIDE') {
        const next = closeSideBasket(state, action.side, cfg, 'MANUAL');
        return { ...next, statusNote: `${next.statusNote} (delay ${waitMs}ms)` };
      }
      const next = closeSinglePosition(state, action.posId, cfg);
      return { ...next, statusNote: `${next.statusNote} (delay ${waitMs}ms)` };
    },
    [],
  );

  const takeDuePending = useCallback((nowMs: number): PendingExecAction[] => {
    const queue = pendingExecsRef.current;
    if (queue.length === 0) return [];
    const ready: PendingExecAction[] = [];
    const remaining: PendingExecAction[] = [];
    for (const item of queue) {
      if (nowMs >= item.readyAtMs) {
        ready.push(item);
        const t = pendingTimersRef.current.get(item.id);
        if (t) {
          clearTimeout(t);
          pendingTimersRef.current.delete(item.id);
        }
      } else {
        remaining.push(item);
      }
    }
    if (ready.length === 0) return [];
    pendingExecsRef.current = remaining;
    setPendingExecCount(remaining.length);
    return ready;
  }, []);

  const schedulePendingOrRunNow = useCallback(
    (action: PendingExecInput) => {
      const cfg = configRef.current;
      const q = liveQuoteRef.current;
      const realPing = q?.source === 'mt5' && typeof q.pingMs === 'number' && q.pingMs > 0 ? q.pingMs : 0;
      const extraMs = Math.max(0, cfg.extraMatchingMs ?? 60);
      const totalDelayMs = cfg.useRealisticDelay ? Math.round(realPing + extraMs) : 0;

      if (!cfg.useRealisticDelay || totalDelayMs <= 0 || isReplayActiveRef.current) {
        const now = Date.now();
        const immediate: PendingExecAction = {
          ...action,
          id: `imm_${pendingSeqRef.current++}`,
          readyAtMs: now,
          requestedAtMs: now,
        };
        setSimState((prev) => applyPendingAction(prev, immediate, configRef.current));
        return;
      }

      const now = Date.now();
      const id = `pnd_${pendingSeqRef.current++}`;
      const fullAction: PendingExecAction = {
        ...action,
        id,
        readyAtMs: now + totalDelayMs,
        requestedAtMs: now,
      };
      pendingExecsRef.current = [...pendingExecsRef.current, fullAction];
      setPendingExecCount(pendingExecsRef.current.length);
      setSimState((prev) => ({
        ...prev,
        statusNote: `Pending ${action.kind} (${totalDelayMs}ms = ping ${Math.round(realPing)} + sim ${Math.round(extraMs)})`,
      }));

      const fallbackTimer = setTimeout(() => {
        pendingTimersRef.current.delete(id);
        const due = takeDuePending(Date.now());
        if (due.length === 0) return;
        setSimState((prev) => {
          let next = prev;
          for (const act of due) next = applyPendingAction(next, act, configRef.current);
          return next;
        });
      }, totalDelayMs + 50);
      pendingTimersRef.current.set(id, fallbackTimer);
    },
    [applyPendingAction, takeDuePending],
  );

  // ── Poll Live Symbols & Catalog Count ──
  const fetchSymbols = useCallback(async () => {
    try {
      const res = await apiFetch(apiUrl('/live-quotes/symbols'));
      if (!res.ok) return;
      const json = await res.json();
      if (!json.ok) return;
      const list: SymbolEntry[] = Array.isArray(json.symbols) ? json.symbols : [];
      setSymbols(list);
      setTerminalMeta(json.terminal || null);
      setSimulatorRunning(Boolean(json.simulatorRunning));
      if (typeof json.catalogCount === 'number') setCatalogCount(json.catalogCount);
      if (typeof json.catalogUpdatedAt === 'number') setCatalogUpdatedAt(json.catalogUpdatedAt);
      setSelectedSymbol((prev) => {
        if (prev) return prev;
        const saved = loadLastSymbol();
        if (saved) {
          const inList = list.find((s) => s.symbol.toLowerCase() === saved.toLowerCase());
          if (inList) return inList.symbol;
          if (list.length > 0 && Number(json.catalogCount || 0) > 0) {
            void apiFetch(apiUrl('/live-quotes/subscribe'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ symbol: saved, seed: true }),
            }).catch(() => {});
            return saved;
          }
        }
        if (list.length > 0) {
          saveLastSymbol(list[0].symbol);
          return list[0].symbol;
        }
        return prev;
      });
    } catch {
      // ignore transient network error
    }
  }, []);

  useEffect(() => {
    void fetchSymbols();
    const timer = setInterval(() => void fetchSymbols(), 2000);
    return () => clearInterval(timer);
  }, [fetchSymbols]);

  // ── Live Tick Transport: SSE locally + Auto HTTP/2 Fast-Poll over Cloudflare Tunnel / buffered proxies ──
  useEffect(() => {
    if (!selectedSymbol || isReplayActive) {
      setStreamStatus('disconnected');
      return;
    }

    let cancelled = false;
    let controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    let liveUiFlushTimer: ReturnType<typeof setTimeout> | null = null;
    let liveUiLastFlushMs = 0;
    let liveUiPendingCandles = false;
    let liveUiPendingPolaN = false;
    let liveUiPendingTimed = false;
    let liveUiPendingSimState = false;
    const isNarrowViewport = typeof window !== 'undefined' && window.innerWidth < 768;
    const liveUiThrottleMs = isNarrowViewport ? 220 : 110;

    const flushLiveUi = () => {
      if (cancelled) return;
      if (liveUiFlushTimer) {
        clearTimeout(liveUiFlushTimer);
        liveUiFlushTimer = null;
      }
      liveUiLastFlushMs = performance.now();
      if (liveQuoteRef.current) setLiveQuote(liveQuoteRef.current);
      if (liveUiPendingSimState) {
        liveUiPendingSimState = false;
        setSimState(simStateRef.current);
      }
      if (liveUiPendingPolaN) {
        liveUiPendingPolaN = false;
        setPolaNState(polaNStateRef.current);
      }
      if (liveUiPendingTimed) {
        liveUiPendingTimed = false;
        setTimedState(timedStateRef.current);
      }
      if (liveUiPendingCandles) {
        liveUiPendingCandles = false;
        setCandles(barsRef.current.map(toChartCandle));
      }
    };

    const scheduleLiveUiFlush = (immediate: boolean) => {
      if (immediate) {
        flushLiveUi();
        return;
      }
      const elapsed = performance.now() - liveUiLastFlushMs;
      if (elapsed >= liveUiThrottleMs) {
        flushLiveUi();
        return;
      }
      if (!liveUiFlushTimer) {
        liveUiFlushTimer = setTimeout(flushLiveUi, Math.max(16, liveUiThrottleMs - elapsed));
      }
    };

    const applyBar = (bar: LiveBar) => {
      const list = barsRef.current;
      const last = list.length > 0 ? list[list.length - 1] : null;
      if (!last || bar.time > last.time) {
        list.push({ ...bar });
        if (list.length > 1000000) list.shift();
        return true;
      }
      if (bar.time === last.time) {
        const same =
          last.open === bar.open &&
          last.high === bar.high &&
          last.low === bar.low &&
          last.close === bar.close &&
          last.volume === bar.volume;
        if (!same) {
          list[list.length - 1] = { ...bar };
          return true;
        }
      }
      return false;
    };

    const applySnapshot = (data: any, fullReplace: boolean) => {
      if (data?.timeframe && String(data.timeframe).toUpperCase() !== timeframe) return;
      const q: LiveQuote | null = data?.quote || null;
      const bars: LiveBar[] = Array.isArray(data?.bars) ? data.bars : [];
      if (typeof data?.totalBars === 'number') setTotalBrokerBars(data.totalBars);
      if (typeof data?.hasMoreOlder === 'boolean') setHasMoreOlder(data.hasMoreOlder);
      if (data?.downloadProgress) {
        const dp: HistoryProgressSnapshot = data.downloadProgress;
        setHistoryProgress(dp);
        if (dp.timeframe) {
          setAllHistoryProgress((prev) => ({ ...prev, [dp.timeframe]: dp }));
        }
      }
      if (bars.length > 0 || q) setAwaitingBars(false);
      if (q) {
        lastQuoteSourceRef.current = q.source;
        liveQuoteRef.current = q;
        lastServerReceivedAtRef.current = q.receivedAt;
        // Track arrival in local clock so remote phone/laptop clock skew never shows false WAIT MT5
        lastReceivedAtRef.current = Date.now();
        setLiveQuote(q);
        setTickAgeMs(0);
        setConfig((prev) => {
          const spreadPatch = useBrokerSpreadRef.current
            ? { spreadPoints: q.spreadPoints, pointSize: q.pointSize }
            : {};
          const brokerPatch = buildBrokerSpecPatch(q, prev) || {};
          const merged: MartingaleConfig = { ...prev, ...spreadPatch, ...brokerPatch };
          if (q.source !== 'mt5' && prev.brokerSpec) merged.brokerSpec = null;
          return hasConfigDiff(prev, merged) ? merged : prev;
        });
        setSimState((prev) => ({
          ...prev,
          lastBid: q.bid,
          lastAsk: q.ask,
          lastCandleTime: new Date(q.timeMs).toISOString(),
        }));
      }
      if (bars.length > 0) {
        if (fullReplace || barsRef.current.length === 0) {
          barsRef.current = [...bars];
          setCandles(bars.map(toChartCandle));
        } else if (data?.reason === 'seeded') {
          // Never wipe older loaded candles when EA finishes a seed/deep-pull chunk
          const existing = barsRef.current;
          const mergedMap = new Map<number, LiveBar>();
          let changed = false;
          for (const b of existing) mergedMap.set(b.time, b);
          for (const b of bars) {
            const prev = mergedMap.get(b.time);
            if (
              !prev ||
              prev.open !== b.open ||
              prev.high !== b.high ||
              prev.low !== b.low ||
              prev.close !== b.close ||
              prev.volume !== b.volume
            ) {
              mergedMap.set(b.time, b);
              changed = true;
            }
          }
          if (changed) {
            const merged = Array.from(mergedMap.values()).sort((a, b) => a.time - b.time).slice(-1000000);
            barsRef.current = merged;
            setCandles(merged.map(toChartCandle));
          }
        } else {
          let changed = false;
          for (const b of bars) {
            if (applyBar(b)) changed = true;
          }
          if (changed) setCandles(barsRef.current.map(toChartCandle));
        }
      }
    };

    const applyTick = (q: LiveQuote, bar: LiveBar | null, extraBars: LiveBar[] | null, sourceSwitchedFlag: boolean) => {
      const switchedToMt5 = sourceSwitchedFlag || (lastQuoteSourceRef.current === 'simulator' && q.source === 'mt5');
      const wasStale = lastReceivedAtRef.current === 0 || Date.now() - lastReceivedAtRef.current > 6000;
      lastQuoteSourceRef.current = q.source;
      liveQuoteRef.current = q;
      lastServerReceivedAtRef.current = q.receivedAt;
      lastReceivedAtRef.current = Date.now();
      setAwaitingBars(false);
      let flushImmediate = switchedToMt5 || wasStale;
      if (wasStale || switchedToMt5) {
        setTickAgeMs(0);
      }

      if (switchedToMt5) {
        void apiFetch(apiUrl(`/live-quotes/snapshot?symbol=${encodeURIComponent(selectedSymbol)}&timeframe=${timeframe}&limit=1500`))
          .then((r) => r.json())
          .then((snap) => {
            if (cancelled) return;
            if (snap?.ok && Array.isArray(snap.bars) && snap.bars.length > 0) {
              barsRef.current = [...snap.bars];
              setCandles(snap.bars.map(toChartCandle));
            }
          })
          .catch(() => {});
      }

      const brokerPatch = buildBrokerSpecPatch(q, configRef.current) || {};
      const effectiveCfg: MartingaleConfig = {
        ...configRef.current,
        ...(useBrokerSpreadRef.current ? { spreadPoints: q.spreadPoints, pointSize: q.pointSize } : {}),
        ...brokerPatch,
        ...(q.source !== 'mt5' ? { brokerSpec: null } : {}),
      };
      if (hasConfigDiff(configRef.current, effectiveCfg)) {
        configRef.current = effectiveCfg;
        setConfig(effectiveCfg);
      }

      const effectiveAsk = useBrokerSpreadRef.current
        ? q.ask
        : q.bid + effectiveCfg.spreadPoints * effectiveCfg.pointSize;

      const symMatches =
        hydratedSymbolRef.current !== '' &&
        hydratedSymbolRef.current.toLowerCase() === q.symbol.toLowerCase();
      if (!symMatches) {
        simStateRef.current = {
          ...simStateRef.current,
          lastBid: q.bid,
          lastAsk: effectiveAsk,
          lastCandleTime: new Date(q.timeMs).toISOString(),
        };
        liveUiPendingSimState = true;
      } else {
        // Evaluate pending Limit/Stop orders from OrderPanel synchronously on every tick
        const dueActions = takeDuePending(Date.now());
        const triggeredPending: PendingOrderRecord[] = [];
        if (pendingOrdersRef.current.length > 0) {
          const remaining: PendingOrderRecord[] = [];
          for (const po of pendingOrdersRef.current) {
            const hit =
              (po.orderType === 'BUY_LIMIT' && effectiveAsk <= po.entryPrice) ||
              (po.orderType === 'BUY_STOP' && effectiveAsk >= po.entryPrice) ||
              (po.orderType === 'SELL_LIMIT' && q.bid >= po.entryPrice) ||
              (po.orderType === 'SELL_STOP' && q.bid <= po.entryPrice);
            if (hit) triggeredPending.push(po);
            else remaining.push(po);
          }
          if (triggeredPending.length > 0) {
            pendingOrdersRef.current = remaining;
            setPendingOrders(remaining);
            flushImmediate = true;
          }
        }

        const pendingFills = triggeredPending.map((po) => ({
          po,
          posId: `pos_${Date.now()}_${posSeqRef.current++}`,
        }));
        const pendingSlTpPatch: Record<string, { slPrice: number | null; tpPrice: number | null }> = {};
        for (const { po, posId } of pendingFills) {
          if (po.slPrice > 0 || po.tpPrice > 0) {
            pendingSlTpPatch[posId] = {
              slPrice: po.slPrice > 0 ? po.slPrice : null,
              tpPrice: po.tpPrice > 0 ? po.tpPrice : null,
            };
          }
        }
        if (Object.keys(pendingSlTpPatch).length > 0) {
          positionSlTpRef.current = { ...positionSlTpRef.current, ...pendingSlTpPatch };
          setPositionSlTp((prev) => ({ ...prev, ...pendingSlTpPatch }));
          flushImmediate = true;
        }

        // Step Pola N Baku ticks (stop trigger + instant OCO + SL-first)
        if (polaNStateRef.current.positions.length > 0 || polaNStateRef.current.pendingOrders.length > 0) {
          const pnRes = stepPolaNTick(polaNStateRef.current, q.bid, effectiveAsk, q.timeMs, polaNConfigRef.current, effectiveCfg);
          if (pnRes.state !== polaNStateRef.current) {
            polaNStateRef.current = pnRes.state;
            liveUiPendingPolaN = true;
          }
          if (pnRes.events.length > 0) flushImmediate = true;
          for (const ev of pnRes.events) {
            pushToast({
              kind: ev.type === 'TP' ? 'TP' : ev.type === 'SL' ? 'SL' : 'INFO',
              symbol: q.symbol,
              title: ev.type === 'FILL' ? 'Pola N Fill' : `Pola N ${ev.type}`,
              message: ev.message,
            });
          }
        }

        // Step Jam 04->16 timed strategy ticks (Paper mode only — never sends real orders!)
        if (timedStateRef.current.isRunning || timedStateRef.current.position) {
          const pnRealized = polaNStateRef.current.logs.reduce((s, l) => s + (l.kind === 'TRADE' ? l.pnlAccount : 0), 0);
          const balNow = simStateRef.current.balance + pnRealized + timedStateRef.current.realizedPnlAccount;
          const twRes = stepTimedWindowTick(
            timedStateRef.current,
            q.bid,
            effectiveAsk,
            q.timeMs,
            balNow,
            timedConfigRef.current,
            effectiveCfg,
            () => computeTimedEmaSnapshot(barsRef.current, timedConfigRef.current, (q.bid + effectiveAsk) / 2),
          );
          if (twRes.state !== timedStateRef.current) {
            timedStateRef.current = twRes.state;
            liveUiPendingTimed = true;
          }
          if (twRes.events.length > 0) flushImmediate = true;
          for (const ev of twRes.events) {
            pushToast({
              kind: ev.type === 'TP' ? 'TP' : ev.type === 'SL' ? 'SL' : 'INFO',
              symbol: q.symbol,
              title: ev.type === 'ENTRY' ? 'Jam 04→16 Entry' : `Jam 04→16 ${ev.type}`,
              message: ev.message,
            });
          }
        }

        // Step martingale + pending fills + SL/TP synchronously against simStateRef (exact tick execution, throttled UI flush)
        const prev = simStateRef.current;
        const manualIds = new Set(Object.keys(positionSlTpRef.current));
        let next = stepMartingaleTick(prev, q.bid, effectiveAsk, q.timeMs, effectiveCfg, manualIds);
        for (const act of dueActions) next = applyPendingAction(next, act, effectiveCfg);

        for (const { po, posId } of pendingFills) {
          const side: MartingaleSide = po.side === 'LONG' ? 'BUY' : 'SELL';
          const fill = po.orderType === 'BUY_LIMIT' || po.orderType === 'SELL_LIMIT'
            ? po.entryPrice
            : applySlippage(side, true, side === 'BUY' ? effectiveAsk : q.bid, effectiveCfg.slippagePoints, effectiveCfg.pointSize);
          const newPos: MartingalePosition = {
            id: posId,
            side,
            layer: 1,
            lot: po.volume,
            openPrice: fill,
            openTime: new Date(q.timeMs).toISOString(),
            marginAccount: calcPositionMargin(fill, po.volume, effectiveCfg),
            entryKind: 'MANUAL',
          };
          next = {
            ...next,
            positions: [...next.positions, newPos],
            seq: next.seq + 1,
            statusNote: `Pending ${po.orderType.replace('_', ' ')} filled ${po.volume}L @ ${fill.toFixed(q.digits)}`,
          };
        }

        // Evaluate per-position SL / TP from OrderPanel / AI Copilot
        const slTpDict = positionSlTpRef.current;
        for (const p of [...next.positions]) {
          const st = slTpDict[p.id];
          if (!st) continue;
          const hitSl = st.slPrice !== null && st.slPrice > 0 && (p.side === 'BUY' ? q.bid <= st.slPrice : effectiveAsk >= st.slPrice);
          const hitTp = st.tpPrice !== null && st.tpPrice > 0 && (p.side === 'BUY' ? q.bid >= st.tpPrice : effectiveAsk <= st.tpPrice);
          if (hitSl || hitTp) {
            const rawExit = hitSl ? st.slPrice! : st.tpPrice!;
            const exitPrice = hitSl
              ? applySlippage(p.side, false, rawExit, effectiveCfg.slippagePoints, effectiveCfg.pointSize)
              : rawExit;
            const pnl = calcPositionPnl(p.side, p.openPrice, exitPrice, p.lot, effectiveCfg);
            const rec: MartingaleCycleRecord = {
              id: `cyc_${next.seq}`,
              side: p.side,
              layers: 1,
              totalLot: p.lot,
              avgEntry: p.openPrice,
              exitPrice,
              openTime: p.openTime,
              closeTime: new Date(q.timeMs).toISOString(),
              pnlAccount: pnl.pnlAccount,
              pnlIdr: pnl.pnlIdr,
              pnlUsd: pnl.pnlUsd,
              maxDrawdownAccount: Math.min(0, pnl.pnlAccount),
              reason: hitSl ? 'SL' : 'TP',
            };
            next = {
              ...next,
              balance: next.balance + pnl.pnlAccount,
              positions: next.positions.filter((x) => x.id !== p.id),
              history: [rec, ...next.history].slice(0, 200),
              seq: next.seq + 1,
              statusNote: `${p.side} hit ${hitSl ? 'SL' : 'TP'} @ ${exitPrice.toFixed(q.digits)}`,
            };
          }
        }
        if (
          dueActions.length > 0 ||
          next.positions.length !== prev.positions.length ||
          next.balance !== prev.balance ||
          next.history.length !== prev.history.length
        ) {
          flushImmediate = true;
        }
        simStateRef.current = next;
        liveUiPendingSimState = true;

        if (triggeredPending.length > 0) {
          const first = triggeredPending[0];
          pushToast({
            kind: 'ENTRY',
            symbol: selectedSymbol,
            title: `${first.orderType.replace('_', ' ')} Filled`,
            side: first.side,
            price: first.entryPrice,
            lotSize: first.volume,
          });
        }
      }

      // Imperatively push live bar ticks straight to canvas (O(1), zero .map() array clone per XAU tick!)
      const prevLen = barsRef.current.length;
      const prevLastTime = prevLen > 0 ? barsRef.current[prevLen - 1].time : 0;
      if (extraBars && extraBars.length > 0) {
        let changed = false;
        const tailToPush: ChartCandle[] = [];
        for (const b of extraBars) {
          if (applyBar(b)) {
            changed = true;
            tailToPush.push(toChartCandle(b));
          }
        }
        if (changed) {
          const isRoll = barsRef.current.length !== prevLen || (barsRef.current[barsRef.current.length - 1]?.time ?? 0) !== prevLastTime;
          if (tailToPush.length > 0) chartHandleRef.current?.updateTailCandles(tailToPush);
          liveUiPendingCandles = true;
          if (isRoll || extraBars.length > 2) flushImmediate = true;
        }
      } else if (bar) {
        if (applyBar(bar)) {
          const isRoll = barsRef.current.length !== prevLen || (barsRef.current[barsRef.current.length - 1]?.time ?? 0) !== prevLastTime;
          chartHandleRef.current?.updateTailCandle(toChartCandle(bar));
          liveUiPendingCandles = true;
          if (isRoll) flushImmediate = true;
        }
      }

      scheduleLiveUiFlush(flushImmediate);
    };

    const startPolling = async () => {
      setStreamTransport('HTTP/2');
      setStreamStatus('connecting');
      let needFullHistory = true;

      while (!cancelled) {
        controller = new AbortController();
        try {
          const limit = needFullHistory || barsRef.current.length < 20 ? 1500 : 10;
          const res = await apiFetch(
            apiUrl(`/live-quotes/snapshot?symbol=${encodeURIComponent(selectedSymbol)}&timeframe=${timeframe}&limit=${limit}`),
            { signal: controller.signal },
          );
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const snap = await res.json();
          if (cancelled) break;
          setStreamStatus('connected');

          const q: LiveQuote | null = snap?.quote || null;
          const bars: LiveBar[] = Array.isArray(snap?.bars) ? snap.bars : [];

          if (needFullHistory) {
            applySnapshot(snap, true);
            if (bars.length > 0) needFullHistory = false;
          } else {
            if (bars.length > 0 && barsRef.current.length < 20) {
              needFullHistory = true;
            }
            if (typeof snap?.totalBars === 'number') setTotalBrokerBars(snap.totalBars);
            if (typeof snap?.hasMoreOlder === 'boolean') setHasMoreOlder(snap.hasMoreOlder);
            if (snap?.downloadProgress) {
              const dp: HistoryProgressSnapshot = snap.downloadProgress;
              setHistoryProgress(dp);
              if (dp.timeframe) {
                setAllHistoryProgress((prev) => ({ ...prev, [dp.timeframe]: dp }));
              }
            }
            const isFreshQuote = q && (q.receivedAt !== lastServerReceivedAtRef.current || q.timeMs !== liveQuoteRef.current?.timeMs);
            if (q && isFreshQuote && snap.connected !== false) {
              applyTick(q, null, bars, false);
            } else if (bars.length > 0) {
              let changed = false;
              for (const b of bars) {
                if (applyBar(b)) changed = true;
              }
              if (changed) setCandles(barsRef.current.map(toChartCandle));
              if (q && snap.connected !== false) {
                // Keep local age honest when backend reports connected even if price is momentarily unchanged
                lastReceivedAtRef.current = lastReceivedAtRef.current || Date.now();
              }
            }
          }
        } catch {
          if (cancelled) break;
          setStreamStatus('disconnected');
        }

        if (cancelled) break;
        await new Promise<void>((resolve) => {
          retryTimer = setTimeout(resolve, needFullHistory ? 500 : 280);
        });
      }
    };

    const connectSse = async () => {
      if (cancelled) return;
      controller = new AbortController();
      setStreamTransport('SSE');
      setStreamStatus('connecting');
      let gotFirstEvent = false;
      let fellBackToPolling = false;

      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        if (!cancelled && !gotFirstEvent) {
          fellBackToPolling = true;
          controller.abort();
        }
      }, 2500);

      try {
        const url = apiUrl(`/live-quotes/stream?symbol=${encodeURIComponent(selectedSymbol)}&timeframe=${timeframe}`);
        const res = await apiFetch(url, {
          headers: { Accept: 'text/event-stream' },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        setStreamStatus('connected');

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!gotFirstEvent) {
            gotFirstEvent = true;
            if (stallTimer) {
              clearTimeout(stallTimer);
              stallTimer = null;
            }
          }
          buffer += decoder.decode(value, { stream: true });

          let sepIdx = buffer.indexOf('\n\n');
          while (sepIdx !== -1) {
            const rawBlock = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            sepIdx = buffer.indexOf('\n\n');

            let eventName = 'message';
            let dataStr = '';
            for (const line of rawBlock.split('\n')) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;

            let data: any;
            try {
              data = JSON.parse(dataStr);
            } catch {
              continue;
            }

            if (eventName === 'catalog') {
              if (typeof data.count === 'number') setCatalogCount(data.count);
              if (typeof data.updatedAt === 'number') setCatalogUpdatedAt(data.updatedAt);
              setCatalogSyncSignal((n) => n + 1);
            } else if (eventName === 'snapshot') {
              // Seed completion SSE snapshots must merge without resetting the user's loaded history or pan position
              applySnapshot(data, data?.reason !== 'seeded');
            } else if (eventName === 'progress') {
              const prog: HistoryProgressSnapshot = data;
              if (prog.timeframe) {
                setAllHistoryProgress((prev) => ({ ...prev, [prog.timeframe]: prog }));
              }
              if (!prog.timeframe || prog.timeframe === timeframe || prog.state === 'downloading') {
                setHistoryProgress(prog);
              }
              if (prog.state === 'queued' || prog.state === 'downloading') {
                setHideDownloadCard(false);
              }
              if (prog.timeframe === timeframe && typeof prog.loadedBars === 'number') {
                setTotalBrokerBars(prog.loadedBars);
              }
            } else if (eventName === 'tick' && data?.quote) {
              applyTick(data.quote, data.bar || null, null, Boolean(data.sourceSwitched));
            }
          }
        }
      } catch {
        // handled below
      } finally {
        if (stallTimer) {
          clearTimeout(stallTimer);
          stallTimer = null;
        }
      }

      if (cancelled) return;
      if (fellBackToPolling) {
        void startPolling();
      } else {
        setStreamStatus('disconnected');
        retryTimer = setTimeout(() => void connectSse(), 2000);
      }
    };

    const isCloudflareTunnel =
      typeof window !== 'undefined' && window.location.hostname.includes('trycloudflare.com');
    if (isCloudflareTunnel) {
      void startPolling();
    } else {
      void connectSse();
    }

    return () => {
      cancelled = true;
      controller.abort();
      if (retryTimer) clearTimeout(retryTimer);
      if (stallTimer) clearTimeout(stallTimer);
      if (liveUiFlushTimer) clearTimeout(liveUiFlushTimer);
    };
  }, [selectedSymbol, timeframe, isReplayActive, takeDuePending, applyPendingAction, pushToast]);

  const metrics = useMemo(() => computeMetrics(simState, config), [simState, config]);

  // ── Pola N Baku + Expired Rule State Tracking (isolated & exact Exness lot/PnL math) ──
  // Coarse memo key avoids rescanning 100k candles on every intra-bar live/replay tick
  const polaNLastCandleKey = useMemo(() => {
    const len = candles.length;
    if (len === 0) return '0';
    const last = candles[len - 1];
    return `${len}:${String(last.time)}:${last.high.toFixed(4)}:${last.low.toFixed(4)}:${last.close.toFixed(4)}`;
  }, [candles]);
  const polaNBox = useMemo(
    () =>
      detectPolaNBox(
        candles,
        polaNConfig,
        candles.length > 0 ? candles[candles.length - 1].close : metrics.bid > 0 ? metrics.bid : undefined,
        true,
        undefined,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [polaNLastCandleKey, polaNConfig],
  );
  const polaNMetrics = useMemo(
    () => computePolaNMetrics(polaNState, polaNConfig, config, metrics.bid, metrics.ask),
    [polaNState, polaNConfig, config, metrics.bid, metrics.ask],
  );
  // Combine Martingale/OrderPanel balance + Pola N realized/floating PnL (derived = zero double-count & safe for Live SQLite!)
  const isRealMode = execMode === 'REAL_MT5' && !isReplayActive;
  const realAcct = mt5Status?.account || null;
  const realSymPositions = useMemo(
    () =>
      (mt5Status?.positions || []).filter(
        (p) => p.symbol.toLowerCase() === selectedSymbol.toLowerCase(),
      ),
    [mt5Status?.positions, selectedSymbol],
  );
  const realSymOrders = useMemo(
    () =>
      (mt5Status?.orders || []).filter(
        (o) => o.symbol.toLowerCase() === selectedSymbol.toLowerCase(),
      ),
    [mt5Status?.orders, selectedSymbol],
  );
  const realGridPositions = useMemo(
    () =>
      realAcct
        ? realSymPositions.filter(
            (p) => p.magic === realAcct.magicNumber && p.comment.startsWith('RFX_GRID'),
          )
        : [],
    [realSymPositions, realAcct],
  );
  const realPolaNPositions = useMemo(
    () =>
      realAcct
        ? realSymPositions.filter(
            (p) => p.magic === realAcct.magicNumber && p.comment.startsWith('RFX_POLAN'),
          )
        : [],
    [realSymPositions, realAcct],
  );
  const realPolaNOrders = useMemo(
    () =>
      realAcct
        ? realSymOrders.filter(
            (o) => o.magic === realAcct.magicNumber && o.comment.startsWith('RFX_POLAN'),
          )
        : [],
    [realSymOrders, realAcct],
  );
  const realSymDeals = useMemo(
    () =>
      (mt5Status?.deals || []).filter(
        (d) => d.symbol.toLowerCase() === selectedSymbol.toLowerCase(),
      ),
    [mt5Status?.deals, selectedSymbol],
  );

  // Poll MT5 Real Trade Hub v3.00 status (fast 500ms when active/modal open, light 3s in PAPER mode)
  useEffect(() => {
    if (isReplayActive) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await apiFetch(apiUrl('/mt5-trade/status'));
        if (!res.ok) return;
        const json: Mt5TradeStatus = await res.json();
        if (cancelled) return;
        setMt5Status(json);
        if (!json.armed || !json.settings?.allowBotsReal || execModeRef.current !== 'REAL_MT5') {
          if (realGridRunningRef.current) setRealGridRunning(false);
          if (realPolaNRunningRef.current) setRealPolaNRunning(false);
        }
        const cmds = Array.isArray(json.recentCommands) ? json.recentCommands : [];
        if (!realSeedCmdsPrimedRef.current) {
          realSeedCmdsPrimedRef.current = true;
          for (const c of cmds) realToastedCmdIdsRef.current.add(c.id);
        } else {
          for (const c of cmds) {
            if (realToastedCmdIdsRef.current.has(c.id)) continue;
            if (c.status === 'FILLED' || c.status === 'REJECTED' || c.status === 'EXPIRED') {
              realToastedCmdIdsRef.current.add(c.id);
              const errLower = `${c.retcode ?? ''} ${c.retcodeDesc ?? ''} ${c.error ?? ''}`.toLowerCase();
              if (
                c.tag === 'GRID' &&
                c.status === 'REJECTED' &&
                (errLower.includes('10019') || errLower.includes('not enough money') || errLower.includes('margin'))
              ) {
                // Back off 15s on insufficient margin so MT5 isn't spammed every 1.5-4s
                realGridCooldownUntilRef.current = Date.now() + 15_000;
              }
              pushToast({
                kind: c.status === 'FILLED' ? 'ENTRY' : 'INFO',
                symbol: c.symbol || selectedSymbol,
                title:
                  c.status === 'FILLED'
                    ? `MT5 ${c.action} OK${c.resultTicket ? ` #${c.resultTicket}` : ''}`
                    : `MT5 ${c.status}: ${c.action}`,
                side: c.side === 'BUY' ? 'LONG' : c.side === 'SELL' ? 'SHORT' : undefined,
                price: c.resultPrice || c.price,
                lotSize: c.volume,
                message: c.retcodeDesc || c.error || undefined,
              });
            }
          }
        }
      } catch {
        // ignore transient poll error
      }
    };
    void poll();
    const ms = execMode === 'REAL_MT5' || showRealMt5Modal ? 500 : 3000;
    const t = setInterval(() => void poll(), ms);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [execMode, showRealMt5Modal, isReplayActive, selectedSymbol, pushToast]);

  const dispatchMt5Order = useCallback(
    async (payload: Record<string, unknown>) => {
      try {
        const res = await apiFetch(apiUrl('/mt5-trade/order'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!res.ok || !json?.ok) {
          pushToast({
            kind: 'INFO',
            symbol: String(payload.symbol || selectedSymbol),
            title: 'MT5 Order Ditolak Guard',
            message: json?.error || `HTTP ${res.status}`,
          });
          return { ok: false, error: json?.error || `HTTP ${res.status}` };
        }
        return { ok: true, command: json.command };
      } catch (e: any) {
        pushToast({
          kind: 'INFO',
          symbol: String(payload.symbol || selectedSymbol),
          title: 'MT5 Order Gagal',
          message: e?.message || 'Gagal menghubungi server.',
        });
        return { ok: false, error: e?.message || 'Network error' };
      }
    },
    [selectedSymbol, pushToast],
  );

  const handleKillSwitch = useCallback(async () => {
    setRealGridRunning(false);
    setRealPolaNRunning(false);
    try {
      const res = await apiFetch(apiUrl('/mt5-trade/kill'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          onlyMagic: mt5StatusRef.current?.settings?.onlyMagicForCloseAll ?? true,
        }),
      });
      const json = await res.json();
      if (json?.status) setMt5Status(json.status);
      pushToast({
        kind: 'INFO',
        symbol: selectedSymbol,
        title: 'KILL SWITCH AKTIF',
        message: 'Disarmed + antre batal semua pending & tutup posisi Magic.',
      });
    } catch {
      pushToast({ kind: 'INFO', symbol: selectedSymbol, title: 'Kill Switch gagal terkirim' });
    }
  }, [selectedSymbol, pushToast]);

  const realBalance = realAcct ? realAcct.balance : 0;
  const realFloat = realAcct ? realAcct.profit : 0;
  const realEquity = realAcct ? realAcct.equity : 0;

  const timedEmaSnap = useMemo(
    () => computeTimedEmaSnapshot(candles, timedConfig, metrics.bid > 0 ? metrics.bid : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [polaNLastCandleKey, timedConfig, metrics.bid],
  );
  const timedMetrics = useMemo(
    () =>
      computeTimedWindowMetrics(
        timedState,
        timedConfig,
        config,
        metrics.balance + polaNMetrics.netPnlAccount + timedState.realizedPnlAccount,
        metrics.bid,
        metrics.ask,
        isReplayActive ? replayCurrentTimeMs : (liveQuote?.timeMs ?? Date.now()),
        timedEmaSnap,
      ),
    [timedState, timedConfig, config, metrics.balance, polaNMetrics.netPnlAccount, metrics.bid, metrics.ask, isReplayActive, replayCurrentTimeMs, liveQuote?.timeMs, timedEmaSnap],
  );
  const combinedBalance = isRealMode && realAcct
    ? realBalance
    : metrics.balance + polaNMetrics.netPnlAccount + timedState.realizedPnlAccount;
  const combinedFloatAccount = isRealMode && realAcct
    ? realFloat
    : metrics.floatingPnlAccount + polaNMetrics.floatingPnlAccount + timedMetrics.floatingPnlAccount;
  const combinedEquity = isRealMode && realAcct ? realEquity : combinedBalance + combinedFloatAccount;

  // Real MT5 Grid/Martingale mirror state so BotStrategyPanel displays REAL positions & deals seamlessly
  const realMartingaleViewState: MartingaleState = useMemo(() => {
    if (!isRealMode) return simState;
    const mappedPositions: MartingalePosition[] = realGridPositions.map((p, idx) => ({
      id: `mt5pos_${p.ticket}`,
      side: p.side,
      layer: idx + 1,
      lot: p.volume,
      openPrice: p.openPrice,
      openTime: new Date(p.openTimeMs || Date.now()).toISOString(),
      marginAccount: 0,
      entryKind: p.comment.includes('_STOP_') ? 'STOP' : p.comment.includes('_SEED') ? 'SEED' : 'GRID',
    }));
    const mappedHistory: MartingaleCycleRecord[] = realSymDeals
      .filter((d) => d.comment.startsWith('RFX_GRID'))
      .slice(0, 50)
      .map((d) => ({
        id: `deal_${d.deal}`,
        side: d.side,
        layers: 1,
        totalLot: d.volume,
        avgEntry: d.price,
        exitPrice: d.price,
        openTime: new Date(d.timeMs).toISOString(),
        closeTime: new Date(d.timeMs).toISOString(),
        pnlAccount: d.profit,
        pnlIdr: accountToIdr(d.profit, config),
        pnlUsd: accountToUsd(d.profit, config),
        maxDrawdownAccount: Math.min(0, d.profit),
        reason: 'MANUAL',
      }));
    const curBal = realAcct?.balance ?? 0;
    const statusNote = !mt5Status?.connected
      ? 'REAL MT5: EA v3.00 offline'
      : !mt5Status?.armed
        ? 'REAL MT5: DISARMED — tekan ARM untuk eksekusi'
        : !mt5Status.settings.allowBotsReal
          ? 'REAL MT5: Bot otomatis belum diizinkan di Guard'
          : realGridRunning
            ? `REAL MT5 GRID RUNNING (${config.direction}) • ${realGridPositions.length} posisi`
            : `REAL MT5 READY • ${realGridPositions.length} posisi Grid`;
    return {
      isRunning: realGridRunning && Boolean(mt5Status?.armed && mt5Status.settings.allowBotsReal),
      balance: curBal,
      initialBalance: curBal,
      positions: mappedPositions,
      history: mappedHistory,
      lastBid: metrics.bid,
      lastAsk: metrics.ask,
      lastCandleTime: liveQuote?.timeMs ? new Date(liveQuote.timeMs).toISOString() : null,
      peakEquity: realAcct?.equity ?? curBal,
      maxDrawdownAccount: 0,
      maxDrawdownPct: 0,
      cyclePeakDrawdownBuy: 0,
      cyclePeakDrawdownSell: 0,
      seq: realGridPositions.length + realSymDeals.length,
      statusNote,
    };
  }, [isRealMode, simState, realGridPositions, realSymDeals, realAcct, mt5Status, realGridRunning, config, metrics.bid, metrics.ask, liveQuote?.timeMs]);

  const realMartingaleViewMetrics = useMemo(
    () => (isRealMode ? computeMetrics(realMartingaleViewState, config) : metrics),
    [isRealMode, realMartingaleViewState, config, metrics],
  );

  // Real MT5 Pola N mirror state so PolaNSimPanel displays REAL pending/open orders
  const realPolaNViewState: PolaNState = useMemo(() => {
    if (!isRealMode) return polaNState;
    const mappedPending = realPolaNOrders
      .filter((o) => o.orderType === 'BUY_STOP' || o.orderType === 'SELL_STOP')
      .map((o) => {
        const placedMs = realPolaNPlacedAtBarRef.current[o.ticket] || o.setupTimeMs || Date.now();
        return {
          id: `mt5ord_${o.ticket}`,
          groupId: `grp_${o.ticket}`,
          orderType: o.orderType as 'BUY_STOP' | 'SELL_STOP',
          side: (o.orderType === 'BUY_STOP' ? 'BUY' : 'SELL') as MartingaleSide,
          entryPrice: o.openPrice,
          slPrice: o.sl,
          tpPrice: o.tp,
          lot: o.volume,
          riskAmountAccount: 0,
          boxHb: polaNBox?.hb ?? o.openPrice,
          boxLc: polaNBox?.lc ?? o.openPrice,
          boxCreatedTimeMs: polaNBox?.boxCreatedTimeMs ?? placedMs,
          placedTimeMs: o.setupTimeMs || placedMs,
          placedBarTimeMs: placedMs,
          barsWaited: 0,
          maxBars: polaNConfig.maxPendingBars,
          mode: (o.orderType === 'BUY_STOP' ? 'SINGLE_BUY_STOP' : 'SINGLE_SELL_STOP') as 'SINGLE_BUY_STOP' | 'SINGLE_SELL_STOP',
        };
      });
    const mappedPositions = realPolaNPositions.map((p) => ({
      id: `mt5pos_${p.ticket}`,
      groupId: `grp_${p.ticket}`,
      side: p.side,
      orderType: (p.side === 'BUY' ? 'BUY_STOP' : 'SELL_STOP') as 'BUY_STOP' | 'SELL_STOP',
      openPrice: p.openPrice,
      slPrice: p.sl,
      tpPrice: p.tp,
      lot: p.volume,
      riskPrice: p.sl > 0 ? Math.abs(p.openPrice - p.sl) : 0,
      riskAmountAccount: 0,
      openTimeMs: p.openTimeMs,
      openTime: new Date(p.openTimeMs || Date.now()).toISOString(),
      marginAccount: 0,
      boxHb: polaNBox?.hb ?? p.openPrice,
      boxLc: polaNBox?.lc ?? p.openPrice,
    }));
    const statusNote = !mt5Status?.connected
      ? 'REAL MT5: EA v3.00 offline'
      : !mt5Status?.armed
        ? 'REAL MT5: DISARMED'
        : !mt5Status.settings.allowBotsReal
          ? 'REAL MT5: Bot otomatis dimatikan di Guard'
          : realPolaNRunning
            ? `REAL POLA N AKTIF • ${mappedPending.length} pending / ${mappedPositions.length} open`
            : `REAL POLA N STANDBY • ${mappedPending.length} pending / ${mappedPositions.length} open`;
    return {
      ...createInitialPolaNState(),
      isRunning: realPolaNRunning && Boolean(mt5Status?.armed && mt5Status.settings.allowBotsReal),
      pendingOrders: mappedPending,
      positions: mappedPositions,
      statusNote,
    };
  }, [isRealMode, polaNState, realPolaNOrders, realPolaNPositions, polaNBox, mt5Status, realPolaNRunning]);

  const realPolaNViewMetrics = useMemo(
    () => (isRealMode ? computePolaNMetrics(realPolaNViewState, polaNConfig, config, metrics.bid, metrics.ask) : polaNMetrics),
    [isRealMode, realPolaNViewState, polaNConfig, config, metrics.bid, metrics.ask, polaNMetrics],
  );

  // Automated REAL MT5 Grid / Martingale loop (strictly guarded + >=1500ms cooldown + unique clientOrderId)
  useEffect(() => {
    if (!isRealMode || !realGridRunning || !mt5Status?.armed || !mt5Status.settings.allowBotsReal) return;
    if (!selectedSymbol || !realAcct || metrics.bid <= 0 || metrics.ask <= 0) return;
    const now = Date.now();
    if (now < realGridCooldownUntilRef.current || now - realGridLastActionAtRef.current < 1500) return;

    const cfg = configRef.current;
    const pt = cfg.pointSize > 0 ? cfg.pointSize : 0.01;
    const maxLotGuard = Math.min(
      cfg.maxLot,
      mt5Status.settings.maxLotPerOrder || Infinity,
      realAcct.maxLotPerOrder || Infinity,
    );
    const sides: MartingaleSide[] = cfg.direction === 'BOTH' ? ['BUY', 'SELL'] : [cfg.direction];

    // Check max drawdown stop across real Grid positions
    if (cfg.maxDrawdownStopPct > 0 && realAcct.balance > 0) {
      const gridFloat = realGridPositions.reduce((s, p) => s + p.profit + p.swap, 0);
      if (gridFloat <= -(realAcct.balance * cfg.maxDrawdownStopPct) / 100) {
        realGridLastActionAtRef.current = now;
        setRealGridRunning(false);
        void dispatchMt5Order({
          action: 'CLOSE_ALL',
          symbol: selectedSymbol,
          commentPrefix: 'RFX_GRID',
          onlyMagic: true,
          tag: 'GRID',
          clientOrderId: `grid_ddstop_${selectedSymbol}_${Math.floor(now / 5000)}`,
        });
        return;
      }
    }

    for (const side of sides) {
      const sidePos = realGridPositions
        .filter((p) => p.side === side)
        .sort((a, b) => a.openTimeMs - b.openTimeMs);
      if (sidePos.length === 0) {
        if (cfg.autoRestartAfterTp) {
          const seedLot = Math.min(maxLotGuard, computeLotForLayer(1, cfg));
          if (seedLot > 0) {
            realGridLastActionAtRef.current = now;
            void dispatchMt5Order({
              action: 'OPEN_MARKET',
              symbol: selectedSymbol,
              side,
              volume: seedLot,
              comment: `RFX_GRID_${side}_SEED`,
              tag: 'GRID',
              clientOrderId: `grid_seed_${selectedSymbol}_${side}_${Math.floor(now / 5000)}`,
            });
            return;
          }
        }
        continue;
      }

      const totalLot = sidePos.reduce((s, p) => s + p.volume, 0);
      const weightedEntry = sidePos.reduce((s, p) => s + p.openPrice * p.volume, 0) / Math.max(1e-9, totalLot);
      const basketPnl = sidePos.reduce((s, p) => s + p.profit + p.swap, 0);
      const closePrice = side === 'BUY' ? metrics.bid : metrics.ask;
      const favMove = side === 'BUY' ? closePrice - weightedEntry : weightedEntry - closePrice;

      // Basket TP check
      const hitTp =
        (cfg.tpMode === 'points' && cfg.tpPoints > 0 && favMove >= cfg.tpPoints * pt) ||
        (cfg.tpMode === 'currency' && cfg.tpTargetAmount > 0 && basketPnl >= cfg.tpTargetAmount);
      const hitSl = cfg.useBasketSl && cfg.slPoints > 0 && favMove <= -cfg.slPoints * pt;

      if (hitTp || hitSl) {
        realGridLastActionAtRef.current = now;
        void dispatchMt5Order({
          action: 'CLOSE_SIDE',
          symbol: selectedSymbol,
          side,
          commentPrefix: 'RFX_GRID',
          onlyMagic: true,
          tag: 'GRID',
          clientOrderId: `grid_close_${selectedSymbol}_${side}_${Math.floor(now / 3000)}`,
        });
        return;
      }

      // Averaging grid layer check
      const gridLayers = sidePos.filter((p) => !p.comment.includes('_STOP_'));
      const worstEntry = side === 'BUY'
        ? Math.min(...sidePos.map((p) => p.openPrice))
        : Math.max(...sidePos.map((p) => p.openPrice));
      const entryRef = side === 'BUY' ? metrics.ask : metrics.bid;
      const adverse = side === 'BUY' ? worstEntry - entryRef : entryRef - worstEntry;
      const stepPrice = computeStepPriceForNextLayer(gridLayers.length, cfg);

      if (gridLayers.length < cfg.maxLayers && stepPrice > 0 && adverse >= stepPrice) {
        const nextLot = Math.min(maxLotGuard, computeLotForLayer(gridLayers.length + 1, cfg));
        if (nextLot > 0) {
          realGridLastActionAtRef.current = now;
          void dispatchMt5Order({
            action: 'OPEN_MARKET',
            symbol: selectedSymbol,
            side,
            volume: nextLot,
            comment: `RFX_GRID_${side}_L${gridLayers.length + 1}`,
            tag: 'GRID',
            clientOrderId: `grid_l_${selectedSymbol}_${side}_${gridLayers.length + 1}_${Math.floor(now / 4000)}`,
          });
          return;
        }
      }

      // Pyramid continuation stop layer check
      if (cfg.enablePyramidStop && (cfg.pyramidStepPoints ?? 0) > 0) {
        const stopLayers = sidePos.filter((p) => p.comment.includes('_STOP_'));
        const maxStops = cfg.pyramidMaxLayers ?? 5;
        const bestEntry = side === 'BUY'
          ? Math.max(...sidePos.map((p) => p.openPrice))
          : Math.min(...sidePos.map((p) => p.openPrice));
        const contMove = side === 'BUY' ? entryRef - bestEntry : bestEntry - entryRef;
        if (stopLayers.length < maxStops && contMove >= (cfg.pyramidStepPoints ?? 0) * pt) {
          const fakePos: MartingalePosition[] = sidePos.map((p, idx) => ({
            id: String(p.ticket),
            side: p.side,
            layer: idx + 1,
            lot: p.volume,
            openPrice: p.openPrice,
            openTime: '',
            marginAccount: 0,
            entryKind: p.comment.includes('_STOP_') ? 'STOP' : 'GRID',
          }));
          const stopLot = Math.min(maxLotGuard, computeLotForPyramidStop(fakePos, cfg));
          if (stopLot > 0) {
            realGridLastActionAtRef.current = now;
            void dispatchMt5Order({
              action: 'OPEN_MARKET',
              symbol: selectedSymbol,
              side,
              volume: stopLot,
              comment: `RFX_GRID_${side}_STOP_${stopLayers.length + 1}`,
              tag: 'GRID',
              clientOrderId: `grid_stop_${selectedSymbol}_${side}_${stopLayers.length + 1}_${Math.floor(now / 4000)}`,
            });
            return;
          }
        }
      }
    }
  }, [isRealMode, realGridRunning, mt5Status, selectedSymbol, realAcct, realGridPositions, metrics.bid, metrics.ask, dispatchMt5Order]);

  // Automated REAL MT5 Pola N Baku loop (Straddle OCO + Expired Rules + real broker SL/TP)
  useEffect(() => {
    if (!isRealMode || !realPolaNRunning || !mt5Status?.armed || !mt5Status.settings.allowBotsReal) return;
    if (!selectedSymbol || !realAcct || candles.length < 5) return;
    const now = Date.now();
    if (now - realPolaNLastActionAtRef.current < 1200) return;

    // OCO: if a Pola N position opened while opposite pending still exists, cancel pending immediately!
    if (realPolaNPositions.length > 0 && realPolaNOrders.length > 0) {
      realPolaNLastActionAtRef.current = now;
      void dispatchMt5Order({
        action: 'CANCEL_ALL_PENDING',
        symbol: selectedSymbol,
        commentPrefix: 'RFX_POLAN',
        onlyMagic: true,
        tag: 'POLA_N',
        clientOrderId: `polan_oco_${selectedSymbol}_${Math.floor(now / 3000)}`,
      });
      return;
    }

    const latest = candles[candles.length - 1];
    const latestMs = toTimeMs(latest.time);

    // Check expiration / narrower invalidation / broken box for active real pending orders
    if (realPolaNOrders.length > 0 && realPolaNPositions.length === 0) {
      const pCfg = polaNConfigRef.current;
      const tfSecMap: Record<LiveTimeframe, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 };
      const barMsSpan = (tfSecMap[timeframe] || 60) * 1000;
      const oldestOrd = realPolaNOrders[0];
      const placedMs = realPolaNPlacedAtBarRef.current[oldestOrd.ticket] || oldestOrd.setupTimeMs;
      const barsWaited = Math.floor(Math.max(0, latestMs - placedMs) / barMsSpan);
      const timeExpired = pCfg.maxPendingBars > 0 && barsWaited >= pCfg.maxPendingBars;
      const brokenBox = polaNBox ? polaNBox.alreadyBroken : false;
      const narrower =
        pCfg.enableNarrowerInvalidation && polaNBox
          ? Boolean(
              checkNarrowerSwingInsideBox(
                candles,
                polaNBox.hb,
                polaNBox.lc,
                placedMs,
                pCfg.pivotRadius,
              ),
            )
          : false;
      if (timeExpired || brokenBox || narrower) {
        realPolaNLastActionAtRef.current = now;
        void dispatchMt5Order({
          action: 'CANCEL_ALL_PENDING',
          symbol: selectedSymbol,
          commentPrefix: 'RFX_POLAN',
          onlyMagic: true,
          tag: 'POLA_N',
          clientOrderId: `polan_exp_${selectedSymbol}_${Math.floor(now / 4000)}`,
        });
      }
      return;
    }

    // Arm new Pola N pending stop order(s) when flat & valid unbroken box detected
    if (
      realPolaNPositions.length === 0 &&
      realPolaNOrders.length === 0 &&
      polaNBox &&
      !polaNBox.alreadyBroken &&
      polaNBox.inSpanRange &&
      !polaNBox.isRolloverWib
    ) {
      const boxKey = `${polaNBox.hbTimeMs}_${polaNBox.lcTimeMs}_${polaNBox.mode}`;
      if (boxKey === realPolaNArmedBoxKeyRef.current) return;
      const pCfg = polaNConfigRef.current;
      const maxLotGuard = Math.min(
        mt5Status.settings.maxLotPerOrder || Infinity,
        realAcct.maxLotPerOrder || Infinity,
      );
      const placeSide = async (orderType: 'BUY_STOP' | 'SELL_STOP', entry: number, sl: number, tp: number) => {
        const calc = calcPolaNLot(realAcct.balance, entry, sl, pCfg, configRef.current);
        const lot = Math.min(maxLotGuard, calc.lot);
        if (lot <= 0) return;
        await dispatchMt5Order({
          action: 'PLACE_PENDING',
          symbol: selectedSymbol,
          orderType,
          side: orderType === 'BUY_STOP' ? 'BUY' : 'SELL',
          volume: lot,
          price: entry,
          sl,
          tp,
          comment: `RFX_POLAN_${orderType === 'BUY_STOP' ? 'B' : 'S'}`,
          tag: 'POLA_N',
          clientOrderId: `polan_${selectedSymbol}_${orderType}_${boxKey}`,
        });
      };

      realPolaNArmedBoxKeyRef.current = boxKey;
      realPolaNLastActionAtRef.current = now;
      if (polaNBox.mode === 'STRADDLE_OCO' && pCfg.enableStraddleOco) {
        void (async () => {
          await placeSide('BUY_STOP', polaNBox.buyEntry, polaNBox.buySl, polaNBox.buyTp);
          await placeSide('SELL_STOP', polaNBox.sellEntry, polaNBox.sellSl, polaNBox.sellTp);
        })();
      } else if (polaNBox.mode === 'SINGLE_BUY_STOP') {
        void placeSide('BUY_STOP', polaNBox.buyEntry, polaNBox.buySl, polaNBox.buyTp);
      } else if (polaNBox.mode === 'SINGLE_SELL_STOP') {
        void placeSide('SELL_STOP', polaNBox.sellEntry, polaNBox.sellSl, polaNBox.sellTp);
      }
    }
  }, [isRealMode, realPolaNRunning, mt5Status, selectedSymbol, realAcct, candles, timeframe, realPolaNPositions, realPolaNOrders, polaNBox, dispatchMt5Order]);

  // Step Pola N on every new bar (live SSE, bar replay, AND smooth tick replay) + auto-apply symbol preset
  useEffect(() => {
    const activeSym = isReplayActive ? replaySymbol : selectedSymbol;
    if (activeSym && activeSym !== polaNSymbolRef.current) {
      polaNSymbolRef.current = activeSym;
      polaNLastBarMsRef.current = null;
      if (!isReplayActive) {
        try {
          const savedRaw = localStorage.getItem(`replayfx_polan_state_v1:${activeSym}`);
          if (savedRaw) {
            const parsed = JSON.parse(savedRaw);
            if (parsed && Array.isArray(parsed.positions) && Array.isArray(parsed.pendingOrders)) {
              polaNStateRef.current = parsed;
              setPolaNState(parsed);
              return;
            }
          }
        } catch {}
      }
      const refPx = candlesRef.current.length > 0 ? candlesRef.current[candlesRef.current.length - 1].close : 0;
      const preset = getPolaNSymbolPreset(activeSym, timeframe, refPx);
      setPolaNConfig((prev) => ({
        ...prev,
        slBufferPrice: preset.slBufferPrice,
        minSpanPrice: preset.minSpanPrice,
        maxSpanPrice: preset.maxSpanPrice,
        rrRatio: preset.rrRatio,
      }));
      const fresh = createInitialPolaNState();
      polaNStateRef.current = fresh;
      setPolaNState(fresh);
      return;
    }
    if (candles.length < 5) return;
    const latest = candles[candles.length - 1];
    const barMs = toTimeMs(latest.time);
    if (!Number.isFinite(barMs)) return;
    if (polaNLastBarMsRef.current !== null && barMs === polaNLastBarMsRef.current) return;
    if (polaNLastBarMsRef.current !== null && barMs < polaNLastBarMsRef.current) {
      // Backward replay scrub / jump: reset watermark so Pola N keeps running instead of freezing!
      polaNLastBarMsRef.current = null;
      const rewound = { ...polaNStateRef.current, lastProcessedBarMs: null, lastArmedBoxKey: null, cooldownLeft: 0 };
      polaNStateRef.current = rewound;
      setPolaNState(rewound);
    }
    polaNLastBarMsRef.current = barMs;

    const prev = polaNStateRef.current;
    if (!prev.isRunning && prev.positions.length === 0 && prev.pendingOrders.length === 0) return;
    const res = stepPolaNBar(prev, candles, latest, combinedBalance, polaNConfigRef.current, configRef.current, true);
    polaNStateRef.current = res.state;
    setPolaNState(res.state);
    for (const ev of res.events) {
      if (ev.type === 'TP' || ev.type === 'SL') {
        pushToast({
          kind: ev.type,
          symbol: activeSym || selectedSymbol,
          title: ev.type === 'TP' ? 'Pola N TP!' : 'Pola N SL',
          message: ev.message,
        });
      } else if (ev.type === 'EXPIRED' || ev.type === 'ARMED' || ev.type === 'FILL') {
        pushToast({ kind: 'INFO', symbol: activeSym || selectedSymbol, title: ev.type === 'FILL' ? 'Pola N Fill' : ev.type === 'ARMED' ? 'Pola N Armed' : 'Expired Rule', message: ev.message });
      }
    }
  }, [candles, selectedSymbol, replaySymbol, timeframe, isReplayActive, combinedBalance, pushToast]);

  const handleTogglePolaNBot = useCallback(() => {
    if (isRealMode) {
      if (!mt5StatusRef.current?.armed || !mt5StatusRef.current.settings.allowBotsReal) {
        setShowRealMt5Modal(true);
        pushToast({ kind: 'INFO', symbol: selectedSymbol, title: 'Aktifkan ARM & Izinkan Bot Real dulu' });
        return;
      }
      setRealPolaNRunning((prev) => {
        const next = !prev;
        if (next) realPolaNArmedBoxKeyRef.current = '';
        pushToast({ kind: 'INFO', symbol: selectedSymbol, title: next ? 'REAL Pola N AKTIF' : 'REAL Pola N PAUSED' });
        return next;
      });
      return;
    }
    const prev = polaNStateRef.current;
    const nextRunning = !prev.isRunning;
    const symLabel = isReplayActiveRef.current ? (replaySymbolRef.current || selectedSymbol) : selectedSymbol;
    let next: PolaNState;
    if (nextRunning && prev.positions.length === 0 && prev.pendingOrders.length === 0 && polaNBox) {
      next = armPolaNOrders(
        { ...prev, isRunning: true },
        polaNBox,
        combinedBalance,
        polaNConfigRef.current,
        configRef.current,
        polaNBox.lastCandleTimeMs,
      );
      pushToast({
        kind: 'INFO',
        symbol: symLabel,
        title: next.pendingOrders.length > 0 ? 'Pola N AKTIF & Terpasang' : 'Pola N AKTIF (Menunggu)',
        message: next.statusNote,
      });
    } else {
      next = {
        ...prev,
        isRunning: nextRunning,
        statusNote: nextRunning ? 'Pola N AKTIF — menunggu kotak terkonfirmasi.' : 'Pola N DI-PAUSE.',
      };
      pushToast({ kind: 'INFO', symbol: symLabel, title: nextRunning ? 'Pola N AKTIF' : 'Pola N Pause', message: next.statusNote });
    }
    polaNStateRef.current = next;
    setPolaNState(next);
  }, [isRealMode, polaNBox, combinedBalance, selectedSymbol, pushToast]);

  const handleArmPolaNNow = useCallback(() => {
    if (isRealMode) {
      if (!polaNBox || !realAcct) return;
      if (!mt5StatusRef.current?.armed || !mt5StatusRef.current.settings.allowBotsReal) {
        setShowRealMt5Modal(true);
        return;
      }
      const pCfg = polaNConfigRef.current;
      const maxLotGuard = Math.min(
        mt5StatusRef.current.settings.maxLotPerOrder || Infinity,
        realAcct.maxLotPerOrder || Infinity,
      );
      const fire = async (orderType: 'BUY_STOP' | 'SELL_STOP', entry: number, sl: number, tp: number) => {
        const lot = Math.min(maxLotGuard, calcPolaNLot(realAcct.balance, entry, sl, pCfg, configRef.current).lot);
        await dispatchMt5Order({
          action: 'PLACE_PENDING',
          symbol: selectedSymbol,
          orderType,
          side: orderType === 'BUY_STOP' ? 'BUY' : 'SELL',
          volume: lot,
          price: entry,
          sl,
          tp,
          comment: `RFX_POLAN_${orderType === 'BUY_STOP' ? 'B' : 'S'}`,
          tag: 'POLA_N',
          clientOrderId: `polan_now_${selectedSymbol}_${orderType}_${Date.now()}`,
        });
      };
      if (polaNBox.mode === 'STRADDLE_OCO' && pCfg.enableStraddleOco) {
        void fire('BUY_STOP', polaNBox.buyEntry, polaNBox.buySl, polaNBox.buyTp);
        void fire('SELL_STOP', polaNBox.sellEntry, polaNBox.sellSl, polaNBox.sellTp);
      } else if (polaNBox.mode === 'SINGLE_BUY_STOP') {
        void fire('BUY_STOP', polaNBox.buyEntry, polaNBox.buySl, polaNBox.buyTp);
      } else {
        void fire('SELL_STOP', polaNBox.sellEntry, polaNBox.sellSl, polaNBox.sellTp);
      }
      return;
    }
    if (!polaNBox) return;
    const next = armPolaNOrders(
      polaNStateRef.current,
      polaNBox,
      combinedBalance,
      polaNConfigRef.current,
      configRef.current,
      polaNBox.lastCandleTimeMs,
      true,
    );
    polaNStateRef.current = next;
    setPolaNState(next);
    const symLabel = isReplayActiveRef.current ? (replaySymbolRef.current || selectedSymbol) : selectedSymbol;
    pushToast({ kind: 'INFO', symbol: symLabel, title: 'Pola N Dipasang', message: next.statusNote });
  }, [isRealMode, realAcct, dispatchMt5Order, polaNBox, combinedBalance, selectedSymbol, pushToast]);

  const handleDrawPolaNBox = useCallback(() => {
    // Toggle the live native Canvas indicator (and clean out any legacy static polan_* drawing blobs!)
    const legacyCount = drawingsRef.current.filter((d) => String(d.id).startsWith('polan_')).length;
    if (legacyCount > 0) {
      handleDrawingsChange(drawingsRef.current.filter((d) => !String(d.id).startsWith('polan_')));
    }
    setPolaNConfig((prev) => ({ ...prev, showLinesOnChart: !prev.showLinesOnChart }));
  }, [handleDrawingsChange]);

  const polaNVisual = useMemo(
    () => ({
      visible:
        polaNConfig.showLinesOnChart &&
        (activeBotStrategy === 'POLA_N' ||
          realPolaNViewState.isRunning ||
          realPolaNViewState.pendingOrders.length > 0 ||
          realPolaNViewState.positions.length > 0),
      isRunning: realPolaNViewState.isRunning,
      box: polaNBox,
      pendingOrders: realPolaNViewState.pendingOrders,
      positions: realPolaNViewState.positions,
      livePrice: metrics.bid > 0 ? metrics.bid : (polaNBox?.lastClosedPrice ?? 0),
      rrRatio: polaNConfig.rrRatio,
      digits: liveQuote?.digits ?? 2,
      lastCandleTimeMs: candles.length > 0 ? toTimeMs(candles[candles.length - 1].time) : Date.now(),
      statusText: realPolaNViewState.statusNote,
    }),
    [polaNConfig.showLinesOnChart, polaNConfig.rrRatio, activeBotStrategy, realPolaNViewState, polaNBox, metrics.bid, liveQuote?.digits, candles],
  );

  // Exact broker contractSize override passed directly into Chart Replay's OrderPanel
  const activeContractSize = useMemo(() => {
    if (config.brokerSpec?.contractSize && config.brokerSpec.contractSize > 0) {
      return config.brokerSpec.contractSize;
    }
    return getSymbolContractSize(selectedSymbol || 'BTCUSDc');
  }, [config.brokerSpec?.contractSize, selectedSymbol]);

  // Map open positions into TradingViewChart / OrderPanel BacktestTradeRecord format
  const displayedPendingOrders: PendingOrderRecord[] = useMemo(() => {
    if (!isRealMode) return pendingOrders;
    return realSymOrders
      .filter((o) => o.orderType === 'BUY_LIMIT' || o.orderType === 'SELL_LIMIT' || o.orderType === 'BUY_STOP' || o.orderType === 'SELL_STOP')
      .map((o) => {
        const isBuy = o.orderType === 'BUY_LIMIT' || o.orderType === 'BUY_STOP';
        const slDist = o.sl > 0 ? Math.abs(o.openPrice - o.sl) : 0;
        const tpDist = o.tp > 0 ? Math.abs(o.tp - o.openPrice) : 0;
        const rrRatio = slDist > 0 && tpDist > 0 ? tpDist / slDist : 0;
        return {
          id: `mt5ord_${o.ticket}`,
          orderType: o.orderType as 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP',
          side: (isBuy ? 'LONG' : 'SHORT') as TradeSide,
          entryPrice: o.openPrice,
          slPrice: o.sl,
          tpPrice: o.tp,
          volume: o.volume,
          riskAmount: 0,
          targetProfit: 0,
          rrRatio,
          placedTime: new Date(o.setupTimeMs || Date.now()),
        };
      });
  }, [isRealMode, pendingOrders, realSymOrders]);

  const activeOrderTrade: BacktestTradeRecord | null = useMemo(() => {
    if (isRealMode) {
      const rp = realSymPositions[0];
      if (!rp) return null;
      return {
        id: `mt5pos_${rp.ticket}`,
        tradeNumber: rp.ticket,
        side: rp.side === 'BUY' ? 'LONG' : 'SHORT',
        entryPrice: rp.openPrice,
        entryTime: new Date(rp.openTimeMs || Date.now()),
        slPrice: rp.sl || 0,
        tpPrice: rp.tp || 0,
        volume: rp.volume,
        riskAmount: 0,
        pnl: accountToUsd(rp.profit + rp.swap, config),
        exitPrice: null,
        exitTime: null,
        exitReason: null,
        rr: null,
        status: 'OPEN',
      };
    }
    const p = simState.positions[0];
    if (!p) return null;
    const sltp = positionSlTp[p.id];
    const refClose = p.side === 'BUY' ? metrics.bid : metrics.ask;
    const pnl = calcPositionPnl(p.side, p.openPrice, refClose, p.lot, config);
    return {
      id: p.id,
      tradeNumber: p.layer,
      side: p.side === 'BUY' ? 'LONG' : 'SHORT',
      entryPrice: p.openPrice,
      entryTime: new Date(p.openTime),
      slPrice: sltp?.slPrice ?? 0,
      tpPrice: sltp?.tpPrice ?? 0,
      volume: p.lot,
      riskAmount: 0,
      pnl: pnl.pnlUsd,
      exitPrice: null,
      exitTime: null,
      exitReason: null,
      rr: null,
      status: 'OPEN',
    };
  }, [isRealMode, realSymPositions, simState.positions, positionSlTp, metrics.bid, metrics.ask, config]);

  const activeChartTrades = useMemo(() => {
    if (isRealMode) {
      return realSymPositions.map((p) => ({
        id: `mt5pos_${p.ticket}`,
        side: (p.side === 'BUY' ? 'LONG' : 'SHORT') as TradeSide,
        entryPrice: p.openPrice,
        slPrice: p.sl || 0,
        tpPrice: p.tp || 0,
        volume: p.volume,
      }));
    }
    return simState.positions.map((p) => {
      const sltp = positionSlTp[p.id];
      return {
        id: p.id,
        side: (p.side === 'BUY' ? 'LONG' : 'SHORT') as TradeSide,
        entryPrice: p.openPrice,
        slPrice: sltp?.slPrice ?? 0,
        tpPrice: sltp?.tpPrice ?? 0,
        volume: p.lot,
      };
    });
  }, [isRealMode, realSymPositions, simState.positions, positionSlTp]);

  // Live Bid/Ask + Martingale Grid/BE/TP/SL lines rendered via reused Map in TradingViewChart
  const overlayLines: ChartOverlayLine[] = useMemo(() => {
    const lines: ChartOverlayLine[] = [];
    if (metrics.bid <= 0) return lines;
    const fmtCompact = (val: number) => {
      const sign = val >= 0 ? '+' : '-';
      const abs = Math.abs(val);
      if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
      if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
      return `${sign}${abs.toFixed(0)}`;
    };

    if (config.showBidAskLines) {
      lines.push({
        id: 'BID',
        price: metrics.bid,
        color: '#DC2626',
        lineWidth: 1,
        lineStyle: 'dotted',
        axisLabelVisible: true,
        title: 'BID',
      });
      lines.push({
        id: 'ASK',
        price: metrics.ask,
        color: '#2563EB',
        lineWidth: 1,
        lineStyle: 'dotted',
        axisLabelVisible: true,
        title: 'ASK',
      });
    }

    if (config.showGridLines) {
      for (const basket of [realMartingaleViewMetrics.buyBasket, realMartingaleViewMetrics.sellBasket]) {
        if (!basket) continue;
        // Skip phantom Grid/Martingale basket TP/SL/G# lines for purely manual positions with their own SL/TP
        if (!isRealMode && basket.positions.every((p) => p.entryKind === 'MANUAL' || Boolean(positionSlTp[p.id]))) {
          continue;
        }
        lines.push({
          id: `${basket.side}_BE`,
          price: basket.avgEntry,
          color: '#D97706',
          lineWidth: 1,
          lineStyle: 'dashed',
          axisLabelVisible: true,
          title: `BE ${basket.totalLot.toFixed(2)}L`,
        });
        if (basket.tpPrice !== null) {
          lines.push({
            id: `${basket.side}_TP`,
            price: basket.tpPrice,
            color: '#059669',
            lineWidth: 1,
            lineStyle: 'solid',
            axisLabelVisible: true,
            title: `TP ${fmtCompact(basket.tpEstimatedPnlAccount ?? 0)}`,
          });
        }
        if (basket.slPrice !== null) {
          lines.push({
            id: `${basket.side}_SL`,
            price: basket.slPrice,
            color: '#EA580C',
            lineWidth: 1,
            lineStyle: 'solid',
            axisLabelVisible: true,
            title: `SL ${fmtCompact(basket.slEstimatedPnlAccount ?? 0)}`,
          });
        }
        if (basket.nextGridPrice !== null && basket.nextGridLot !== null) {
          lines.push({
            id: `${basket.side}_GRID`,
            price: basket.nextGridPrice,
            color: '#7C3AED',
            lineWidth: 2,
            lineStyle: 'dashed',
            axisLabelVisible: true,
            title: `G#${basket.gridLayers + 1} ${basket.nextGridLot.toFixed(2)}L`,
          });
          // Preview up to 2 more upcoming martingale layers so next spacing/lots stay clearly visible on chart
          let prevPx = basket.nextGridPrice;
          for (let extra = 2; extra <= 3; extra++) {
            const targetLayer = basket.gridLayers + extra;
            if (targetLayer > config.maxLayers) break;
            const stepPx = computeStepPriceForNextLayer(targetLayer - 1, config);
            if (stepPx <= 0) break;
            prevPx = basket.side === 'BUY' ? prevPx - stepPx : prevPx + stepPx;
            const exLot = computeLotForLayer(targetLayer, config);
            lines.push({
              id: `${basket.side}_GRID_${targetLayer}`,
              price: prevPx,
              color: '#A78BFA',
              lineWidth: 1,
              lineStyle: 'dotted',
              axisLabelVisible: true,
              title: `G#${targetLayer} ${exLot.toFixed(2)}L`,
            });
          }
        }
        if (basket.nextStopPrice !== null && basket.nextStopLot !== null) {
          lines.push({
            id: `${basket.side}_STOP`,
            price: basket.nextStopPrice,
            color: '#0284C7',
            lineWidth: 1,
            lineStyle: 'dashed',
            axisLabelVisible: true,
            title: `${basket.side === 'BUY' ? 'B-STOP' : 'S-STOP'} ${basket.nextStopLot.toFixed(2)}L`,
          });
        }
      }
    }
    const pnLines = buildPolaNOverlayLines(realPolaNViewState, polaNBox, polaNConfig);
    for (const pl of pnLines) {
      lines.push({
        id: pl.id,
        price: pl.price,
        color: pl.color,
        lineWidth: pl.lineWidth ?? 1,
        lineStyle: pl.lineStyle ?? 'dashed',
        axisLabelVisible: pl.axisLabelVisible ?? true,
        title: pl.title,
      });
    }
    const twLines = buildTimedWindowOverlayLines(timedState, timedConfig, timedEmaSnap);
    for (const tl of twLines) {
      lines.push(tl);
    }
    return lines;
  }, [metrics, realMartingaleViewMetrics, config, realPolaNViewState, polaNBox, polaNConfig, timedState, timedConfig, timedEmaSnap, isRealMode, positionSlTp]);

  // ── Handlers for Chart Replay's OrderPanel + AI Copilot + Martingale ──
  const handleOrderPanelOpenTrade = useCallback(
    (trade: { side: TradeSide; entryPrice: number; slPrice: number; tpPrice: number; volume: number; riskAmount: number }) => {
      if (isRealMode) {
        if (!mt5StatusRef.current?.armed) {
          setShowRealMt5Modal(true);
          pushToast({ kind: 'INFO', symbol: selectedSymbol, title: 'Aktifkan ARM MT5 dulu sebelum order real' });
          return;
        }
        const side: 'BUY' | 'SELL' = trade.side === 'LONG' ? 'BUY' : 'SELL';
        void dispatchMt5Order({
          action: 'OPEN_MARKET',
          symbol: selectedSymbol,
          side,
          volume: Math.max(0.01, trade.volume || 0.01),
          sl: trade.slPrice > 0 ? trade.slPrice : 0,
          tp: trade.tpPrice > 0 ? trade.tpPrice : 0,
          comment: 'RFX_MANUAL',
          tag: 'MANUAL',
          clientOrderId: `man_mkt_${selectedSymbol}_${side}_${Date.now()}`,
        });
        setPlannedTrade(null);
        setControlledEntryPrice(null);
        setControlledSlPrice(null);
        setControlledTpPrice(null);
        return;
      }
      const cfg = configRef.current;
      const q = liveQuoteRef.current;
      if (!q || q.bid <= 0) return;
      const side: MartingaleSide = trade.side === 'LONG' ? 'BUY' : 'SELL';
      const effectiveAsk = useBrokerSpreadRef.current ? q.ask : q.bid + cfg.spreadPoints * cfg.pointSize;
      const rawFill = side === 'BUY' ? effectiveAsk : q.bid;
      const fill = applySlippage(side, true, rawFill, cfg.slippagePoints, cfg.pointSize);
      const minLot = cfg.brokerSpec?.minLot && cfg.brokerSpec.minLot > 0 ? cfg.brokerSpec.minLot : 0.01;
      const lot = Math.max(minLot, trade.volume || minLot);
      const margin = calcPositionMargin(fill, lot, cfg);

      const posId = `pos_${Date.now()}_${posSeqRef.current++}`;
      if (trade.slPrice > 0 || trade.tpPrice > 0) {
        const sltp = {
          slPrice: trade.slPrice > 0 ? trade.slPrice : null,
          tpPrice: trade.tpPrice > 0 ? trade.tpPrice : null,
        };
        positionSlTpRef.current = { ...positionSlTpRef.current, [posId]: sltp };
        setPositionSlTp((prev) => ({ ...prev, [posId]: sltp }));
      }

      setSimState((prev) => ({
        ...prev,
        positions: [
          ...prev.positions,
          {
            id: posId,
            side,
            layer: 1,
            lot,
            openPrice: fill,
            openTime: new Date(q.timeMs).toISOString(),
            marginAccount: margin,
            entryKind: 'MANUAL',
          },
        ],
        seq: prev.seq + 1,
        statusNote: `Order ${side} ${lot}L @ ${fill.toFixed(q.digits)}`,
      }));
      setPlannedTrade(null);
      setControlledEntryPrice(null);
      setControlledSlPrice(null);
      setControlledTpPrice(null);
      pushToast({
        kind: 'ENTRY',
        symbol: selectedSymbol,
        title: `${side} Executed`,
        side: trade.side,
        price: fill,
        lotSize: lot,
      });
    },
    [isRealMode, selectedSymbol, dispatchMt5Order, pushToast],
  );

  const handleOrderPanelPlacePending = useCallback(
    (order: { orderType: OrderExecutionType; side: TradeSide; entryPrice: number; slPrice: number; tpPrice: number; volume: number; riskAmount: number }) => {
      if (order.orderType === 'MARKET_BUY' || order.orderType === 'MARKET_SELL') {
        handleOrderPanelOpenTrade(order);
        return;
      }
      if (isRealMode) {
        if (!mt5StatusRef.current?.armed) {
          setShowRealMt5Modal(true);
          pushToast({ kind: 'INFO', symbol: selectedSymbol, title: 'Aktifkan ARM MT5 dulu sebelum pending real' });
          return;
        }
        void dispatchMt5Order({
          action: 'PLACE_PENDING',
          symbol: selectedSymbol,
          orderType: order.orderType,
          side: order.side === 'LONG' ? 'BUY' : 'SELL',
          volume: Math.max(0.01, order.volume || 0.01),
          price: order.entryPrice,
          sl: order.slPrice > 0 ? order.slPrice : 0,
          tp: order.tpPrice > 0 ? order.tpPrice : 0,
          comment: 'RFX_MANUAL',
          tag: 'MANUAL',
          clientOrderId: `man_pend_${selectedSymbol}_${order.orderType}_${Date.now()}`,
        });
        setPlannedTrade(null);
        setControlledEntryPrice(null);
        setControlledSlPrice(null);
        setControlledTpPrice(null);
        return;
      }
      const id = `po_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const slDist = order.slPrice > 0 ? Math.abs(order.entryPrice - order.slPrice) : 0;
      const tpDist = order.tpPrice > 0 ? Math.abs(order.tpPrice - order.entryPrice) : 0;
      const rrRatio = slDist > 0 && tpDist > 0 ? tpDist / slDist : 0;
      const record: PendingOrderRecord = {
        id,
        orderType: order.orderType,
        side: order.side,
        entryPrice: order.entryPrice,
        slPrice: order.slPrice,
        tpPrice: order.tpPrice,
        volume: order.volume,
        riskAmount: order.riskAmount,
        targetProfit: rrRatio > 0 ? order.riskAmount * rrRatio : 0,
        rrRatio,
        placedTime: new Date(),
      };
      pendingOrdersRef.current = [...pendingOrdersRef.current, record];
      setPendingOrders(pendingOrdersRef.current);
      setPlannedTrade(null);
      setControlledEntryPrice(null);
      setControlledSlPrice(null);
      setControlledTpPrice(null);
      pushToast({
        kind: 'INFO',
        symbol: selectedSymbol,
        title: `${order.orderType.replace('_', ' ')} Placed`,
        side: order.side,
        price: order.entryPrice,
        lotSize: order.volume,
      });
    },
    [isRealMode, selectedSymbol, dispatchMt5Order, pushToast, handleOrderPanelOpenTrade],
  );

  const handleOrderPanelPlannedTradeChange = useCallback((next: PlannedOrderPreview | null) => {
    if (isVisualOrderActiveRef.current) return;
    setPlannedTrade(next);
  }, []);

  const handlePlannedOrderChange = useCallback(
    (newPlanned: { entryPrice: number; slPrice: number; tpPrice: number; lotSize?: number }) => {
      setControlledEntryPrice(newPlanned.entryPrice);
      setControlledSlPrice(newPlanned.slPrice);
      setControlledTpPrice(newPlanned.tpPrice);

      setPlannedTrade((prev) => {
        if (!prev) return prev;
        const cfg = configRef.current;
        const currentUsdBal = accountToUsd(simState.balance, cfg);
        const hasSL = newPlanned.slPrice > 0;
        const hasTP = newPlanned.tpPrice > 0;
        const slDist = hasSL ? Math.abs(newPlanned.entryPrice - newPlanned.slPrice) : 0;
        const tpDist = hasTP ? Math.abs(newPlanned.tpPrice - newPlanned.entryPrice) : 0;
        const side: TradeSide = prev.side === 'BUY' ? 'LONG' : 'SHORT';

        const rr = hasSL && hasTP
          ? calculateRR(side, newPlanned.entryPrice, newPlanned.slPrice, newPlanned.tpPrice)
          : { isValid: true, rr: 0 };

        let lotSize: number;
        let riskAmount: number;
        if (newPlanned.lotSize != null && newPlanned.lotSize > 0) {
          lotSize = newPlanned.lotSize;
          riskAmount = hasSL && slDist > 0 ? lotSize * slDist * activeContractSize : (currentUsdBal * riskPercent) / 100;
        } else {
          riskAmount = (currentUsdBal * riskPercent) / 100;
          lotSize = hasSL && slDist > 0
            ? calculatePositionSize(currentUsdBal, riskPercent, newPlanned.entryPrice, newPlanned.slPrice, activeContractSize)
            : 0.01;
        }

        const targetProfit = hasTP && lotSize > 0
          ? lotSize * tpDist * activeContractSize
          : rr.isValid && hasSL && hasTP ? riskAmount * rr.rr : 0;

        const q = liveQuoteRef.current;
        const effAsk = q ? (useBrokerSpreadRef.current ? q.ask : q.bid + cfg.spreadPoints * cfg.pointSize) : 0;
        const currentP = (side === 'LONG' ? (effAsk || q?.bid) : q?.bid) || candles[candles.length - 1]?.close || 0;
        const direction: OrderDirection = prev.side === 'BUY' ? 'BUY' : 'SELL';
        const effClassification = getEffectiveOrderType({
          direction,
          entryPrice: newPlanned.entryPrice,
          marketPrice: currentP,
          symbol: selectedSymbol || 'BTCUSDc',
        });
        const orderType = effClassification.orderType;
        const validation = validateOrderPrices(
          orderType,
          currentP,
          newPlanned.entryPrice,
          newPlanned.slPrice,
          newPlanned.tpPrice,
          selectedSymbol || 'BTCUSDc',
        );

        return {
          ...prev,
          orderType,
          entryPrice: newPlanned.entryPrice,
          slPrice: newPlanned.slPrice,
          tpPrice: newPlanned.tpPrice,
          lotSize: lotSize > 0 ? lotSize : 0.01,
          riskAmount,
          targetProfit,
          rrRatio: rr.isValid && hasSL && hasTP ? rr.rr : 0,
          hasSL,
          hasTP,
          isValid: validation.isValid,
          validationError: validation.error,
        };
      });
    },
    [activeContractSize, candles, riskPercent, selectedSymbol, simState.balance],
  );

  const handleSubmitVisualOrder = useCallback(
    (tradeParams: {
      orderType?: OrderExecutionType;
      side: TradeSide;
      entryPrice: number;
      slPrice: number;
      tpPrice: number;
      volume: number;
      riskAmount: number;
    }) => {
      const hasSL = tradeParams.slPrice > 0;
      const hasTP = tradeParams.tpPrice > 0;
      const rrCalc = hasSL && hasTP
        ? calculateRR(tradeParams.side, tradeParams.entryPrice, tradeParams.slPrice, tradeParams.tpPrice)
        : { isValid: true, rr: 0 };

      const direction: OrderDirection = tradeParams.side === 'LONG' ? 'BUY' : 'SELL';
      const q = liveQuoteRef.current;
      const cfg = configRef.current;
      const effAsk = q ? (useBrokerSpreadRef.current ? q.ask : q.bid + cfg.spreadPoints * cfg.pointSize) : 0;
      const currentP = (tradeParams.side === 'LONG' ? (effAsk || q?.bid) : q?.bid) || candles[candles.length - 1]?.close || 0;
      const effectiveClassification = getEffectiveOrderType({
        direction,
        entryPrice: tradeParams.entryPrice,
        marketPrice: currentP,
        symbol: selectedSymbol || 'BTCUSDc',
      });
      const resolvedType = effectiveClassification.orderType;
      const validation = validateOrderPrices(
        resolvedType,
        currentP,
        tradeParams.entryPrice,
        tradeParams.slPrice,
        tradeParams.tpPrice,
        selectedSymbol || 'BTCUSDc',
      );

      setTradeSide(tradeParams.side);
      setPlannedTrade({
        orderType: resolvedType,
        side: direction,
        entryPrice: tradeParams.entryPrice,
        slPrice: tradeParams.slPrice,
        tpPrice: tradeParams.tpPrice,
        lotSize: tradeParams.volume,
        riskAmount: tradeParams.riskAmount,
        targetProfit: rrCalc.isValid && hasSL && hasTP ? tradeParams.riskAmount * rrCalc.rr : 0,
        rrRatio: rrCalc.isValid && hasSL && hasTP ? rrCalc.rr : 0,
        hasSL,
        hasTP,
        isValid: validation.isValid,
        validationError: validation.error,
      });
      setControlledEntryPrice(tradeParams.entryPrice);
      setControlledSlPrice(tradeParams.slPrice);
      setControlledTpPrice(tradeParams.tpPrice);
      isVisualOrderActiveRef.current = true;
      setIsVisualOrderActive(true);
      setMobileNav('chart');
    },
    [candles, selectedSymbol],
  );

  const handleConfirmVisualOrder = useCallback(() => {
    if (!plannedTrade) return;
    const editingId = editingPendingOrderIdRef.current;
    editingPendingOrderIdRef.current = null;
    originalPendingOrderRef.current = null;
    const payload = {
      orderType: plannedTrade.orderType,
      side: (plannedTrade.side === 'BUY' ? 'LONG' : 'SHORT') as TradeSide,
      entryPrice: plannedTrade.entryPrice,
      slPrice: plannedTrade.slPrice || 0,
      tpPrice: plannedTrade.tpPrice || 0,
      volume: plannedTrade.lotSize || 0.01,
      riskAmount: plannedTrade.riskAmount || 0,
    };
    if (isRealMode && editingId && editingId.startsWith('mt5ord_')) {
      const ticket = Number(editingId.replace('mt5ord_', ''));
      if (ticket > 0) {
        void dispatchMt5Order({
          action: 'MODIFY_ORDER',
          symbol: selectedSymbol,
          ticket,
          price: payload.entryPrice,
          sl: payload.slPrice,
          tp: payload.tpPrice,
          tag: 'MANUAL',
        });
      }
    } else if (payload.orderType && payload.orderType !== 'MARKET_BUY' && payload.orderType !== 'MARKET_SELL') {
      handleOrderPanelPlacePending({ ...payload, orderType: payload.orderType });
    } else {
      handleOrderPanelOpenTrade(payload);
    }
    isVisualOrderActiveRef.current = false;
    setIsVisualOrderActive(false);
    setPlannedTrade(null);
    setControlledEntryPrice(null);
    setControlledSlPrice(null);
    setControlledTpPrice(null);
  }, [plannedTrade, isRealMode, selectedSymbol, dispatchMt5Order, handleOrderPanelOpenTrade, handleOrderPanelPlacePending]);

  const handleCancelVisualOrder = useCallback(() => {
    if (editingPendingOrderIdRef.current && originalPendingOrderRef.current) {
      const orig = originalPendingOrderRef.current;
      const restored = [...pendingOrdersRef.current.filter((p) => p.id !== orig.id), orig];
      pendingOrdersRef.current = restored;
      setPendingOrders(restored);
      editingPendingOrderIdRef.current = null;
      originalPendingOrderRef.current = null;
    }
    isVisualOrderActiveRef.current = false;
    setIsVisualOrderActive(false);
    setPlannedTrade(null);
    setControlledEntryPrice(null);
    setControlledSlPrice(null);
    setControlledTpPrice(null);
  }, []);

  const handlePickChartEntry = useCallback(
    (orderType: OrderExecutionType) => {
      const { direction } = deconstructOrderType(orderType);
      const side: TradeSide = direction === 'BUY' ? 'LONG' : 'SHORT';
      const currentP = liveQuoteRef.current?.bid || candles[candles.length - 1]?.close || 0;
      const entry = controlledEntryPrice && controlledEntryPrice > 0 ? controlledEntryPrice : currentP;
      if (entry <= 0) return;

      const d = liveQuoteRef.current?.digits ?? 2;
      const factor = Math.pow(10, d);
      const { slDistance } = calculateAdaptiveOffsets(candles, entry, selectedSymbol || 'BTCUSDc');
      const sl = controlledSlPrice && controlledSlPrice > 0
        ? controlledSlPrice
        : direction === 'BUY' ? entry - slDistance : entry + slDistance;
      const tp = controlledTpPrice && controlledTpPrice > 0
        ? controlledTpPrice
        : calculateTPFromRR(side, entry, sl, 2.0);
      const roundedSL = Math.round(sl * factor) / factor;
      const roundedTP = Math.round(tp * factor) / factor;
      const currentUsdBal = accountToUsd(simState.balance, configRef.current);
      const calcLots = calculatePositionSize(currentUsdBal, riskPercent, entry, roundedSL, activeContractSize);

      handleSubmitVisualOrder({
        orderType,
        side,
        entryPrice: entry,
        slPrice: roundedSL,
        tpPrice: roundedTP,
        volume: calcLots > 0 ? calcLots : 0.01,
        riskAmount: (currentUsdBal * riskPercent) / 100,
      });
    },
    [candles, controlledEntryPrice, controlledSlPrice, controlledTpPrice, selectedSymbol, simState.balance, riskPercent, activeContractSize, handleSubmitVisualOrder],
  );

  const handleModifyActiveTrade = useCallback(
    (tradeId: string, updates: { slPrice?: number; tpPrice?: number }) => {
      if (isRealMode && tradeId.startsWith('mt5pos_')) {
        const ticket = Number(tradeId.replace('mt5pos_', ''));
        if (ticket > 0) {
          void dispatchMt5Order({
            action: 'MODIFY_POSITION',
            symbol: selectedSymbol,
            ticket,
            sl: updates.slPrice !== undefined ? Math.max(0, updates.slPrice) : undefined,
            tp: updates.tpPrice !== undefined ? Math.max(0, updates.tpPrice) : undefined,
            tag: 'MANUAL',
          });
        }
        return;
      }
      const prev = positionSlTpRef.current[tradeId] || { slPrice: null, tpPrice: null };
      const next = {
        slPrice: updates.slPrice !== undefined ? (updates.slPrice > 0 ? updates.slPrice : null) : prev.slPrice,
        tpPrice: updates.tpPrice !== undefined ? (updates.tpPrice > 0 ? updates.tpPrice : null) : prev.tpPrice,
      };
      positionSlTpRef.current = { ...positionSlTpRef.current, [tradeId]: next };
      setPositionSlTp({ ...positionSlTpRef.current });
      const dbPosId = lastSyncedPosMapRef.current.get(tradeId)?.dbId || tradeId;
      if (!isReplayActiveRef.current) {
        void apiFetch(apiUrl('/live-terminal/trade/modify'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            positionId: dbPosId,
            stopLoss: next.slPrice,
            takeProfit: next.tpPrice,
          }),
        }).catch(() => {});
      }
      pushToast({ kind: 'INFO', symbol: isReplayActiveRef.current ? replaySymbolRef.current : selectedSymbol, title: 'SL/TP Updated', message: `SL: ${next.slPrice ?? '—'} | TP: ${next.tpPrice ?? '—'}` });
    },
    [isRealMode, selectedSymbol, dispatchMt5Order, pushToast],
  );

  const handleCancelPendingOrder = useCallback((id: string) => {
    if (isRealMode && id.startsWith('mt5ord_')) {
      const ticket = Number(id.replace('mt5ord_', ''));
      if (ticket > 0) {
        void dispatchMt5Order({ action: 'CANCEL_ORDER', symbol: selectedSymbol, ticket, tag: 'MANUAL' });
      }
      return;
    }
    const next = pendingOrdersRef.current.filter((p) => p.id !== id);
    pendingOrdersRef.current = next;
    setPendingOrders(next);
    if (editingPendingOrderIdRef.current === id) {
      editingPendingOrderIdRef.current = null;
      originalPendingOrderRef.current = null;
      isVisualOrderActiveRef.current = false;
      setIsVisualOrderActive(false);
      setPlannedTrade(null);
      setControlledEntryPrice(null);
      setControlledSlPrice(null);
      setControlledTpPrice(null);
    }
  }, [isRealMode, selectedSymbol, dispatchMt5Order]);

  const handleEditPendingOrder = useCallback((orderOrId: PendingOrderRecord | string) => {
    const sourceList = isRealMode ? displayedPendingOrders : pendingOrdersRef.current;
    const order = typeof orderOrId === 'string'
      ? sourceList.find((p) => p.id === orderOrId)
      : orderOrId;
    if (!order) return;
    editingPendingOrderIdRef.current = order.id;
    originalPendingOrderRef.current = order;
    if (!isRealMode) {
      const remaining = pendingOrdersRef.current.filter((p) => p.id !== order.id);
      pendingOrdersRef.current = remaining;
      setPendingOrders(remaining);
    }
    setOrderTypeOverride(order.orderType);
    handleSubmitVisualOrder({
      orderType: order.orderType,
      side: order.side,
      entryPrice: order.entryPrice,
      slPrice: order.slPrice,
      tpPrice: order.tpPrice,
      volume: order.volume,
      riskAmount: order.riskAmount,
    });
    pushToast({
      kind: 'INFO',
      symbol: selectedSymbol,
      title: 'EDIT PENDING ORDER',
      message: `Geser level ${order.orderType.replace('_', ' ')} pada chart lalu tekan Confirm Order.`,
    });
  }, [isRealMode, displayedPendingOrders, handleSubmitVisualOrder, pushToast, selectedSymbol]);

  const handleApplyAiSignal = useCallback((signal: AiCopilotSignal) => {
    if (signal.action === 'WAIT') return;
    const side: TradeSide = signal.action === 'BUY' ? 'LONG' : 'SHORT';
    setTradeSide(side);
    const otMap: Record<string, OrderExecutionType> = {
      MARKET: side === 'LONG' ? 'MARKET_BUY' : 'MARKET_SELL',
      BUY_LIMIT: 'BUY_LIMIT',
      SELL_LIMIT: 'SELL_LIMIT',
      BUY_STOP: 'BUY_STOP',
      SELL_STOP: 'SELL_STOP',
    };
    const ot = otMap[signal.orderType || 'MARKET'];
    setOrderTypeOverride(ot);
    if (signal.entryPrice && signal.entryPrice > 0) setControlledEntryPrice(signal.entryPrice);
    if (signal.slPrice && signal.slPrice > 0) setControlledSlPrice(signal.slPrice);
    if (signal.tpPrice && signal.tpPrice > 0) setControlledTpPrice(signal.tpPrice);
    if (signal.riskPercent && signal.riskPercent > 0) setRiskPercent(signal.riskPercent);

    const entry = signal.entryPrice || liveQuoteRef.current?.bid || 0;
    if (entry > 0) {
      const currentUsdBal = accountToUsd(simState.balance, configRef.current);
      const rPct = signal.riskPercent && signal.riskPercent > 0 ? signal.riskPercent : riskPercent;
      const sl = signal.slPrice || 0;
      const tp = signal.tpPrice || 0;
      const lot = sl > 0 ? calculatePositionSize(currentUsdBal, rPct, entry, sl, activeContractSize) : 0.01;
      handleSubmitVisualOrder({
        orderType: ot,
        side,
        entryPrice: entry,
        slPrice: sl,
        tpPrice: tp,
        volume: lot > 0 ? lot : 0.01,
        riskAmount: (currentUsdBal * rPct) / 100,
      });
    }
    pushToast({ kind: 'INFO', symbol: selectedSymbol, title: `AI Signal: ${signal.setupName}`, side });
  }, [selectedSymbol, pushToast, simState.balance, riskPercent, activeContractSize, handleSubmitVisualOrder]);

  const handleSelectSymbol = useCallback(
    async (sym: string, sourceHint: 'mt5' | 'simulator') => {
      const target = sym.trim();
      if (!target) return;
      saveLastSymbol(target);

      if (target.toLowerCase() !== selectedSymbol.toLowerCase()) {
        for (const t of pendingTimersRef.current.values()) clearTimeout(t);
        pendingTimersRef.current.clear();
        pendingExecsRef.current = [];
        setPendingExecCount(0);
        setPendingOrders([]);
        pendingOrdersRef.current = [];
        setPositionSlTp({});
        positionSlTpRef.current = {};
        setPlannedTrade(null);
        isVisualOrderActiveRef.current = false;
        setIsVisualOrderActive(false);
        editingPendingOrderIdRef.current = null;
        originalPendingOrderRef.current = null;
        setControlledEntryPrice(null);
        setControlledSlPrice(null);
        setControlledTpPrice(null);

        liveQuoteRef.current = null;
        lastReceivedAtRef.current = 0;
        lastServerReceivedAtRef.current = 0;
        barsRef.current = [];
        setCandles([]);
        setLiveQuote(null);
        setTickAgeMs(0);
        setAwaitingBars(true);

        skipDbDiffRef.current = true;
        hydratedSymbolRef.current = '';
        lastSyncedPosMapRef.current.clear();
        const cleanCfg: MartingaleConfig = { ...configRef.current, brokerSpec: null };
        setConfig(cleanCfg);
        setSimState((prev) => ({
          ...createInitialMartingaleState(cleanCfg),
          balance: prev.balance,
          initialBalance: prev.initialBalance,
          history: prev.history,
          statusNote: `Beralih ke ${target} — menunggu data MT5...`,
        }));
        setSelectedSymbol(target);
      }

      if (sourceHint === 'mt5') {
        try {
          await apiFetch(apiUrl('/live-quotes/subscribe'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ symbol: target, seed: true }),
          });
        } catch {
          // ignore transient error
        }
      }
    },
    [selectedSymbol, hydrateAccountFromDb],
  );

  const handleToggleSimulator = async () => {
    try {
      const res = await apiFetch(apiUrl('/live-quotes/simulator'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          simulatorRunning
            ? { action: 'stop' }
            : { action: 'start', symbol: 'BTCUSDc', basePrice: 46811.41, spreadPoints: 640, intervalMs: 250 },
        ),
      });
      if (res.ok) {
        const json = await res.json();
        setSimulatorRunning(Boolean(json.running));
        if (json.running) {
          saveLastSymbol(json.symbol || 'BTCUSDc');
          setSelectedSymbol(json.symbol || 'BTCUSDc');
        }
        void fetchSymbols();
      }
    } catch {
      // ignore
    }
  };

  const handleConfigChange = useCallback((patch: Partial<MartingaleConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleBot = useCallback(() => {
    if (isRealMode) {
      if (!mt5StatusRef.current?.armed || !mt5StatusRef.current.settings.allowBotsReal) {
        setShowRealMt5Modal(true);
        pushToast({ kind: 'INFO', symbol: selectedSymbol, title: 'Aktifkan ARM & Izinkan Bot Real dulu' });
        return;
      }
      setRealGridRunning((prev) => {
        const next = !prev;
        if (next) realGridLastActionAtRef.current = 0;
        pushToast({
          kind: 'INFO',
          symbol: selectedSymbol,
          title: next ? 'REAL Grid/Martingale AKTIF' : 'REAL Grid/Martingale PAUSED',
        });
        return next;
      });
      return;
    }
    setSimState((prev) => {
      const nextRunning = !prev.isRunning;
      if (nextRunning && prev.positions.length === 0 && prev.lastBid > 0) {
        let next: MartingaleState = { ...prev, isRunning: true };
        const sides: MartingaleSide[] = configRef.current.direction === 'BOTH' ? ['BUY', 'SELL'] : [configRef.current.direction];
        for (const s of sides) {
          next = openManualSeed(next, s, configRef.current, prev.lastCandleTime ?? undefined);
        }
        return { ...next, statusNote: `Bot LIVE RUNNING (${configRef.current.direction})` };
      }
      return {
        ...prev,
        isRunning: nextRunning,
        statusNote: nextRunning ? 'Bot LIVE RUNNING — menunggu tick...' : 'Bot PAUSED — posisi virtual tetap dijaga SL/TP.',
      };
    });
  }, [isRealMode, selectedSymbol, pushToast]);

  const handleManualEntry = useCallback((side: MartingaleSide, customLot?: number) => {
    if (isRealMode) {
      if (!mt5StatusRef.current?.armed) {
        setShowRealMt5Modal(true);
        return;
      }
      const lot = Math.max(0.01, customLot ?? configRef.current.baseLot ?? 0.01);
      void dispatchMt5Order({
        action: 'OPEN_MARKET',
        symbol: selectedSymbol,
        side,
        volume: lot,
        comment: `RFX_GRID_${side}_MAN`,
        tag: 'MANUAL',
        clientOrderId: `man_btn_${selectedSymbol}_${side}_${Date.now()}`,
      });
      return;
    }
    if (customLot && customLot > 0) {
      const q = liveQuoteRef.current;
      const fillPx = q ? (side === 'BUY' ? q.ask : q.bid) : 0;
      if (fillPx <= 0) return;
      handleOrderPanelOpenTrade({
        side: side === 'BUY' ? 'LONG' : 'SHORT',
        entryPrice: fillPx,
        slPrice: 0,
        tpPrice: 0,
        volume: customLot,
        riskAmount: 0,
      });
      return;
    }
    schedulePendingOrRunNow({ kind: 'OPEN', side });
  }, [isRealMode, selectedSymbol, dispatchMt5Order, schedulePendingOrRunNow, handleOrderPanelOpenTrade]);

  const handleManualCloseAll = useCallback(() => {
    if (isRealMode) {
      void dispatchMt5Order({
        action: 'CLOSE_ALL',
        symbol: selectedSymbol,
        onlyMagic: mt5StatusRef.current?.settings?.onlyMagicForCloseAll ?? true,
        tag: 'KILL',
      });
      return;
    }
    schedulePendingOrRunNow({ kind: 'CLOSE_ALL' });
  }, [isRealMode, selectedSymbol, dispatchMt5Order, schedulePendingOrRunNow]);

  const handleManualCloseSide = useCallback((side: MartingaleSide) => {
    if (isRealMode) {
      void dispatchMt5Order({
        action: 'CLOSE_SIDE',
        symbol: selectedSymbol,
        side,
        onlyMagic: mt5StatusRef.current?.settings?.onlyMagicForCloseAll ?? true,
        tag: 'MANUAL',
      });
      return;
    }
    schedulePendingOrRunNow({ kind: 'CLOSE_SIDE', side });
  }, [isRealMode, selectedSymbol, dispatchMt5Order, schedulePendingOrRunNow]);

  const handleClosePosition = useCallback((posId: string) => {
    if (isRealMode && posId.startsWith('mt5pos_')) {
      const ticket = Number(posId.replace('mt5pos_', ''));
      if (ticket > 0) {
        void dispatchMt5Order({ action: 'CLOSE_POSITION', symbol: selectedSymbol, ticket, tag: 'MANUAL' });
      }
      return;
    }
    schedulePendingOrRunNow({ kind: 'CLOSE_ONE', posId });
  }, [isRealMode, selectedSymbol, dispatchMt5Order, schedulePendingOrRunNow]);

  const handleReset = useCallback(() => {
    for (const t of pendingTimersRef.current.values()) clearTimeout(t);
    pendingTimersRef.current.clear();
    pendingExecsRef.current = [];
    setPendingExecCount(0);
    setPendingOrders([]);
    pendingOrdersRef.current = [];
    setPositionSlTp({});
    positionSlTpRef.current = {};
    isVisualOrderActiveRef.current = false;
    setIsVisualOrderActive(false);
    setPlannedTrade(null);
    setControlledEntryPrice(null);
    setControlledSlPrice(null);
    setControlledTpPrice(null);
    editingPendingOrderIdRef.current = null;
    originalPendingOrderRef.current = null;
    lastSyncedPosMapRef.current.clear();
    skipDbDiffRef.current = true;
    const freshSpec = getAccountSpec(configRef.current);
    setSimState((prev) => createInitialMartingaleState(configRef.current, prev.lastBid, prev.lastCandleTime));
    if (dbAccountId && !isReplayActiveRef.current) {
      void apiFetch(apiUrl('/live-terminal/account/reset'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: dbAccountId, initialBalance: freshSpec.initialBalance, clearTrades: false }),
      }).catch(() => {});
    }
  }, [dbAccountId]);

  const handleSyncToDashboard = useCallback(async () => {
    if (!dbAccountId || isReplayActiveRef.current) return;
    setIsSyncingDashboard(true);
    try {
      const cfg = configRef.current;
      const res = await apiFetch(apiUrl('/live-terminal/sync-to-dashboard'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: dbAccountId,
          usdIdrRate: (cfg.usdIdrBid + cfg.usdIdrAsk) / 2,
          idcPerIdr: cfg.idcPerIdr,
          symbol: selectedSymbol || 'BTCUSDc',
          timeframe,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.journalSessionId) {
          navigate(`/dashboard?sessionId=${encodeURIComponent(json.journalSessionId)}`);
        }
      }
    } catch {
      // ignore
    } finally {
      setIsSyncingDashboard(false);
    }
  }, [dbAccountId, selectedSymbol, timeframe, navigate]);

  const copyText = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  // ── Isolated Live Data Backtest / Replay Engine (Zero SQLite Side Effects) ──
  const flushReplayUi = useCallback((forceSyncCandles = true) => {
    const q = liveQuoteRef.current;
    if (q) {
      setLiveQuote(q);
      setTickAgeMs(0);
    }
    setSimState(simStateRef.current);
    setPolaNState(polaNStateRef.current);
    setTimedState(timedStateRef.current);
    setReplayCursor(replayCursorRef.current);
    setReplayCurrentTimeMs(replayCurrentTimeMsRef.current);
    // Avoid cloning 250k-element replayChartCandlesRef array 14-60x/sec while canvas already gets O(1) imperative ticks
    const nowMs = performance.now();
    const minCandleSyncMs = typeof window !== 'undefined' && window.innerWidth < 768 ? 700 : 450;
    if (
      replayChartCandlesRef.current.length > 0 &&
      (forceSyncCandles || nowMs - replayLastCandlesFlushMsRef.current >= minCandleSyncMs)
    ) {
      replayLastCandlesFlushMsRef.current = nowMs;
      setCandles(replayChartCandlesRef.current.slice());
    }
  }, []);

  const applyReplaySimTick = useCallback(
    (bid: number, ask: number, spreadPoints: number, timeMs: number, deferUiFlush = false): boolean => {
      const meta = replayMetaRef.current;
      const effectiveCfg: MartingaleConfig = {
        ...configRef.current,
        ...(useBrokerSpreadRef.current ? { spreadPoints, pointSize: meta.pointSize } : {}),
      };
      const effectiveAsk = useBrokerSpreadRef.current
        ? ask
        : bid + effectiveCfg.spreadPoints * effectiveCfg.pointSize;

      const sym = replaySymbolRef.current || selectedSymbol || 'BTCUSDc';
      const q: LiveQuote = {
        symbol: sym,
        bid,
        ask: effectiveAsk,
        spreadPoints: effectiveCfg.spreadPoints,
        pointSize: meta.pointSize,
        digits: meta.digits,
        contractSize: meta.contractSize,
        currencyProfit: 'USD',
        volume: 1,
        timeMs,
        receivedAt: Date.now(),
        source: replaySourceRef.current,
      };
      liveQuoteRef.current = q;
      replayCurrentTimeMsRef.current = timeMs;
      lastReceivedAtRef.current = Date.now();
      let eventOccurred = false;

      // Evaluate pending Limit/Stop orders from OrderPanel
      const triggeredPending: PendingOrderRecord[] = [];
      if (pendingOrdersRef.current.length > 0) {
        const remaining: PendingOrderRecord[] = [];
        for (const po of pendingOrdersRef.current) {
          const hit =
            (po.orderType === 'BUY_LIMIT' && effectiveAsk <= po.entryPrice) ||
            (po.orderType === 'BUY_STOP' && effectiveAsk >= po.entryPrice) ||
            (po.orderType === 'SELL_LIMIT' && bid >= po.entryPrice) ||
            (po.orderType === 'SELL_STOP' && bid <= po.entryPrice);
          if (hit) triggeredPending.push(po);
          else remaining.push(po);
        }
        if (triggeredPending.length > 0) {
          eventOccurred = true;
          pendingOrdersRef.current = remaining;
          setPendingOrders(remaining);
        }
      }

      const pendingFills = triggeredPending.map((po) => ({
        po,
        id: `rp_${posSeqRef.current++}`,
      }));
      if (pendingFills.length > 0) {
        const slTpPatch: Record<string, { slPrice: number | null; tpPrice: number | null }> = {};
        for (const fill of pendingFills) {
          slTpPatch[fill.id] = {
            slPrice: fill.po.slPrice > 0 ? fill.po.slPrice : null,
            tpPrice: fill.po.tpPrice > 0 ? fill.po.tpPrice : null,
          };
        }
        positionSlTpRef.current = { ...positionSlTpRef.current, ...slTpPatch };
        setPositionSlTp({ ...positionSlTpRef.current });
      }

      // Step Pola N Baku during smooth replay ticks
      if (polaNStateRef.current.positions.length > 0 || polaNStateRef.current.pendingOrders.length > 0) {
        const pnRes = stepPolaNTick(polaNStateRef.current, bid, effectiveAsk, timeMs, polaNConfigRef.current, effectiveCfg);
        if (pnRes.state !== polaNStateRef.current) {
          polaNStateRef.current = pnRes.state;
          if (!deferUiFlush || pnRes.events.length > 0) setPolaNState(pnRes.state);
        }
        if (pnRes.events.length > 0) eventOccurred = true;
        for (const ev of pnRes.events) {
          pushToast({
            kind: ev.type === 'TP' ? 'TP' : ev.type === 'SL' ? 'SL' : 'INFO',
            symbol: replaySymbolRef.current || selectedSymbol,
            title: ev.type === 'FILL' ? 'Pola N Fill' : `Pola N ${ev.type}`,
            message: ev.message,
          });
        }
      }

      // Step Jam 04->16 timed strategy during smooth replay ticks
      if (timedStateRef.current.isRunning || timedStateRef.current.position) {
        const pnRealized = polaNStateRef.current.logs.reduce((s, l) => s + (l.kind === 'TRADE' ? l.pnlAccount : 0), 0);
        const balNow = simStateRef.current.balance + pnRealized + timedStateRef.current.realizedPnlAccount;
        const twRes = stepTimedWindowTick(
          timedStateRef.current,
          bid,
          effectiveAsk,
          timeMs,
          balNow,
          timedConfigRef.current,
          effectiveCfg,
          () => computeTimedEmaSnapshot(barsRef.current, timedConfigRef.current, (bid + effectiveAsk) / 2),
        );
        if (twRes.state !== timedStateRef.current) {
          timedStateRef.current = twRes.state;
          if (!deferUiFlush || twRes.events.length > 0) setTimedState(twRes.state);
        }
        if (twRes.events.length > 0) eventOccurred = true;
        for (const ev of twRes.events) {
          pushToast({
            kind: ev.type === 'TP' ? 'TP' : ev.type === 'SL' ? 'SL' : 'INFO',
            symbol: replaySymbolRef.current || selectedSymbol,
            title: ev.type === 'ENTRY' ? 'Jam 04→16 Entry' : `Jam 04→16 ${ev.type}`,
            message: ev.message,
          });
        }
      }

      const isoTime = new Date(timeMs).toISOString();
      const prev = simStateRef.current;
      const manualIds = new Set(Object.keys(positionSlTpRef.current));
      let next = stepMartingaleTick(prev, bid, effectiveAsk, timeMs, effectiveCfg, manualIds);
      if (next.positions.length !== prev.positions.length || next.history.length !== prev.history.length) {
        eventOccurred = true;
      }
      for (const fill of pendingFills) {
        const side: MartingaleSide = fill.po.side === 'LONG' ? 'BUY' : 'SELL';
        const fillPrice =
          fill.po.orderType === 'BUY_LIMIT' || fill.po.orderType === 'SELL_LIMIT'
            ? fill.po.entryPrice
            : applySlippage(side, true, side === 'BUY' ? effectiveAsk : bid, effectiveCfg.slippagePoints, effectiveCfg.pointSize);
        const pos: MartingalePosition = {
          id: fill.id,
          side,
          lot: fill.po.volume,
          openPrice: fillPrice,
          openTime: isoTime,
          layer: 1,
          marginAccount: calcPositionMargin(fillPrice, fill.po.volume, effectiveCfg),
          entryKind: 'MANUAL',
        };
        next = {
          ...next,
          positions: [...next.positions, pos],
          seq: next.seq + 1,
          statusNote: `Replay Fill ${fill.po.orderType.replace('_', ' ')} ${fill.po.volume.toFixed(2)}L @ ${fillPrice.toFixed(meta.digits)}`,
        };
        eventOccurred = true;
      }
      for (const p of [...next.positions]) {
        const sltp = positionSlTpRef.current[p.id];
        if (!sltp) continue;
        const hitSl = Boolean(
          sltp.slPrice && sltp.slPrice > 0 && ((p.side === 'BUY' && bid <= sltp.slPrice) || (p.side === 'SELL' && effectiveAsk >= sltp.slPrice)),
        );
        const hitTp = Boolean(
          sltp.tpPrice && sltp.tpPrice > 0 && ((p.side === 'BUY' && bid >= sltp.tpPrice) || (p.side === 'SELL' && effectiveAsk <= sltp.tpPrice)),
        );
        if (hitSl || hitTp) {
          eventOccurred = true;
          const rawExit = hitSl ? sltp.slPrice! : sltp.tpPrice!;
          const exitPrice = hitSl
            ? applySlippage(p.side, false, rawExit, effectiveCfg.slippagePoints, effectiveCfg.pointSize)
            : rawExit;
          const pnl = calcPositionPnl(p.side, p.openPrice, exitPrice, p.lot, effectiveCfg);
          const rec: MartingaleCycleRecord = {
            id: `rh_${next.seq}_${p.id}`,
            side: p.side,
            layers: 1,
            totalLot: p.lot,
            avgEntry: p.openPrice,
            exitPrice,
            openTime: p.openTime,
            closeTime: isoTime,
            pnlAccount: pnl.pnlAccount,
            pnlIdr: pnl.pnlIdr,
            pnlUsd: pnl.pnlUsd,
            maxDrawdownAccount: Math.min(0, pnl.pnlAccount),
            reason: hitSl ? 'SL' : 'TP',
          };
          next = {
            ...next,
            balance: next.balance + pnl.pnlAccount,
            positions: next.positions.filter((x) => x.id !== p.id),
            history: [rec, ...next.history].slice(0, 200),
            seq: next.seq + 1,
            statusNote: `${p.side} hit ${hitSl ? 'SL' : 'TP'} @ ${exitPrice.toFixed(meta.digits)}`,
          };
        }
      }
      simStateRef.current = next;
      if (!deferUiFlush || eventOccurred) {
        setLiveQuote(q);
        setTickAgeMs(0);
        setSimState(next);
        setReplayCurrentTimeMs(timeMs);
      }
      return eventOccurred;
    },
    [selectedSymbol, pushToast],
  );

  // Keep full 250k+ bars in replayBarsRef for scrubber/seek/TF switching,
  // while capping the live rendered chart window so RAM/CPU stay fast on both laptop & mobile.
  const MAX_REPLAY_WINDOW_BARS = 5000;

  // O(1) incremental bar builder during forward tick replay; O(log N + K) binary search on seek/scrub
  const buildBarsForTickCursor = useCallback((tickIdx: number): LiveBar[] => {
    const tf = replayTimeframeRef.current;
    const tfSecMap: Record<LiveTimeframe, number> = {
      M1: 60,
      M5: 300,
      M15: 900,
      M30: 1800,
      H1: 3600,
      H4: 14400,
      D1: 86400,
    };
    const tfSec = tfSecMap[tf] || 60;
    const ticks = replayTicksRef.current;
    const targetTick = ticks[tickIdx];
    if (!targetTick) return replayBarsRef.current.slice();

    // Fast O(1) incremental forward path (avoids scanning & cloning 100k+ bars per tick!)
    const prevCursor = replayBuiltBarsCursorRef.current;
    if (
      prevCursor >= 0 &&
      tickIdx >= prevCursor &&
      tickIdx - prevCursor <= 200 &&
      replayBuiltBarsRef.current.length > 0 &&
      replayChartCandlesRef.current.length === replayBuiltBarsRef.current.length
    ) {
      const built = replayBuiltBarsRef.current;
      const chartArr = replayChartCandlesRef.current;
      for (let i = prevCursor + 1; i <= tickIdx; i++) {
        const tk = ticks[i];
        if (!tk) continue;
        const bSec = Math.floor(Math.floor(tk.timeMs / 1000) / tfSec) * tfSec;
        const last = built[built.length - 1];
        if (last && last.time === bSec) {
          if (tk.bid > last.high) last.high = tk.bid;
          if (tk.bid < last.low) last.low = tk.bid;
          last.close = tk.bid;
          last.volume += 1;
          chartArr[chartArr.length - 1] = {
            time: last.time,
            open: last.open,
            high: last.high,
            low: last.low,
            close: last.close,
            tickVolume: last.volume,
          };
        } else if (!last || bSec > last.time) {
          const nb: LiveBar = { time: bSec, open: tk.bid, high: tk.bid, low: tk.bid, close: tk.bid, volume: 1 };
          built.push(nb);
          chartArr.push(toChartCandle(nb));
          if (built.length > MAX_REPLAY_WINDOW_BARS + 500) {
            const trim = built.length - MAX_REPLAY_WINDOW_BARS;
            built.splice(0, trim);
            chartArr.splice(0, trim);
          }
        }
      }
      replayBuiltBarsCursorRef.current = tickIdx;
      return built;
    }

    // Full seek / scrub path: binary search closed bars in O(log N) + O(1) Set lookup
    const targetSec = Math.floor(targetTick.timeMs / 1000);
    const srcBars = replayBarsRef.current;
    let lo = 0;
    let hi = srcBars.length - 1;
    let lastClosedIdx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (srcBars[mid].time + tfSec <= targetSec) {
        lastClosedIdx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const startSlice = Math.max(0, lastClosedIdx - (MAX_REPLAY_WINDOW_BARS - 1));
    const out: LiveBar[] = lastClosedIdx >= 0 ? srcBars.slice(startSlice, lastClosedIdx + 1).map((b) => ({ ...b })) : [];
    const closedTimes = new Set<number>();
    for (let i = Math.max(0, out.length - 1200); i < out.length; i++) closedTimes.add(out[i].time);

    const startBucket = Math.floor(targetSec / tfSec) * tfSec;
    const firstTickStartMs = ticks[0]?.timeMs ?? 0;
    const buckets = new Map<number, LiveBar>();
    const scanStart = Math.max(0, tickIdx - 600);
    for (let i = scanStart; i <= tickIdx; i++) {
      const tk = ticks[i];
      if (!tk || tk.timeMs < firstTickStartMs) continue;
      const bSec = Math.floor(Math.floor(tk.timeMs / 1000) / tfSec) * tfSec;
      if (bSec < startBucket && closedTimes.has(bSec)) continue;
      const ex = buckets.get(bSec);
      if (!ex) {
        buckets.set(bSec, { time: bSec, open: tk.bid, high: tk.bid, low: tk.bid, close: tk.bid, volume: 1 });
      } else {
        if (tk.bid > ex.high) ex.high = tk.bid;
        if (tk.bid < ex.low) ex.low = tk.bid;
        ex.close = tk.bid;
        ex.volume += 1;
      }
    }
    for (const kb of Array.from(buckets.values()).sort((a, b) => a.time - b.time)) {
      const last = out[out.length - 1];
      if (!last || kb.time > last.time) out.push(kb);
      else if (kb.time === last.time) out[out.length - 1] = kb;
    }
    const finalBars = out.slice(-MAX_REPLAY_WINDOW_BARS);
    replayBuiltBarsRef.current = finalBars;
    replayChartCandlesRef.current = finalBars.map(toChartCandle);
    replayBuiltBarsCursorRef.current = tickIdx;
    return finalBars;
  }, []);

  const stepReplayTo = useCallback(
    (nextIdxRaw: number, allowSimExecution: boolean) => {
      replayMicroIdxRef.current = 0;
      replayMicroPathRef.current = [];
      replayMicroBarIdxRef.current = -1;
      const mode = replayModeRef.current;
      const listLen = mode === 'tick' ? replayTicksRef.current.length : replayBarsRef.current.length;
      if (listLen === 0) return;
      const prevIdx = replayCursorRef.current;
      const targetIdx = Math.max(0, Math.min(listLen - 1, nextIdxRaw));
      const meta = replayMetaRef.current;

      if (mode === 'tick') {
        const ticks = replayTicksRef.current;
        if (allowSimExecution && targetIdx > prevIdx && targetIdx - prevIdx <= 40) {
          for (let i = prevIdx + 1; i <= targetIdx; i++) {
            const tk = ticks[i];
            applyReplaySimTick(tk.bid, tk.ask, tk.spreadPoints || meta.spreadPoints, tk.timeMs, i < targetIdx);
          }
        } else {
          const tk = ticks[targetIdx];
          if (tk) {
            applyReplaySimTick(tk.bid, tk.ask, tk.spreadPoints || meta.spreadPoints, tk.timeMs, false);
          }
        }
        const visBars = buildBarsForTickCursor(targetIdx);
        barsRef.current = visBars;
        setCandles(replayChartCandlesRef.current.slice());
        setReplayCursor(targetIdx);
        replayCursorRef.current = targetIdx;
        const tMs = ticks[targetIdx]?.timeMs ?? 0;
        replayCurrentTimeMsRef.current = tMs;
        setReplayCurrentTimeMs(tMs);
      } else {
        const bars = replayBarsRef.current;
        const bar = bars[targetIdx];
        if (!bar) return;
        const spreadPrice = meta.spreadPoints * meta.pointSize;
        if (allowSimExecution && targetIdx === prevIdx + 1) {
          // Synthesize 4 realistic intrabar ticks (O -> L/H -> H/L -> C) for accurate LIMIT/STOP/Grid fills
          const isBull = bar.close >= bar.open;
          const seq = isBull
            ? [bar.open, bar.low, bar.high, bar.close]
            : [bar.open, bar.high, bar.low, bar.close];
          const baseMs = bar.time * 1000;
          seq.forEach((px, idx) => {
            applyReplaySimTick(px, px + spreadPrice, meta.spreadPoints, baseMs + idx * 14_000, idx < seq.length - 1);
          });
        } else {
          applyReplaySimTick(bar.close, bar.close + spreadPrice, meta.spreadPoints, bar.time * 1000, false);
        }
        const sliceStart = Math.max(0, targetIdx - (MAX_REPLAY_WINDOW_BARS - 1));
        const slice = bars.slice(sliceStart, targetIdx + 1);
        barsRef.current = slice;
        if (targetIdx === prevIdx + 1 && replayChartCandlesRef.current.length > 0 && replayChartCandlesRef.current.length >= slice.length - 1) {
          const nc = toChartCandle(bar);
          replayChartCandlesRef.current.push(nc);
          if (replayChartCandlesRef.current.length > MAX_REPLAY_WINDOW_BARS) {
            replayChartCandlesRef.current.splice(0, replayChartCandlesRef.current.length - MAX_REPLAY_WINDOW_BARS);
          }
          chartHandleRef.current?.updateTailCandle(nc);
        } else {
          replayChartCandlesRef.current = slice.map(toChartCandle);
        }
        setCandles(replayChartCandlesRef.current.slice());
        setReplayCursor(targetIdx);
        replayCursorRef.current = targetIdx;
        replayCurrentTimeMsRef.current = bar.time * 1000;
        setReplayCurrentTimeMs(bar.time * 1000);
      }
    },
    [applyReplaySimTick, buildBarsForTickCursor],
  );

  // Smooth tick-by-tick step inside synthetic candle playback (zero 100k array cloning!)
  const stepReplaySmoothTick = useCallback((deferUiFlush = false): {
    progressed: boolean;
    candle: ChartCandle | null;
    timeMs: number;
    barCompleted: boolean;
    eventOccurred: boolean;
  } => {
    const bars = replayBarsRef.current;
    const meta = replayMetaRef.current;
    if (bars.length === 0) return { progressed: false, candle: null, timeMs: 0, barCompleted: false, eventOccurred: false };
    const curIdx = replayCursorRef.current;
    const nextBarIdx = curIdx + 1;
    if (replayMicroBarIdxRef.current !== nextBarIdx) {
      if (nextBarIdx >= bars.length) return { progressed: false, candle: null, timeMs: 0, barCompleted: false, eventOccurred: false };
      const nextBar = bars[nextBarIdx];
      replayMicroBarIdxRef.current = nextBarIdx;
      replayMicroPathRef.current = buildSyntheticCandlePath(nextBar, 16, meta.digits);
      replayMicroIdxRef.current = 0;
    }
    const bar = bars[replayMicroBarIdxRef.current];
    const path = replayMicroPathRef.current;
    const step = replayMicroIdxRef.current;
    const price = path[step];
    if (!bar || price === undefined) return { progressed: false, candle: null, timeMs: 0, barCompleted: false, eventOccurred: false };

    const spreadPrice = meta.spreadPoints * meta.pointSize;
    const progressRatio = (step + 1) / path.length;
    const tfSecMap: Record<LiveTimeframe, number> = {
      M1: 60,
      M5: 300,
      M15: 900,
      M30: 1800,
      H1: 3600,
      H4: 14400,
      D1: 86400,
    };
    const tfSec = tfSecMap[replayTimeframeRef.current] || 60;
    const tickTimeMs = bar.time * 1000 + Math.round(progressRatio * (tfSec * 1000 - 1000));
    const eventOccurred = applyReplaySimTick(price, price + spreadPrice, meta.spreadPoints, tickTimeMs, deferUiFlush);

    // Build forming candle OHLC up to this micro-tick
    let hi = bar.open;
    let lo = bar.open;
    for (let i = 0; i <= step; i++) {
      const p = path[i];
      if (p > hi) hi = p;
      if (p < lo) lo = p;
    }
    const formingBar: LiveBar = {
      time: bar.time,
      open: bar.open,
      high: hi,
      low: lo,
      close: price,
      volume: Math.max(1, Math.round((bar.volume || 16) * progressRatio)),
    };
    const formingChart = toChartCandle(formingBar);

    const existing = barsRef.current;
    const chartArr = replayChartCandlesRef.current;
    const last = existing[existing.length - 1];
    if (last && last.time === formingBar.time) {
      existing[existing.length - 1] = formingBar;
      if (chartArr.length === existing.length) chartArr[chartArr.length - 1] = formingChart;
      else replayChartCandlesRef.current = existing.map(toChartCandle);
    } else {
      existing.push(formingBar);
      chartArr.push(formingChart);
      if (existing.length > MAX_REPLAY_WINDOW_BARS + 500) {
        const trim = existing.length - MAX_REPLAY_WINDOW_BARS;
        existing.splice(0, trim);
        chartArr.splice(0, trim);
      }
    }

    const barCompleted = step + 1 >= path.length;
    if (barCompleted) {
      replayMicroBarIdxRef.current = -1;
      replayMicroPathRef.current = [];
      replayMicroIdxRef.current = 0;
      replayCursorRef.current = nextBarIdx;
    } else {
      replayMicroIdxRef.current = step + 1;
    }
    if (!deferUiFlush) {
      chartHandleRef.current?.updateTailCandle(formingChart);
      setCandles(replayChartCandlesRef.current.slice());
      setReplayCurrentTimeMs(tickTimeMs);
      if (barCompleted) setReplayCursor(nextBarIdx);
    }
    return { progressed: true, candle: formingChart, timeMs: tickTimeMs, barCompleted, eventOccurred };
  }, [applyReplaySimTick]);

  const handleStartLiveBacktest = useCallback(
    (payload: StartLiveBacktestPayload) => {
      // Snapshot current live state once so Exit restores identically with zero DB loss
      if (!isReplayActiveRef.current) {
        liveSnapshotRef.current = {
          selectedSymbol,
          timeframe,
          simState,
          pendingOrders: pendingOrdersRef.current,
          positionSlTp: positionSlTpRef.current,
          bars: [...barsRef.current],
          candles: [...candles],
          liveQuote: liveQuoteRef.current,
          followLive,
          brokerSpec: configRef.current.brokerSpec,
          polaNState: polaNStateRef.current,
          polaNLastBarMs: polaNLastBarMsRef.current,
          timedState: timedStateRef.current,
          activeBotStrategy,
          accountMode: configRef.current.accountMode,
          initialBalanceIdr: configRef.current.initialBalanceIdr,
          initialBalanceUsd: configRef.current.initialBalanceUsd,
          spreadPoints: configRef.current.spreadPoints,
          pointSize: configRef.current.pointSize,
        };
      }
      for (const t of pendingTimersRef.current.values()) clearTimeout(t);
      pendingTimersRef.current.clear();
      pendingExecsRef.current = [];
      setPendingExecCount(0);

      replayBarsRef.current = payload.bars;
      replayTicksRef.current = payload.ticks;
      replayMetaRef.current = {
        digits: payload.digits,
        pointSize: payload.pointSize,
        contractSize: payload.contractSize,
        spreadPoints: payload.spreadPoints,
      };
      replayModeRef.current = payload.mode;
      replayMicroIdxRef.current = 0;
      replayMicroPathRef.current = [];
      replayMicroBarIdxRef.current = -1;
      replaySymbolRef.current = payload.symbol;
      replayTimeframeRef.current = payload.timeframe;
      replaySourceRef.current = payload.source;
      const total = payload.mode === 'tick' ? payload.ticks.length : payload.bars.length;
      const startIdx = Math.max(0, Math.min(Math.max(0, total - 1), payload.startIndex));
      replayCursorRef.current = startIdx;

      skipDbDiffRef.current = true;
      isReplayActiveRef.current = true;
      setIsReplayActive(true);
      setReplayPlaying(false);
      setReplayMode(payload.mode);
      setReplaySource(payload.source);
      setReplaySymbol(payload.symbol);
      setReplayTimeframe(payload.timeframe);
      setTimeframe(payload.timeframe);
      setReplayTotal(total);
      setReplayCursor(startIdx);
      setShowBacktestModal(false);
      setFollowLive(true);
      setPendingOrders([]);
      pendingOrdersRef.current = [];
      setPositionSlTp({});
      positionSlTpRef.current = {};
      isVisualOrderActiveRef.current = false;
      setIsVisualOrderActive(false);
      setPlannedTrade(null);

      const endMs =
        payload.mode === 'tick'
          ? payload.ticks[payload.ticks.length - 1]?.timeMs ?? 0
          : (payload.bars[payload.bars.length - 1]?.time ?? 0) * 1000;
      setReplayEndTimeMs(endMs);

      const initPrice =
        payload.mode === 'tick'
          ? payload.ticks[startIdx]?.bid ?? 0
          : payload.bars[startIdx]?.close ?? 0;
      const initTimeMs =
        payload.mode === 'tick'
          ? payload.ticks[startIdx]?.timeMs ?? Date.now()
          : (payload.bars[startIdx]?.time ?? Math.floor(Date.now() / 1000)) * 1000;

      const setup = payload.sessionSetup;
      const nextCfg: MartingaleConfig = {
        ...configRef.current,
        spreadPoints: payload.spreadPoints || configRef.current.spreadPoints,
        pointSize: payload.pointSize || configRef.current.pointSize,
        ...(setup
          ? {
              accountMode: setup.accountMode,
              initialBalanceIdr: setup.initialBalanceIdr,
              initialBalanceUsd: setup.initialBalanceUsd,
            }
          : {}),
      };
      configRef.current = nextCfg;
      setConfig(nextCfg);
      // CRITICAL: reset simStateRef.current SYNCHRONOUSLY before applyReplaySimTick runs!
      // Otherwise stale trades from Live / previous backtest runs pollute the new session history!
      const freshSimState = createInitialMartingaleState(nextCfg, initPrice, new Date(initTimeMs).toISOString());
      simStateRef.current = freshSimState;
      setSimState(freshSimState);
      if (setup?.strategyType === 'POLA_N' || setup?.strategyType === 'GRID' || setup?.strategyType === 'TIMED') {
        setActiveBotStrategy(setup.strategyType);
      }
      // Reset Pola N watermark & isolate replay Pola N + Jam 04->16 states synchronously
      polaNLastBarMsRef.current = null;
      polaNSymbolRef.current = payload.symbol;
      const replayPreset = getPolaNSymbolPreset(payload.symbol, payload.timeframe, initPrice);
      const nextPolaNCfg: PolaNConfig = {
        ...polaNConfigRef.current,
        slBufferPrice: replayPreset.slBufferPrice,
        minSpanPrice: replayPreset.minSpanPrice,
        maxSpanPrice: replayPreset.maxSpanPrice,
        rrRatio: replayPreset.rrRatio,
        useSpanFilter: false,
      };
      polaNConfigRef.current = nextPolaNCfg;
      setPolaNConfig(nextPolaNCfg);
      const freshPolaN = createInitialPolaNState();
      polaNStateRef.current = freshPolaN;
      setPolaNState(freshPolaN);
      const freshTimed = createInitialTimedWindowState();
      timedStateRef.current = freshTimed;
      setTimedState(freshTimed);
      lastToastedHistIdRef.current = null;
      setSavedLiveBacktestSessionId(null);
      savedLiveBacktestSessionPromiseRef.current = null;
      savedLiveBacktestSessionNameRef.current = setup?.name || null;
      setReplayCurrentTimeMs(initTimeMs);

      replayBuiltBarsRef.current = [];
      replayBuiltBarsCursorRef.current = -1;
      replayChartCandlesRef.current = [];
      if (payload.mode === 'tick') {
        const tk = payload.ticks[startIdx];
        if (tk) {
          const vis = buildBarsForTickCursor(startIdx);
          barsRef.current = vis;
          setCandles(replayChartCandlesRef.current.slice());
          applyReplaySimTick(tk.bid, tk.ask, tk.spreadPoints || payload.spreadPoints, tk.timeMs, false);
        }
      } else {
        const slice = payload.bars.slice(Math.max(0, startIdx - (MAX_REPLAY_WINDOW_BARS - 1)), startIdx + 1);
        barsRef.current = slice;
        replayChartCandlesRef.current = slice.map(toChartCandle);
        setCandles(replayChartCandlesRef.current.slice());
        const b = payload.bars[startIdx];
        if (b) {
          const sp = payload.spreadPoints * payload.pointSize;
          applyReplaySimTick(b.close, b.close + sp, payload.spreadPoints, b.time * 1000, false);
        }
      }

      if (setup?.createSession) {
        const spec = getAccountSpec(nextCfg);
        const initBal =
          nextCfg.accountMode === 'EXNESS_IDC'
            ? nextCfg.initialBalanceIdr * nextCfg.idcPerIdr
            : nextCfg.accountMode === 'EXNESS_USC'
              ? nextCfg.initialBalanceUsd * 100
              : nextCfg.initialBalanceUsd;
        const initSimState = createInitialMartingaleState(nextCfg, initPrice, new Date(initTimeMs).toISOString());
        const rMode = payload.mode === 'tick' ? 'tick' : 'bar';
        const stratForSession = setup.strategyType;
        const cleanName = setup.name || `${stratForSession} • ${payload.symbol} ${payload.timeframe}`;
        savedLiveBacktestSessionPromiseRef.current = apiFetch(apiUrl('/live-terminal/backtest-session/save'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: cleanName,
            symbol: payload.symbol,
            timeframe: payload.timeframe,
            replayMode: rMode,
            strategyType: stratForSession,
            currency: spec.unit,
            initialBalance: initBal,
            usdIdrRate: (nextCfg.usdIdrBid + nextCfg.usdIdrAsk) / 2,
            idcPerIdr: nextCfg.idcPerIdr,
            broker: terminalMeta?.broker || 'Exness',
            trades: [],
            replayState: {
              cursorTimeMs: initTimeMs,
              replayMode: payload.mode,
              replayPlaybackStyle: payload.mode === 'tick' ? 'tick' : 'bar',
              spreadPoints: nextCfg.spreadPoints,
              pointSize: nextCfg.pointSize,
              config: nextCfg,
              simState: freshSimState,
              polaNConfig: nextPolaNCfg,
              polaNState: freshPolaN,
              timedConfig: timedConfigRef.current,
              timedState: freshTimed,
              activeBotStrategy: stratForSession === 'GRID' ? 'GRID' : stratForSession === 'POLA_N' ? 'POLA_N' : stratForSession === 'TIMED' ? 'TIMED' : activeBotStrategy,
              drawings: [],
            },
          }),
        })
          .then((r) => r.json())
          .then((json) => {
            if (json?.ok && json.sessionId) {
              if (isReplayActiveRef.current) {
                setSavedLiveBacktestSessionId(json.sessionId);
                pushToast({
                  kind: 'INFO',
                  symbol: payload.symbol,
                  title: 'Sesi Dibuat di Dashboard',
                  message: `"${cleanName}" (${spec.initialBalance.toLocaleString()} ${spec.unit}) siap dilanjutkan kapan saja.`,
                });
              }
              return String(json.sessionId);
            }
            return null;
          })
          .catch(() => null);
      } else {
        pushToast({
          kind: 'INFO',
          symbol: payload.symbol,
          title: `Backtest ${payload.mode === 'tick' ? 'Tick Real' : 'Candle'} Aktif`,
          message: 'Mode terisolasi — tidak mengubah saldo / trade Live SQLite.',
        });
      }
    },
    [selectedSymbol, timeframe, simState, candles, followLive, activeBotStrategy, terminalMeta?.broker, buildBarsForTickCursor, applyReplaySimTick, pushToast],
  );

  const handleExitLiveBacktest = useCallback(() => {
    if (replayTfAbortRef.current) {
      replayTfAbortRef.current.abort();
      replayTfAbortRef.current = null;
    }
    setReplaySwitchingTf(false);
    setReplayPlaying(false);
    isReplayActiveRef.current = false;
    setIsReplayActive(false);
    replayBuiltBarsRef.current = [];
    replayBuiltBarsCursorRef.current = -1;
    replayChartCandlesRef.current = [];
    const snap = liveSnapshotRef.current;
    liveSnapshotRef.current = null;
    if (snap) {
      skipDbDiffRef.current = true;
      setSelectedSymbol(snap.selectedSymbol);
      setTimeframe(snap.timeframe);
      simStateRef.current = snap.simState;
      setSimState(snap.simState);
      lastToastedHistIdRef.current = snap.simState.history[0]?.id ?? null;
      setSavedLiveBacktestSessionId(null);
      savedLiveBacktestSessionPromiseRef.current = null;
      savedLiveBacktestSessionNameRef.current = null;
      pendingOrdersRef.current = snap.pendingOrders;
      setPendingOrders(snap.pendingOrders);
      positionSlTpRef.current = snap.positionSlTp;
      setPositionSlTp(snap.positionSlTp);
      barsRef.current = snap.bars;
      setCandles(snap.candles);
      liveQuoteRef.current = snap.liveQuote;
      setLiveQuote(snap.liveQuote);
      polaNSymbolRef.current = snap.selectedSymbol;
      polaNLastBarMsRef.current = snap.polaNLastBarMs;
      polaNStateRef.current = snap.polaNState;
      setPolaNState(snap.polaNState);
      timedStateRef.current = snap.timedState;
      setTimedState(snap.timedState);
      setActiveBotStrategy(snap.activeBotStrategy);
      setFollowLive(snap.followLive);
      setConfig((prev) => ({
        ...prev,
        brokerSpec: snap.brokerSpec,
        accountMode: snap.accountMode,
        initialBalanceIdr: snap.initialBalanceIdr,
        initialBalanceUsd: snap.initialBalanceUsd,
        spreadPoints: snap.spreadPoints,
        pointSize: snap.pointSize,
      }));
    }
    isVisualOrderActiveRef.current = false;
    setIsVisualOrderActive(false);
    setPlannedTrade(null);
    pushToast({ kind: 'INFO', symbol: snap?.selectedSymbol || selectedSymbol, title: 'Kembali ke Mode LIVE', message: 'State & saldo akun Live dipulihkan utuh.' });
  }, [selectedSymbol, pushToast]);

  // Unified timeframe switcher: switches SSE stream in Live mode AND reloads/re-aligns bars in Isolated Replay/Backtest mode (zero lookahead!)
  const handleSwitchTimeframe = useCallback(
    async (newTf: LiveTimeframe) => {
      if (!isReplayActiveRef.current) {
        setTimeframe(newTf);
        return;
      }
      const sym = replaySymbolRef.current || selectedSymbol;
      if (!sym) return;
      if (newTf === replayTimeframeRef.current && timeframe === newTf) return;

      setReplayPlaying(false);
      if (replayTfAbortRef.current) replayTfAbortRef.current.abort();
      const controller = new AbortController();
      replayTfAbortRef.current = controller;
      setReplaySwitchingTf(true);

      try {
        const res = await apiFetch(
          apiUrl(`/live-quotes/history/replay?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(newTf)}`),
          { signal: controller.signal },
        );
        const json = await res.json();
        if (replayTfAbortRef.current !== controller || !isReplayActiveRef.current) return;
        if (!res.ok || !json?.ok || !json.found || !Array.isArray(json.bars) || json.bars.length === 0) {
          pushToast({ kind: 'ERROR', symbol: sym, title: `Data ${newTf} Kosong`, message: `Tidak ada candle ${sym} ${newTf} tersimpan.` });
          return;
        }

        const nextBars: LiveReplayBar[] = json.bars;
        const prevMode = replayModeRef.current;
        const prevTf = replayTimeframeRef.current;
        const prevCursor = replayCursorRef.current;
        const cutoffMs =
          replayCurrentTimeMsRef.current > 0
            ? replayCurrentTimeMsRef.current
            : prevMode === 'tick'
              ? (replayTicksRef.current[prevCursor]?.timeMs ?? Date.now())
              : ((replayBarsRef.current[prevCursor]?.time ?? 0) * 1000);

        const nextTicksArr =
          prevMode === 'tick' && Array.isArray(json.ticks) && json.ticks.length > 0
            ? json.ticks
            : replayTicksRef.current;
        const isTickReplay = prevMode === 'tick' && nextTicksArr.length > 0;

        // Guard: prevent clamping to 1 lone candle & warping the replay clock forward when target TF starts later than cutoffMs
        if (!isTickReplay && cutoffMs > 0 && nextBars[0].time * 1000 > cutoffMs) {
          const earliestStr = new Date(nextBars[0].time * 1000).toLocaleString('id-ID');
          const curStr = new Date(cutoffMs).toLocaleString('id-ID');
          pushToast({
            kind: 'INFO',
            symbol: sym,
            title: `${newTf} Belum Tersedia`,
            message: `Data ${newTf} mulai ${earliestStr} (posisi replay: ${curStr}). Tetap di ${prevTf}.`,
          });
          return;
        }

        replayTimeframeRef.current = newTf;
        setReplayTimeframe(newTf);
        setTimeframe(newTf);
        replayBarsRef.current = nextBars;
        if (prevMode === 'tick' && Array.isArray(json.ticks) && json.ticks.length > 0) {
          replayTicksRef.current = json.ticks;
        }
        replayMicroIdxRef.current = 0;
        replayMicroPathRef.current = [];
        replayMicroBarIdxRef.current = -1;

        if (isTickReplay) {
          const ticks = replayTicksRef.current;
          let tickIdx = 0;
          for (let i = 0; i < ticks.length; i++) {
            if (ticks[i].timeMs <= cutoffMs) tickIdx = i;
            else break;
          }
          replayBuiltBarsRef.current = [];
          replayBuiltBarsCursorRef.current = -1;
          const visBars = buildBarsForTickCursor(tickIdx);
          const lastVisMs = visBars.length > 0 ? visBars[visBars.length - 1].time * 1000 : null;
          polaNLastBarMsRef.current = lastVisMs;
          barsRef.current = visBars;
          setCandles(replayChartCandlesRef.current.slice());
          setReplayTotal(ticks.length);
          setReplayCursor(tickIdx);
          replayCursorRef.current = tickIdx;
          setReplayEndTimeMs(ticks[ticks.length - 1]?.timeMs ?? 0);
          const exactTickMs = ticks[tickIdx]?.timeMs ?? cutoffMs;
          replayCurrentTimeMsRef.current = exactTickMs;
          setReplayCurrentTimeMs(exactTickMs);
        } else {
          let barIdx = 0;
          for (let i = 0; i < nextBars.length; i++) {
            if (nextBars[i].time * 1000 <= cutoffMs) barIdx = i;
            else break;
          }
          const slice = nextBars.slice(Math.max(0, barIdx - (MAX_REPLAY_WINDOW_BARS - 1)), barIdx + 1);
          // Lock Pola N bar watermark to the newly shown TF bar so inspecting HTF never prematurely hits SL/TP on old intrabar wicks
          polaNLastBarMsRef.current = nextBars[barIdx]?.time ? nextBars[barIdx].time * 1000 : null;
          barsRef.current = slice;
          replayChartCandlesRef.current = slice.map(toChartCandle);
          setCandles(replayChartCandlesRef.current.slice());
          setReplayTotal(nextBars.length);
          setReplayCursor(barIdx);
          replayCursorRef.current = barIdx;
          setReplayEndTimeMs((nextBars[nextBars.length - 1]?.time ?? 0) * 1000);
          // Preserve exact cutoffMs so switching M5 (19:53) -> H1 -> M5 does not snap back to 19:00
          const preservedMs = cutoffMs > 0 ? cutoffMs : (nextBars[barIdx]?.time ?? 0) * 1000;
          replayCurrentTimeMsRef.current = preservedMs;
          setReplayCurrentTimeMs(preservedMs);
        }

        pushToast({
          kind: 'INFO',
          symbol: sym,
          title: `Timeframe → ${newTf}`,
          message: `${nextBars.length.toLocaleString()} bar dimuat pada posisi waktu yang sama.`,
        });
      } catch (e: any) {
        if (e?.name !== 'AbortError') {
          pushToast({ kind: 'ERROR', symbol: sym, title: `Gagal Ganti ${newTf}`, message: e?.message || 'Koneksi error.' });
        }
      } finally {
        if (replayTfAbortRef.current === controller) {
          replayTfAbortRef.current = null;
          setReplaySwitchingTf(false);
        }
      }
    },
    [selectedSymbol, timeframe, buildBarsForTickCursor, pushToast],
  );

  // Double-tap / double-click candle on chart -> start (or jump inside) isolated live backtest directly at that candle
  const handleDoubleTapReplayStart = useCallback(
    async (time: Date) => {
      const targetSec = Math.floor(time.getTime() / 1000);
      if (isReplayActiveRef.current) {
        if (replayModeRef.current === 'bar') {
          const bars = replayBarsRef.current;
          let idx = bars.length - 1;
          for (let i = 0; i < bars.length; i++) {
            if (bars[i].time <= targetSec) idx = i;
            else break;
          }
          setReplayPlaying(false);
          stepReplayTo(Math.max(0, idx), false);
          pushToast({
            kind: 'INFO',
            symbol: replaySymbolRef.current,
            title: 'Lompat ke Titik Replay',
            message: `Posisi replay dipindahkan ke ${new Date(bars[idx].time * 1000).toLocaleString('id-ID')}.`,
          });
        } else {
          const ticks = replayTicksRef.current;
          const targetMs = targetSec * 1000;
          let idx = ticks.length - 1;
          for (let i = 0; i < ticks.length; i++) {
            if (ticks[i].timeMs <= targetMs) idx = i;
            else break;
          }
          setReplayPlaying(false);
          stepReplayTo(Math.max(0, idx), false);
        }
        return;
      }

      const sym = selectedSymbol || 'BTCUSDc';
      let bars: LiveBar[] = [];
      let ticks: LiveReplayTick[] = [];
      let digits = liveQuoteRef.current?.digits ?? 2;
      let pointSize = liveQuoteRef.current?.pointSize ?? 0.01;
      let contractSize = liveQuoteRef.current?.contractSize ?? 0.01;
      let spreadPoints = liveQuoteRef.current?.spreadPoints ?? configRef.current.spreadPoints;
      let source: 'mt5' | 'simulator' = liveQuoteRef.current?.source === 'simulator' ? 'simulator' : 'mt5';

      try {
        const res = await apiFetch(apiUrl(`/live-quotes/history/replay?symbol=${encodeURIComponent(sym)}&timeframe=${timeframe}`));
        if (res.ok) {
          const json = await res.json();
          if (json?.found && Array.isArray(json.bars) && json.bars.length > 0) {
            bars = json.bars;
            ticks = Array.isArray(json.ticks) ? json.ticks : [];
            if (json.summary) {
              digits = Number(json.summary.digits ?? digits);
              pointSize = Number(json.summary.pointSize ?? pointSize);
              contractSize = Number(json.summary.contractSize ?? contractSize);
              spreadPoints = Number(json.summary.spreadPoints ?? spreadPoints);
              source = json.summary.source === 'simulator' ? 'simulator' : 'mt5';
            }
          }
        }
      } catch {
        // fallback to currently loaded bars in memory
      }

      if (bars.length === 0) {
        bars = [...barsRef.current];
      }
      if (bars.length < 2) {
        pushToast({
          kind: 'INFO',
          symbol: sym,
          title: 'Data Belum Cukup',
          message: 'Tunggu candle historis termuat terlebih dahulu sebelum memulai replay.',
        });
        return;
      }

      let startIdx = 0;
      for (let i = 0; i < bars.length; i++) {
        if (bars[i].time <= targetSec) startIdx = i;
        else break;
      }
      setReplayPlaybackStyle('tick');
      handleStartLiveBacktest({
        symbol: sym,
        timeframe,
        source,
        mode: 'bar',
        startIndex: Math.max(0, startIdx),
        digits,
        pointSize,
        contractSize,
        spreadPoints,
        bars,
        ticks,
      });
    },
    [selectedSymbol, timeframe, handleStartLiveBacktest, stepReplayTo, pushToast],
  );

  // Silky 60fps requestAnimationFrame playback loop (zero 100k array cloning per tick, throttled ~14Hz UI flush)
  useEffect(() => {
    if (!isReplayActive || !replayPlaying) return;
    const isSmoothSynthetic = replayMode === 'bar' && replayPlaybackStyle === 'tick';
    const ratePerSecTable: Record<1 | 2 | 5 | 10 | 25, number> =
      replayMode === 'tick'
        ? { 1: 6, 2: 14, 5: 36, 10: 100, 25: 260 }
        : isSmoothSynthetic
          ? { 1: 14, 2: 28, 5: 64, 10: 128, 25: 320 }
          : { 1: 2, 2: 4, 5: 10, 10: 22, 25: 55 };

    let rafId = 0;
    let lastFrameMs = performance.now();
    let accumulator = 0;
    let stopped = false;

    const frame = (nowMs: number) => {
      if (stopped) return;
      const dtSec = Math.min(0.1, Math.max(0, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;
      accumulator += dtSec * ratePerSecTable[replaySpeed];
      const stepsToRun = Math.min(16, Math.floor(accumulator));
      if (stepsToRun <= 0) {
        rafId = requestAnimationFrame(frame);
        return;
      }
      accumulator -= stepsToRun;

      const meta = replayMetaRef.current;
      let eventFlush = false;
      let hitEnd = false;
      const frameCandles: ChartCandle[] = [];

      if (isSmoothSynthetic) {
        for (let s = 0; s < stepsToRun; s++) {
          const res = stepReplaySmoothTick(true);
          if (!res.progressed) {
            hitEnd = true;
            break;
          }
          if (res.candle) {
            const prevF = frameCandles[frameCandles.length - 1];
            if (prevF && prevF.time === res.candle.time) frameCandles[frameCandles.length - 1] = res.candle;
            else frameCandles.push(res.candle);
          }
          if (res.eventOccurred) eventFlush = true;
        }
      } else if (replayModeRef.current === 'tick') {
        const ticks = replayTicksRef.current;
        const maxLen = ticks.length;
        for (let s = 0; s < stepsToRun; s++) {
          const nextIdx = replayCursorRef.current + 1;
          if (nextIdx >= maxLen) {
            hitEnd = true;
            break;
          }
          const tk = ticks[nextIdx];
          if (!tk) continue;
          const ev = applyReplaySimTick(tk.bid, tk.ask, tk.spreadPoints || meta.spreadPoints, tk.timeMs, true);
          const built = buildBarsForTickCursor(nextIdx);
          barsRef.current = built;
          replayCursorRef.current = nextIdx;
          const latestChart = replayChartCandlesRef.current[replayChartCandlesRef.current.length - 1];
          if (latestChart) {
            const prevF = frameCandles[frameCandles.length - 1];
            if (prevF && prevF.time === latestChart.time) frameCandles[frameCandles.length - 1] = latestChart;
            else frameCandles.push(latestChart);
          }
          if (ev) eventFlush = true;
        }
      } else {
        const bars = replayBarsRef.current;
        const maxLen = bars.length;
        const spreadPrice = meta.spreadPoints * meta.pointSize;
        for (let s = 0; s < stepsToRun; s++) {
          const nextIdx = replayCursorRef.current + 1;
          if (nextIdx >= maxLen) {
            hitEnd = true;
            break;
          }
          const bar = bars[nextIdx];
          if (!bar) continue;
          const isBull = bar.close >= bar.open;
          const seq = isBull
            ? [bar.open, bar.low, bar.high, bar.close]
            : [bar.open, bar.high, bar.low, bar.close];
          const baseMs = bar.time * 1000;
          let ev = false;
          for (let q = 0; q < seq.length; q++) {
            if (applyReplaySimTick(seq[q], seq[q] + spreadPrice, meta.spreadPoints, baseMs + q * 14_000, true)) ev = true;
          }
          const nc = toChartCandle(bar);
          barsRef.current.push(bar);
          replayChartCandlesRef.current.push(nc);
          if (barsRef.current.length > MAX_REPLAY_WINDOW_BARS + 500) {
            const trim = barsRef.current.length - MAX_REPLAY_WINDOW_BARS;
            barsRef.current.splice(0, trim);
            replayChartCandlesRef.current.splice(0, trim);
          }
          replayCursorRef.current = nextIdx;
          frameCandles.push(nc);
          if (ev) eventFlush = true;
        }
      }

      if (frameCandles.length > 0) {
        chartHandleRef.current?.updateTailCandles(frameCandles);
      }
      if (hitEnd) {
        flushReplayUi(true);
        setReplayPlaying(false);
        pushToast({
          kind: 'INFO',
          symbol: replaySymbolRef.current,
          title: 'Backtest Selesai',
          message: 'Mencapai ujung tick / candle terbaru yang tercatat.',
        });
        return;
      }
      const replayUiFlushMs = typeof window !== 'undefined' && window.innerWidth < 768 ? 200 : 100;
      if (eventFlush || nowMs - replayLastUiFlushRef.current >= replayUiFlushMs) {
        replayLastUiFlushRef.current = nowMs;
        flushReplayUi(eventFlush);
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      if (isReplayActiveRef.current) {
        flushReplayUi(true);
      }
    };
  }, [
    isReplayActive,
    replayPlaying,
    replaySpeed,
    replayMode,
    replayPlaybackStyle,
    stepReplaySmoothTick,
    applyReplaySimTick,
    buildBarsForTickCursor,
    flushReplayUi,
    pushToast,
  ]);

  const handleSaveLiveBacktestToDashboard = useCallback(async () => {
    if (!isReplayActiveRef.current || isSavingLiveBacktest) return;
    setIsSavingLiveBacktest(true);
    try {
      const cfg = configRef.current;
      const spec = getAccountSpec(cfg);
      const initBal =
        cfg.accountMode === 'EXNESS_IDC'
          ? cfg.initialBalanceIdr * cfg.idcPerIdr
          : cfg.accountMode === 'EXNESS_USC'
            ? cfg.initialBalanceUsd * 100
            : cfg.initialBalanceUsd;
      const sym = replaySymbolRef.current || selectedSymbol || 'BTCUSDc';
      const tf = replayTimeframeRef.current || timeframe;
      const rMode = replayModeRef.current === 'tick' || replayPlaybackStyleRef.current === 'tick' ? 'tick' : 'bar';

      // Merge Grid/Manual, Pola N, AND Jam 04->16 trades strictly from live refs (never stale React closures!)
      let targetSessionId = savedLiveBacktestSessionId;
      if (!targetSessionId && savedLiveBacktestSessionPromiseRef.current) {
        targetSessionId = await savedLiveBacktestSessionPromiseRef.current;
      }
      const curSimState = simStateRef.current;
      const curTimedState = timedStateRef.current;
      const polaNTrades = polaNStateRef.current.logs
        .filter((l) => l.kind === 'TRADE')
        .map((l) => ({
          id: l.id,
          side: l.side,
          layers: 1,
          totalLot: l.lot,
          avgEntry: l.entryPrice,
          exitPrice: l.exitPrice ?? l.entryPrice,
          openTime: l.openTime,
          closeTime: l.closeTime,
          pnlAccount: l.pnlAccount,
          pnlIdr: l.pnlIdr,
          pnlUsd: l.pnlUsd,
          rMultiple: l.rMultiple,
          reason: l.reason,
          setupTag: `Pola N (${l.reason})`,
        }));
      const timedTrades = curTimedState.history.map((h) => ({
        id: h.id,
        side: h.side,
        layers: 1,
        totalLot: h.lot,
        avgEntry: h.entryPrice,
        exitPrice: h.exitPrice,
        openTime: h.openTime,
        closeTime: h.closeTime,
        pnlAccount: h.pnlAccount,
        pnlIdr: h.pnlIdr,
        pnlUsd: h.pnlUsd,
        reason: h.reason,
        setupTag: h.signalNote ? `Jam 04→16 ${h.signalNote} (${h.reason})` : `Jam 04→16 (${h.reason})`,
      }));
      const gridTrades = curSimState.history.map((h) => ({
        ...h,
        setupTag: activeBotStrategy === 'GRID' ? `Grid/Marti (${h.reason})` : `Live BT (${h.reason})`,
      }));
      const mergedTrades = [...gridTrades, ...polaNTrades, ...timedTrades].sort(
        (a, b) => new Date(b.closeTime || 0).getTime() - new Date(a.closeTime || 0).getTime(),
      );

      const hasGrid = gridTrades.length > 0 || curSimState.isRunning;
      const hasPolaN = polaNTrades.length > 0 || polaNStateRef.current.isRunning || polaNStateRef.current.pendingOrders.length > 0 || polaNStateRef.current.positions.length > 0;
      const hasTimed = timedTrades.length > 0 || curTimedState.isRunning || Boolean(curTimedState.position);
      const activeCount = (hasGrid ? 1 : 0) + (hasPolaN ? 1 : 0) + (hasTimed ? 1 : 0);
      const strategyType =
        activeCount > 1
          ? 'MIXED'
          : hasTimed || activeBotStrategy === 'TIMED'
            ? 'TIMED'
            : hasPolaN || activeBotStrategy === 'POLA_N'
              ? 'POLA_N'
              : hasGrid || activeBotStrategy === 'GRID'
                ? 'GRID'
                : 'MANUAL';

      const cursorTimeMs =
        replayModeRef.current === 'tick'
          ? (replayTicksRef.current[replayCursorRef.current]?.timeMs ?? Date.now())
          : ((replayBarsRef.current[replayCursorRef.current]?.time ?? Math.floor(Date.now() / 1000)) * 1000);

      const replayState = {
        cursorTimeMs,
        replayMode: replayModeRef.current,
        replayPlaybackStyle: replayPlaybackStyleRef.current,
        spreadPoints: cfg.spreadPoints,
        pointSize: cfg.pointSize,
        config: cfg,
        simState: curSimState,
        polaNConfig: polaNConfigRef.current,
        polaNState: polaNStateRef.current,
        timedConfig: timedConfigRef.current,
        timedState: curTimedState,
        activeBotStrategy,
        drawings: drawingsRef.current,
      };

      const res = await apiFetch(apiUrl('/live-terminal/backtest-session/save'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: targetSessionId,
          ...(savedLiveBacktestSessionNameRef.current ? { name: savedLiveBacktestSessionNameRef.current } : {}),
          symbol: sym,
          timeframe: tf,
          replayMode: rMode,
          strategyType,
          currency: spec.unit,
          initialBalance: initBal,
          usdIdrRate: (cfg.usdIdrBid + cfg.usdIdrAsk) / 2,
          idcPerIdr: cfg.idcPerIdr,
          broker: terminalMeta?.broker || 'Exness',
          trades: mergedTrades,
          replayState,
        }),
      });
      const json = await res.json();
      if (res.ok && json?.ok && json.sessionId) {
        setSavedLiveBacktestSessionId(json.sessionId);
        pushToast({
          kind: 'INFO',
          symbol: sym,
          title: `Tersimpan (${strategyType})`,
          message: `${json.savedTradesCount} trade disimpan & bisa dilanjutkan kapan saja dari Dashboard.`,
        });
        navigate(`/dashboard?sessionId=${encodeURIComponent(json.sessionId)}`);
      } else {
        pushToast({ kind: 'ERROR', title: 'Gagal Simpan', message: json?.error || 'Tidak bisa menyimpan sesi backtest.' });
      }
    } catch (e: any) {
      pushToast({ kind: 'ERROR', title: 'Gagal Simpan', message: e?.message || 'Koneksi error.' });
    } finally {
      setIsSavingLiveBacktest(false);
    }
  }, [isSavingLiveBacktest, savedLiveBacktestSessionId, selectedSymbol, timeframe, terminalMeta?.broker, simState, activeBotStrategy, pushToast, navigate]);

  // Auto-resume saved Live Backtest / Pola N / Grid session from Dashboard or /sessions (?resumeSession=<id>)
  useEffect(() => {
    const resumeId = searchParams.get('resumeSession');
    if (!resumeId || resumedSessionParamRef.current === resumeId) return;
    resumedSessionParamRef.current = resumeId;
    let cancelled = false;
    let completed = false;
    (async () => {
      try {
        const res = await apiFetch(apiUrl(`/live-terminal/backtest-session/${encodeURIComponent(resumeId)}/resume`));
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json?.ok) {
          pushToast({ kind: 'ERROR', title: 'Gagal Lanjutkan Sesi', message: json?.error || 'Sesi tidak ditemukan.' });
          return;
        }
        const sess = json.session;
        const rs = json.replayState;
        const sym = String(sess.symbol || 'BTCUSDc');
        const tf = (TIMEFRAMES.includes(String(sess.timeframe || 'M1').toUpperCase() as LiveTimeframe)
          ? String(sess.timeframe).toUpperCase()
          : 'M1') as LiveTimeframe;
        const histRes = await apiFetch(apiUrl(`/live-quotes/history/replay?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(tf)}`));
        const histJson = await histRes.json();
        if (cancelled) return;
        if (!histRes.ok || !histJson?.ok || !histJson.found || !Array.isArray(histJson.bars) || histJson.bars.length < 5) {
          pushToast({ kind: 'ERROR', title: 'Data Historis Kosong', message: `Tidak ada data candle ${sym} ${tf} untuk melanjutkan sesi.` });
          return;
        }
        const sum = histJson.summary || {};
        const bars: LiveReplayBar[] = histJson.bars;
        const targetMs = Number(rs?.cursorTimeMs || 0);
        let startIdx = bars.length - 1;
        if (targetMs > 0) {
          const foundIdx = bars.findIndex((b) => b.time * 1000 >= targetMs);
          if (foundIdx >= 5) startIdx = foundIdx;
        }
        handleStartLiveBacktest({
          mode: 'bar',
          symbol: sym,
          timeframe: tf,
          source: sum.source === 'simulator' ? 'simulator' : 'mt5',
          bars,
          ticks: Array.isArray(histJson.ticks) ? histJson.ticks : [],
          startIndex: startIdx,
          digits: sum.digits ?? 2,
          pointSize: rs?.pointSize ?? sum.pointSize ?? 0.01,
          contractSize: sum.contractSize ?? 0.01,
          spreadPoints: rs?.spreadPoints ?? sum.spreadPoints ?? 640,
        });
        setReplayPlaybackStyle(rs?.replayPlaybackStyle === 'bar' ? 'bar' : 'tick');
        // Restore full saved session state cleanly AFTER entering isolated replay!
        if (rs?.config) setConfig((prev) => ({ ...prev, ...rs.config }));
        if (rs?.simState) {
          simStateRef.current = rs.simState;
          setSimState(rs.simState);
          lastToastedHistIdRef.current = rs.simState.history?.[0]?.id ?? null;
        }
        if (rs?.polaNConfig) setPolaNConfig((prev) => ({ ...prev, ...rs.polaNConfig }));
        // Lock symbol & bar watermark BEFORE restoring polaNState so the symbol-change effect won't wipe it!
        polaNSymbolRef.current = sym;
        polaNLastBarMsRef.current = bars[startIdx]?.time ? bars[startIdx].time * 1000 : null;
        if (rs?.polaNState) {
          polaNStateRef.current = rs.polaNState;
          setPolaNState(rs.polaNState);
        }
        if (rs?.timedConfig) {
          timedConfigRef.current = { ...DEFAULT_TIMED_WINDOW_CONFIG, ...rs.timedConfig };
          setTimedConfig(timedConfigRef.current);
        }
        if (rs?.timedState) {
          timedStateRef.current = rs.timedState;
          setTimedState(rs.timedState);
        }
        if (rs?.activeBotStrategy === 'POLA_N' || rs?.activeBotStrategy === 'GRID' || rs?.activeBotStrategy === 'TIMED') {
          setActiveBotStrategy(rs.activeBotStrategy);
        }
        if (Array.isArray(rs?.drawings)) {
          handleDrawingsChange(rs.drawings);
        }
        setSavedLiveBacktestSessionId(sess.id);
        savedLiveBacktestSessionNameRef.current = sess.name || null;
        completed = true;
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.delete('resumeSession');
          return next;
        }, { replace: true });
        pushToast({
          kind: 'INFO',
          symbol: sym,
          title: `Sesi Dilanjutkan (${sess.strategyType})`,
          message: `${sess.name} — posisi & bar ke-${startIdx + 1}/${bars.length} dipulihkan.`,
        });
      } catch (e: any) {
        if (!cancelled) {
          pushToast({ kind: 'ERROR', title: 'Gagal Resume', message: e?.message || 'Koneksi error.' });
        }
      }
    })();
    return () => {
      cancelled = true;
      if (!completed && resumedSessionParamRef.current === resumeId) {
        resumedSessionParamRef.current = null;
      }
    };
  }, [searchParams, setSearchParams, handleStartLiveBacktest, handleDrawingsChange, pushToast]);

  // Real-time SL/TP/Close Toast + Sound trigger for BOTH live forward test & isolated backtest
  useEffect(() => {
    const top = simState.history[0];
    if (lastToastedHistIdRef.current === undefined) {
      lastToastedHistIdRef.current = top?.id ?? null;
      return;
    }
    if (!top || top.id === lastToastedHistIdRef.current) return;
    lastToastedHistIdRef.current = top.id;
    const isSl = top.reason === 'SL' || top.reason === 'STOP_OUT' || top.reason === 'DD_STOP';
    const isTp = top.reason === 'TP' || (top.pnlAccount > 0 && top.reason !== 'MANUAL');
    const kind = isSl ? 'SL' : isTp ? 'TP' : 'CLOSE';
    const unit = getAccountSpec(configRef.current).unit;
    const sign = top.pnlAccount >= 0 ? '+' : '';
    pushToast({
      kind,
      symbol: isReplayActiveRef.current ? replaySymbolRef.current : selectedSymbol,
      side: top.side,
      amount: Number.isFinite(top.pnlUsd) ? top.pnlUsd : 0,
      message: `${top.side} ${top.layers}L (${top.reason}) • ${sign}${formatAccountNumber(top.pnlAccount, 0)} ${unit}`,
    });
  }, [simState.history, selectedSymbol, pushToast]);

  // MCP Chart Bridge: publish live chart state & execute incoming MCP commands directly on chart
  useEffect(() => {
    if (!mcpEnabled) return;
    const pushState = () => {
      const sym = isReplayActiveRef.current ? replaySymbolRef.current : selectedSymbol;
      if (!sym) return;
      const q = liveQuoteRef.current;
      const m = computeMetrics(simState, configRef.current);
      void apiFetch(apiUrl('/chart-bridge/state'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          route: 'live-terminal',
          symbol: sym,
          timeframe: isReplayActiveRef.current ? replayTimeframeRef.current : timeframe,
          mode: isReplayActiveRef.current ? 'live-backtest' : 'live',
          bid: q?.bid || m.bid || 0,
          ask: q?.ask || m.ask || 0,
          spreadPoints: configRef.current.spreadPoints,
          balance: m.balance,
          equity: m.equity,
          floatingPnl: m.floatingPnlAccount,
          currency: m.unit,
          isPlaying: replayPlaying,
          openPositions: simState.positions.map((p) => {
            const sltp = positionSlTpRef.current[p.id];
            return {
              id: p.id,
              side: p.side,
              lot: p.lot,
              entryPrice: p.openPrice,
              slPrice: sltp?.slPrice ?? null,
              tpPrice: sltp?.tpPrice ?? null,
            };
          }),
          pendingOrders: pendingOrdersRef.current.map((po) => ({
            id: po.id,
            orderType: po.orderType,
            side: po.side,
            entryPrice: po.entryPrice,
            slPrice: po.slPrice,
            tpPrice: po.tpPrice,
            volume: po.volume,
          })),
          drawings: drawingsRef.current.slice(-100),
          candles: barsRef.current.slice(-60),
        }),
      }).catch(() => {});
    };

    pushState();
    const stateTimer = setInterval(pushState, 1600);
    return () => clearInterval(stateTimer);
  }, [mcpEnabled, selectedSymbol, timeframe, simState, replayPlaying]);

  useEffect(() => {
    if (!mcpEnabled) return;
    let busy = false;
    const pollCmds = async () => {
      if (busy) return;
      busy = true;
      try {
        const res = await apiFetch(apiUrl('/chart-bridge/commands/pending'));
        if (!res.ok) return;
        const json = await res.json();
        const cmds: Array<{ id: string; type: string; payload: any }> = Array.isArray(json?.commands) ? json.commands : [];
        for (const cmd of cmds) {
          let ok = true;
          let result: any = null;
          let errMsg: string | undefined;
          try {
            const p = cmd.payload || {};
            if (cmd.type === 'ADD_DRAWING') {
              const normType = normalizeMcpDrawingType(p.type);
              const list = barsRef.current;
              const lastMs = list.length > 0 ? list[list.length - 1].time * 1000 : Date.now();
              const prevMs = list.length > 1 ? list[list.length - 2].time * 1000 : lastMs - 60_000;
              const stepMs = Math.max(60_000, lastMs - prevMs);
              const refPx = liveQuoteRef.current?.bid || (list[list.length - 1]?.close ?? 0);
              const fibTpl = normType === 'fibonacci' ? loadSavedFibTemplate() : null;
              const newItem: DrawingItem = {
                id: `mcp_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
                type: normType,
                time: p.time ?? p.startTime ?? lastMs,
                startTime: p.startTime ?? p.time ?? (lastMs - stepMs * 10),
                endTime: p.endTime ?? (lastMs + stepMs * 12),
                startPrice: p.startPrice ?? p.price ?? refPx,
                endPrice: p.endPrice ?? p.tpPrice ?? p.price ?? refPx,
                price: p.price ?? p.startPrice ?? refPx,
                slPrice: p.slPrice,
                tpPrice: p.tpPrice,
                text: typeof p.text === 'string' ? p.text : (normType === 'text' ? String(p.label || 'Catatan AI') : undefined),
                label: typeof p.label === 'string' ? p.label : undefined,
                fontSize: typeof p.fontSize === 'number' ? p.fontSize : (normType === 'text' ? 12 : undefined),
                showBackground: typeof p.showBackground === 'boolean' ? p.showBackground : (normType === 'text' ? true : undefined),
                ...(fibTpl
                  ? {
                      fibLevels: Array.isArray(p.fibLevels) && p.fibLevels.length > 0 ? p.fibLevels : fibTpl.fibLevels.map((l) => ({ ...l })),
                      showPrice: typeof p.showPrice === 'boolean' ? p.showPrice : fibTpl.showPrice,
                      showFibBg: typeof p.showFibBg === 'boolean' ? p.showFibBg : fibTpl.showFibBg,
                    }
                  : {}),
                color: p.color || (normType === 'short_position' ? '#DC2626' : normType === 'text' ? '#121212' : '#059669'),
                lockRR: Boolean(p.slPrice && p.tpPrice),
              };
              handleDrawingsChange([...drawingsRef.current, newItem]);
              playTradeSound('AI');
              result = { id: newItem.id, type: normType };
            } else if (cmd.type === 'DELETE_DRAWING') {
              handleDrawingsChange(drawingsRef.current.filter((d) => d.id !== p.id));
              result = { deleted: p.id };
            } else if (cmd.type === 'CLEAR_DRAWINGS') {
              handleDrawingsChange([]);
              result = { cleared: true };
            } else if (cmd.type === 'APPLY_PLAN') {
              handleApplyAiSignal({
                action: p.side === 'SHORT' ? 'SELL' : 'BUY',
                orderType: p.orderType || 'MARKET',
                confidence: 80,
                setupName: 'MCP Plan',
                reasoning: p.reasoning || 'Applied via MCP',
                entryPrice: Number(p.entryPrice || 0) || null,
                slPrice: Number(p.slPrice || 0) || null,
                tpPrice: Number(p.tpPrice || 0) || null,
                plannedRR: null,
                riskPercent: null,
                slDistancePips: null,
              });
              result = { applied: true };
            } else if (cmd.type === 'EXECUTE_ORDER') {
              const side: TradeSide = p.side === 'SHORT' ? 'SHORT' : 'LONG';
              const ot = String(p.orderType || 'MARKET').toUpperCase();
              const px = Number(p.entryPrice || 0) || (side === 'LONG' ? liveQuoteRef.current?.ask || 0 : liveQuoteRef.current?.bid || 0);
              const vol = Math.max(0.01, Number(p.volume || 0.01));
              if (ot === 'MARKET') {
                handleOrderPanelOpenTrade({
                  side,
                  entryPrice: px,
                  slPrice: Number(p.slPrice || 0),
                  tpPrice: Number(p.tpPrice || 0),
                  volume: vol,
                  riskAmount: 0,
                });
              } else {
                handleOrderPanelPlacePending({
                  orderType: ot as OrderExecutionType,
                  side,
                  entryPrice: px,
                  slPrice: Number(p.slPrice || 0),
                  tpPrice: Number(p.tpPrice || 0),
                  volume: vol,
                  riskAmount: 0,
                });
              }
              result = { executed: ot, side, price: px, volume: vol };
            } else if (cmd.type === 'SET_SYMBOL_TF') {
              if (p.symbol && !isReplayActiveRef.current) setSelectedSymbol(String(p.symbol));
              if (p.timeframe && TIMEFRAMES.includes(String(p.timeframe).toUpperCase() as LiveTimeframe)) {
                void handleSwitchTimeframe(String(p.timeframe).toUpperCase() as LiveTimeframe);
              }
              result = { symbol: p.symbol, timeframe: p.timeframe };
            } else if (cmd.type === 'CONTROL_REPLAY') {
              const act = String(p.action || '');
              if (act === 'play') setReplayPlaying(true);
              else if (act === 'pause') setReplayPlaying(false);
              else if (act === 'mode_tick') setReplayPlaybackStyle('tick');
              else if (act === 'mode_bar') setReplayPlaybackStyle('bar');
              else if (act === 'step' && isReplayActiveRef.current) {
                if (replayModeRef.current === 'bar' && replayPlaybackStyleRef.current === 'tick') {
                  stepReplaySmoothTick();
                } else {
                  stepReplayTo(replayCursorRef.current + 1, true);
                }
              }
              result = { action: act };
            } else if (cmd.type === 'NOTIFY') {
              pushToast({
                kind: (p.kind as any) || 'INFO',
                symbol: selectedSymbol,
                title: String(p.title || 'MCP Agent'),
                message: String(p.message || ''),
              });
              result = { notified: true };
            }
          } catch (e: any) {
            ok = false;
            errMsg = e?.message || String(e);
          }
          await apiFetch(apiUrl(`/chart-bridge/commands/${encodeURIComponent(cmd.id)}/ack`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ok, result, error: errMsg }),
          }).catch(() => {});
        }
      } catch {
        // ignore transient poll error
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void pollCmds(), 750);
    return () => clearInterval(timer);
  }, [
    mcpEnabled,
    selectedSymbol,
    handleDrawingsChange,
    handleApplyAiSignal,
    handleOrderPanelOpenTrade,
    handleOrderPanelPlacePending,
    stepReplaySmoothTick,
    stepReplayTo,
    handleSwitchTimeframe,
    pushToast,
  ]);

  useEffect(() => {
    if (!isAiCopilotOpen) return;
    const loadStatus = () => {
      void apiFetch(apiUrl('/chart-bridge/status'))
        .then((r) => r.json())
        .then((json) => {
          if (json?.ok) setMcpStatus(json);
        })
        .catch(() => {});
    };
    loadStatus();
    const t = setInterval(loadStatus, 3000);
    return () => clearInterval(t);
  }, [isAiCopilotOpen]);

  // Replay keyboard shortcuts (Space play/pause, arrows step)
  useEffect(() => {
    if (!isReplayActive) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setReplayPlaying((p) => !p);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setReplayPlaying(false);
        if (replayModeRef.current === 'bar' && replayPlaybackStyleRef.current === 'tick') {
          stepReplaySmoothTick();
        } else {
          stepReplayTo(replayCursorRef.current + 1, true);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setReplayPlaying(false);
        stepReplayTo(replayCursorRef.current - 1, false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isReplayActive, stepReplayTo, stepReplaySmoothTick]);

  const handlePullFullHistory = useCallback(async (allTimeframes = false) => {
    const sym = isReplayActiveRef.current ? replaySymbolRef.current : selectedSymbol;
    if (!sym) return;
    lastPullReqRef.current = Date.now();
    setHideDownloadCard(false);
    setEdgeReachedNotice(null);
    setHistoryProgress((prev) => ({
      symbol: sym,
      timeframe,
      state: 'queued',
      loadedBars: prev?.loadedBars ?? barsRef.current.length,
      targetBars: prev?.targetBars || 10000000,
      startedAt: Date.now(),
      startBars: barsRef.current.length,
      updatedAt: Date.now(),
    }));
    try {
      const res = await apiFetch(apiUrl('/live-quotes/history/pull'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: sym, timeframe, allTimeframes }),
      });
      if (res.ok) {
        const json = await res.json();
        const progList: HistoryProgressSnapshot[] = Array.isArray(json?.progress) ? json.progress : [];
        if (progList.length > 0) {
          setAllHistoryProgress((prev) => {
            const next = { ...prev };
            for (const p of progList) {
              if (p.timeframe) next[p.timeframe] = p;
            }
            return next;
          });
        }
        const first = progList.find((p) => p.timeframe === timeframe) || progList[0] || null;
        if (first) setHistoryProgress(first);
        pushToast({
          kind: 'INFO',
          symbol: sym,
          title: 'Mengunduh Riwayat Broker',
          message: `Menarik data historis ${sym} ${allTimeframes ? 'semua TF' : timeframe} dari MT5 EA...`,
        });
      }
    } catch {
      // ignore transient error
    }
  }, [selectedSymbol, timeframe, pushToast]);

  const handleLoadOlderCandles = useCallback(async () => {
    if (isReplayActiveRef.current || !selectedSymbol || loadingOlderRef.current) return;
    const current = barsRef.current;
    if (current.length === 0) return;
    const oldest = current[0].time;
    if (!hasMoreOlderRef.current) {
      // Server reached oldest bar in RAM/disk — auto-pull at most once per symbol/TF to avoid wiping pan position / looping at broker limit
      const edgeKey = `${selectedSymbol}:${timeframe}`;
      const tfProg = allHistoryProgressRef.current[timeframe];
      const alreadyComplete = tfProg?.symbol === selectedSymbol && tfProg.state === 'complete' && (tfProg.chunksReceived ?? 0) > 0;
      const alreadyActive = tfProg?.symbol === selectedSymbol && (tfProg.state === 'queued' || tfProg.state === 'downloading');
      const brokerTotal = tfProg?.symbol === selectedSymbol && tfProg.brokerTotalBars ? tfProg.brokerTotalBars : null;
      const loadedNow = Math.max(current.length, tfProg?.symbol === selectedSymbol ? (tfProg.loadedBars || 0) : 0);
      const remaining = brokerTotal && brokerTotal > loadedNow ? brokerTotal - loadedNow : 0;
      setEdgeReachedNotice({
        oldestTime: oldest,
        loadedBars: current.length,
        brokerTotalBars: brokerTotal,
        remaining,
      });
      if (!alreadyComplete && !alreadyActive && !autoPulledEdgeRef.current[edgeKey] && Date.now() - lastPullReqRef.current > 20000) {
        autoPulledEdgeRef.current[edgeKey] = true;
        void handlePullFullHistory(false);
      }
      return;
    }
    setEdgeReachedNotice(null);
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const res = await apiFetch(
        apiUrl(`/live-quotes/history/older?symbol=${encodeURIComponent(selectedSymbol)}&timeframe=${timeframe}&beforeTime=${oldest}&limit=1500`),
      );
      if (!res.ok) return;
      const json = await res.json();
      const older: LiveBar[] = Array.isArray(json?.bars) ? json.bars : [];
      setHasMoreOlder(Boolean(json?.hasMore));
      if (typeof json?.totalBars === 'number') setTotalBrokerBars(json.totalBars);
      if (older.length > 0) {
        const mergedMap = new Map<number, LiveBar>();
        for (const b of older) mergedMap.set(b.time, b);
        for (const b of barsRef.current) mergedMap.set(b.time, b);
        const merged = Array.from(mergedMap.values()).sort((a, b) => a.time - b.time).slice(-1000000);
        barsRef.current = merged;
        setCandles(merged.map(toChartCandle));
      }
    } catch {
      // ignore
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [selectedSymbol, timeframe, handlePullFullHistory]);

  // Clear stale download state when changing symbol/tf
  useEffect(() => {
    setHasMoreOlder(false);
    setEdgeReachedNotice(null);
    setHistoryProgress(null);
    setAllHistoryProgress({});
    setHideDownloadCard(false);
    setTotalBrokerBars(0);
  }, [selectedSymbol, timeframe]);

  // Poll download status smoothly as fallback over buffered proxies / Cloudflare tunnel
  useEffect(() => {
    const sym = isReplayActive ? replaySymbol : selectedSymbol;
    if (!sym || !historyProgress) return;
    if (historyProgress.state !== 'queued' && historyProgress.state !== 'downloading') return;
    const timer = setInterval(() => {
      void apiFetch(apiUrl(`/live-quotes/history/status?symbol=${encodeURIComponent(sym)}&timeframe=${timeframe}&all=1`))
        .then((r) => r.json())
        .then((json) => {
          const allList: HistoryProgressSnapshot[] = Array.isArray(json?.allProgress) ? json.allProgress : [];
          if (allList.length > 0) {
            const map: Record<string, HistoryProgressSnapshot> = {};
            for (const p of allList) {
              if (p.timeframe) map[p.timeframe] = p;
            }
            setAllHistoryProgress(map);
          }
          const activeProg: HistoryProgressSnapshot | undefined =
            allList.find((x) => x.state === 'downloading') ||
            json?.progress ||
            allList.find((x) => x.state === 'queued');
          if (activeProg) {
            setHistoryProgress(activeProg);
            if (activeProg.timeframe === timeframe && typeof activeProg.loadedBars === 'number') {
              setTotalBrokerBars(activeProg.loadedBars);
            }
          }
        })
        .catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [selectedSymbol, replaySymbol, isReplayActive, timeframe, historyProgress?.state]);

  // Auto-hide completed download card only after ALL queued TFs finish (6s grace)
  const hasActiveQueue = useMemo(
    () =>
      Object.values(allHistoryProgress).some(
        (p) => p.state === 'queued' || p.state === 'downloading',
      ),
    [allHistoryProgress],
  );
  useEffect(() => {
    if (historyProgress?.state !== 'complete' || hasActiveQueue) return;
    const t = setTimeout(() => setHideDownloadCard(true), 6000);
    return () => clearTimeout(t);
  }, [historyProgress?.state, historyProgress?.updatedAt, hasActiveQueue]);

  const activeEntry = symbols.find((s) => s.symbol === selectedSymbol);
  const isLiveMt5 = !isReplayActive && liveQuote?.source === 'mt5' && tickAgeMs <= 6000;
  const isSimLive = !isReplayActive && liveQuote?.source === 'simulator' && tickAgeMs <= 6000;
  const displaySymbol = isReplayActive ? (replaySymbol || 'BTCUSDc') : (selectedSymbol || 'BTCUSDc');
  const formatReplayTs = (ms: number) => {
    if (!ms || !Number.isFinite(ms)) return '—';
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}${replayMode === 'tick' || replayPlaybackStyle === 'tick' ? `:${pad(d.getSeconds())}` : ''}`;
  };
  const usdBalance = accountToUsd(combinedBalance, config);
  const usdEquity = accountToUsd(combinedEquity, config);
  const usdFloat = accountToUsd(combinedFloatAccount, config);

  return (
    <div className="fixed inset-0 flex flex-col h-[100dvh] max-h-[100dvh] w-full bg-[#FAF9F5] text-[#121212] overflow-hidden overscroll-none">
      {/* ── MOBILE OPSI A: Clean 2-Bar Neo-Brutalist Header (78px total — frees +112px for chart!) ── */}
      <header className="md:hidden shrink-0 bg-white border-b-2 border-[#121212] z-30 relative">
        {/* Bar 1 (44px): Back | Pair | TF | Status | More */}
        <div className="h-11 px-2 flex items-center gap-1.5 bg-[#F0F0F0] border-b border-[#121212]/20">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="h-7 w-7 flex items-center justify-center bg-white border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] rounded cursor-pointer shrink-0"
            aria-label="Kembali ke Dashboard"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
          </button>
          <div className="flex-1 min-w-0">
            <BrokerSymbolPicker
              selectedSymbol={selectedSymbol}
              fallbackSymbols={symbols.map((s) => ({
                symbol: s.symbol,
                source: s.quote.source,
                connected: s.connected,
                spreadPoints: s.quote.spreadPoints,
                digits: s.quote.digits,
                bid: s.quote.bid,
                ask: s.quote.ask,
              }))}
              catalogCount={catalogCount}
              catalogUpdatedAt={catalogUpdatedAt}
              brokerServer={terminalMeta?.server ?? null}
              syncSignal={catalogSyncSignal}
              onSelectSymbol={(sym, hint) => void handleSelectSymbol(sym, hint)}
            />
          </div>
          <select
            value={isReplayActive ? replayTimeframe : timeframe}
            disabled={isReplayActive && replaySwitchingTf}
            onChange={(e) => void handleSwitchTimeframe(e.target.value as LiveTimeframe)}
            aria-label="Timeframe"
            className="h-7 px-1.5 bg-[#121212] text-white border-2 border-[#121212] rounded font-mono text-[10px] font-black cursor-pointer shrink-0"
          >
            {TIMEFRAMES.map((tf) => (
              <option key={tf} value={tf} className="bg-white text-[#121212]">{tf}</option>
            ))}
          </select>
          <span
            className={`h-7 px-1.5 rounded border-2 border-[#121212] font-mono text-[9px] font-black uppercase inline-flex items-center gap-1 shrink-0 ${
              isReplayActive
                ? 'bg-[#FEF3C7] text-[#92400E]'
                : isLiveMt5
                  ? 'bg-[#E7F9F0] text-[#059669]'
                  : isSimLive
                    ? 'bg-[#FEF3C7] text-[#B45309]'
                    : 'bg-white text-[#525252]'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isReplayActive ? 'bg-[#D97706]' : isLiveMt5 ? 'bg-[#059669] animate-pulse' : isSimLive ? 'bg-[#D97706] animate-pulse' : 'bg-[#94A3B8]'}`} />
            {isReplayActive ? 'BT' : isLiveMt5 ? 'LIVE' : isSimLive ? 'SIM' : 'WAIT'}
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Menu cepat terminal"
            className={`h-7 w-7 flex items-center justify-center border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] rounded cursor-pointer shrink-0 ${
              mobileMenuOpen ? 'bg-[#121212] text-[#FFD000]' : 'bg-white text-[#121212]'
            }`}
          >
            <MoreHorizontal className="w-4 h-4 stroke-[2.5]" />
          </button>
        </div>

        {/* Bar 2 (34px): Clean Single-Line Equity + Float + Paper/Real pill */}
        <div
          className={`h-[34px] px-2.5 flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums ${
            combinedFloatAccount > 0.01
              ? 'bg-[#E7F9F0]'
              : combinedFloatAccount < -0.01
                ? 'bg-[#FDECEC]'
                : 'bg-[#FAF9F5]'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="text-[#64748B] font-bold text-[9px]">EQ</span>
            <strong
              className={`text-[11px] font-black ${
                combinedFloatAccount > 0.01 ? 'text-[#065F46]' : combinedFloatAccount < -0.01 ? 'text-[#991B1B]' : 'text-[#121212]'
              }`}
            >
              {formatAccountNumber(combinedEquity, isRealMode && realAcct?.currency === 'USD' ? 2 : 0)}
            </strong>
            <span className="text-[9px] text-[#64748B] truncate">
              {isRealMode && realAcct ? realAcct.currency : `(~$${usdEquity.toFixed(2)})`}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`text-[9.5px] font-black ${
                combinedFloatAccount > 0.01 ? 'text-[#059669]' : combinedFloatAccount < -0.01 ? 'text-[#DC2626]' : 'text-[#64748B]'
              }`}
            >
              {combinedFloatAccount > 0 ? '+' : ''}{formatAccountNumber(combinedFloatAccount, isRealMode && realAcct?.currency === 'USD' ? 2 : 0)}
            </span>
            {!isReplayActive && (
              <button
                type="button"
                onClick={() => {
                  if (execMode === 'PAPER') {
                    if (mt5Status?.armed) setExecMode('REAL_MT5');
                    else setShowRealMt5Modal(true);
                  } else {
                    setRealGridRunning(false);
                    setRealPolaNRunning(false);
                    setExecMode('PAPER');
                  }
                }}
                className={`px-1.5 py-0.5 rounded border border-[#121212] text-[8.5px] font-black uppercase cursor-pointer ${
                  isRealMode
                    ? mt5Status?.armed
                      ? 'bg-[#DC2626] text-white'
                      : 'bg-[#FEE2E2] text-[#991B1B]'
                    : 'bg-[#D1FAE5] text-[#065F46]'
                }`}
              >
                {isRealMode ? (mt5Status?.armed ? 'Real ON' : 'Real ▾') : 'Paper ▾'}
              </button>
            )}
            {isRealMode && (mt5Status?.armed || realSymPositions.length > 0 || realSymOrders.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('KILL SWITCH: Disarm + batal pending + tutup posisi Magic ReplayFX?')) {
                    void handleKillSwitch();
                  }
                }}
                className="px-1.5 py-0.5 rounded border border-[#121212] bg-[#DC2626] text-white text-[8.5px] font-black uppercase cursor-pointer"
              >
                Kill
              </button>
            )}
          </div>
        </div>

        {/* Mobile Quick Menu Popover */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <>
              <motion.div
                key="lt-mob-menu-bg"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-40"
                onClick={() => setMobileMenuOpen(false)}
              />
              <motion.div
                key="lt-mob-menu-pop"
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                transition={{ duration: 0.14 }}
                className="absolute top-[46px] right-2 z-50 w-[235px] bg-white border-2 border-[#121212] shadow-[4px_4px_0px_0px_#121212] rounded-lg p-2 font-mono text-[10.5px] space-y-1"
              >
                <div className="px-1.5 pb-1 border-b border-[#121212]/15 text-[9px] text-[#64748B] flex items-center justify-between">
                  <span className="font-black uppercase">Menu Terminal</span>
                  <span>{liveQuote?.source === 'mt5' && typeof liveQuote.pingMs === 'number' ? `${liveQuote.pingMs.toFixed(0)}ms` : streamStatus}</span>
                </div>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); setShowBacktestModal(true); }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-[#FFFDEB] font-bold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5"><History className="w-3.5 h-3.5 text-[#D97706]" /> {isReplayActive ? 'Cakupan Backtest' : 'Mode Backtest'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); handleToggleSimulator(); }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-[#FFFDEB] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {simulatorRunning ? <Square className="w-3.5 h-3.5 text-[#DC2626]" /> : <Play className="w-3.5 h-3.5 text-[#059669]" />}
                  <span>{simulatorRunning ? 'Stop Test Feed' : 'Mulai Test Feed'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); setUseBrokerSpread((v) => !v); }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-[#FFFDEB] font-bold flex items-center justify-between cursor-pointer"
                >
                  <span>Spread</span>
                  <span className="text-[9.5px] px-1 bg-[#EBF2FF] text-[#1040C0] border border-[#121212]/30 rounded">{useBrokerSpread ? `LIVE (${config.spreadPoints}pt)` : 'MANUAL'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    unlockTradeAudio();
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    setTradeSoundEnabled(next);
                    if (next) playTradeSound('TP', true);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-[#FFFDEB] font-bold flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">{soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#059669]" /> : <VolumeX className="w-3.5 h-3.5 text-[#DC2626]" />} Suara SL/TP</span>
                  <span className="text-[9px] font-black">{soundEnabled ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); void handlePullFullHistory(false); }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-[#FFFDEB] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#1040C0]" />
                  <span>Unduh Riwayat {timeframe}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); setShowSetupModal(true); }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-[#FFFDEB] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Setup MT5 (v3.10)</span>
                </button>
                <div className="border-t border-[#121212]/15 pt-1 flex gap-1">
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); navigate('/live-journal'); }}
                    className="flex-1 py-1.5 rounded border border-[#121212] bg-white font-black text-[9.5px] uppercase cursor-pointer"
                  >
                    Journal
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); void (isReplayActive ? handleSaveLiveBacktestToDashboard() : handleSyncToDashboard()); }}
                    className="flex-1 py-1.5 rounded border border-[#121212] bg-[#EBF2FF] text-[#1040C0] font-black text-[9.5px] uppercase cursor-pointer"
                  >
                    {isReplayActive ? 'Simpan→Dash' : 'Dashboard'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); navigate('/backtest'); }}
                  className="w-full py-1.5 rounded border border-[#121212] bg-[#FEF3C7] text-[#92400E] font-black text-[9.5px] uppercase cursor-pointer"
                >
                  Buka Chart Replay (Dukascopy)
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </header>

      {/* ── DESKTOP 2-Row Responsive Toolbar (preserved intact) ── */}
      <header className="hidden md:block shrink-0 bg-white border-b-2 border-[#121212] z-30">
        <div className="px-1.5 sm:px-3 py-1 sm:py-1.5 flex items-center justify-between gap-1 sm:gap-2">
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="h-7 w-7 sm:h-8 sm:w-8 flex items-center justify-center bg-white border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] hover:bg-[#FFFDEB] cursor-pointer shrink-0"
              title="Kembali ke Dashboard"
              aria-label="Kembali ke Dashboard"
            >
              <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
            <div className="hidden sm:flex items-center gap-1.5 px-2 h-8 bg-[#121212] text-white font-mono text-[11px] font-black uppercase shrink-0">
              <Activity className="w-3.5 h-3.5 text-[#089981]" />
              <span>Live Terminal</span>
            </div>
            <BrokerSymbolPicker
              selectedSymbol={selectedSymbol}
              fallbackSymbols={symbols.map((s) => ({
                symbol: s.symbol,
                source: s.quote.source,
                connected: s.connected,
                spreadPoints: s.quote.spreadPoints,
                digits: s.quote.digits,
                bid: s.quote.bid,
                ask: s.quote.ask,
              }))}
              catalogCount={catalogCount}
              catalogUpdatedAt={catalogUpdatedAt}
              brokerServer={terminalMeta?.server ?? null}
              syncSignal={catalogSyncSignal}
              onSelectSymbol={(sym, hint) => void handleSelectSymbol(sym, hint)}
            />
            <span
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 h-7 sm:h-8 text-[9px] sm:text-[10px] font-mono font-black uppercase border-2 border-[#121212] shrink-0 whitespace-nowrap ${
                isLiveMt5 ? 'bg-[#E7F9F0] text-[#059669]' : isSimLive ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-[#F3F4F6] text-[#525252]'
              }`}
            >
              <Radio className={`w-3 h-3 shrink-0 ${isLiveMt5 || isSimLive ? 'animate-pulse' : ''}`} />
              <span className="hidden md:inline">
                {isLiveMt5 ? `MT5 LIVE • ${activeEntry?.ticksPerSec ?? 0} t/s` : isSimLive ? `SIM • ${activeEntry?.ticksPerSec ?? 0} t/s` : 'WAIT MT5'}
              </span>
              <span className="md:hidden">{isLiveMt5 ? 'LIVE' : isSimLive ? 'SIM' : 'WAIT'}</span>
            </span>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {terminalMeta?.broker && (
              <span className="hidden xl:inline text-[10px] font-mono px-2 py-1 bg-[#FAF9F5] border border-[#121212] truncate max-w-[190px]">
                {terminalMeta.broker}{terminalMeta.server ? ` (${terminalMeta.server})` : ''}
              </span>
            )}
            <button
              type="button"
              onClick={handleToggleSimulator}
              aria-label={simulatorRunning ? 'Stop Sim' : 'Test Feed'}
              className={`flex items-center justify-center gap-1 px-1.5 sm:px-2.5 h-7 sm:h-8 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] text-[10px] sm:text-xs font-black uppercase cursor-pointer whitespace-nowrap ${
                simulatorRunning ? 'bg-[#DC2626] text-white' : 'bg-[#FFD000] text-[#121212]'
              }`}
            >
              {simulatorRunning ? <Square className="w-3 h-3 shrink-0" /> : <Play className="w-3 h-3 shrink-0" />}
              <span className="hidden sm:inline">{simulatorRunning ? 'Stop Sim' : 'Test Feed'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSetupModal(true)}
              aria-label="Setup MT5"
              className="flex items-center justify-center gap-1 px-1.5 sm:px-2.5 h-7 sm:h-8 bg-white hover:bg-[#EBF2FF] border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] text-[10px] sm:text-xs font-black uppercase cursor-pointer whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Setup MT5</span>
            </button>
          </div>
        </div>

        {/* Row 2: TF, Spread, Tools, AI Copilot, Journal, Dashboard, Replay */}
        <div className="px-1.5 sm:px-3 py-1 bg-[#FAF9F5] border-t border-[#121212]/15 flex items-center justify-between gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <div className="flex items-center gap-0.5 bg-[#F0F0F0] p-0.5 border border-[#121212]">
              {TIMEFRAMES.map((tf) => {
                const activeTf = isReplayActive ? replayTimeframe : timeframe;
                const isAct = activeTf === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    disabled={isReplayActive && replaySwitchingTf}
                    onClick={() => void handleSwitchTimeframe(tf)}
                    className={`relative px-1.5 sm:px-2 py-0.5 text-[9.5px] sm:text-[11px] font-mono font-bold cursor-pointer disabled:opacity-60 transition-colors ${
                      isAct ? 'text-white' : 'text-[#121212] hover:bg-white'
                    }`}
                  >
                    {isAct && (
                      <motion.span
                        layoutId="lt-tf-active-bg"
                        transition={MICRO_SPRING}
                        className="absolute inset-0 bg-[#121212]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{tf}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setUseBrokerSpread((v) => !v)}
              className={`px-1.5 sm:px-2 h-6 text-[9px] sm:text-[10px] font-mono font-black uppercase border border-[#121212] cursor-pointer whitespace-nowrap ${
                useBrokerSpread ? 'bg-[#EBF2FF] text-[#1040C0]' : 'bg-white text-[#525252]'
              }`}
            >
              <span className="hidden sm:inline">{useBrokerSpread ? 'Spread: LIVE' : 'Spread: MANUAL'}</span>
              <span className="sm:hidden">{useBrokerSpread ? 'SPR:LIVE' : 'SPR:MAN'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDrawingTools((v) => !v)}
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 h-6 text-[9px] sm:text-[10px] font-mono font-black uppercase border border-[#121212] cursor-pointer whitespace-nowrap ${
                showDrawingTools || activeTool !== 'cursor' ? 'bg-[#121212] text-white' : 'bg-white text-[#121212]'
              }`}
            >
              <PenTool className="w-3 h-3" />
              <span>Tools</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBacktestModal(true)}
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 h-6 text-[9px] sm:text-[10px] font-mono font-black uppercase border border-[#121212] cursor-pointer whitespace-nowrap ${
                isReplayActive ? 'bg-[#059669] text-white' : 'bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A]'
              }`}
            >
              <History className="w-3 h-3" />
              <span>{isReplayActive ? 'Backtest ON' : 'Backtest'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                unlockTradeAudio();
                setIsAiCopilotOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 h-6 text-[9px] sm:text-[10px] font-mono font-black uppercase border border-[#121212] cursor-pointer whitespace-nowrap ${
                isAiCopilotOpen ? 'bg-[#FFD000] text-[#121212]' : 'bg-white text-[#1040C0] hover:bg-[#FFFDEB]'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span className="hidden sm:inline">AI Copilot</span>
              <span className="sm:hidden">AI</span>
            </button>
            <button
              type="button"
              onClick={() => {
                unlockTradeAudio();
                const next = !soundEnabled;
                setSoundEnabled(next);
                setTradeSoundEnabled(next);
                if (next) playTradeSound('TP', true);
              }}
              title={soundEnabled ? 'Suara SL/TP aktif (klik untuk mute)' : 'Suara SL/TP mute (klik untuk aktifkan)'}
              aria-label={soundEnabled ? 'Mute suara' : 'Aktifkan suara'}
              className={`inline-flex items-center justify-center w-6 h-6 border border-[#121212] cursor-pointer shrink-0 ${
                soundEnabled ? 'bg-[#E7F9F0] text-[#059669]' : 'bg-[#FDECEC] text-[#DC2626]'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
            </button>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/live-journal')}
              className="inline-flex items-center gap-1 px-1.5 sm:px-2 h-6 text-[9px] sm:text-[10px] font-mono font-black uppercase border border-[#121212] bg-white hover:bg-[#E7F9F0] cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3 h-3 text-[#059669]" />
              <span>Journal</span>
            </button>
            <button
              type="button"
              onClick={() => void (isReplayActive ? handleSaveLiveBacktestToDashboard() : handleSyncToDashboard())}
              disabled={isReplayActive ? isSavingLiveBacktest : (isSyncingDashboard || !dbAccountId)}
              title={isReplayActive ? 'Simpan sesi backtest ini & buka di Analytics Dashboard' : 'Sync akun Live ke Analytics Dashboard'}
              className="inline-flex items-center gap-1 px-1.5 sm:px-2 h-6 text-[9px] sm:text-[10px] font-mono font-black uppercase border border-[#121212] bg-[#EBF2FF] hover:bg-[#DBEAFE] text-[#1040C0] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <BarChart3 className="w-3 h-3" />
              <span className="hidden sm:inline">{(isReplayActive ? isSavingLiveBacktest : isSyncingDashboard) ? 'Sync...' : 'Dashboard'}</span>
              <span className="sm:hidden">{(isReplayActive ? isSavingLiveBacktest : isSyncingDashboard) ? 'Sync...' : 'Dash'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/backtest')}
              className="hidden sm:inline-flex items-center gap-1 px-2 h-6 text-[9px] sm:text-[10px] font-mono font-black uppercase border border-[#121212] bg-white hover:bg-[#FFFDEB] cursor-pointer whitespace-nowrap"
            >
              <PlayCircle className="w-3 h-3 text-[#D97706]" />
              <span>Replay</span>
            </button>
            <span className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-mono font-bold px-1.5 sm:px-2 py-0.5 bg-[#E7F9F0] text-[#059669] border border-[#059669] whitespace-nowrap">
              {dbAccountId ? <Database className="w-3 h-3 shrink-0" /> : <ShieldCheck className="w-3 h-3 shrink-0" />}
              <span className="hidden lg:inline">{config.brokerSpec ? 'Exact 1:1 • DB' : dbAccountId ? 'DB Synced' : 'Read-Only'}</span>
              <span className="lg:hidden">{config.brokerSpec ? '1:1' : 'RO'}</span>
            </span>
          </div>
        </div>
      </header>

      {/* Isolated Live Backtest Control Bar */}
      <AnimatePresence initial={false}>
      {isReplayActive && (
        <motion.div
          key="lt-replay-bar"
          variants={REPLAY_BAR_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="shrink-0 bg-[#121212] text-white border-b-2 border-[#FFD000] text-[10px] font-mono overflow-hidden"
        >
          {/* Mobile Opsi A: sleek single-line 36px replay strip */}
          <div className="md:hidden h-9 px-2 flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 min-w-0">
              <span className="px-1 py-0.5 bg-[#FFD000] text-[#121212] font-black uppercase text-[8px] rounded shrink-0">
                {replayMode === 'tick' ? 'TICK' : 'BAR'}
              </span>
              <span className="text-[#34D399] font-bold text-[9.5px] truncate tabular-nums">
                {formatReplayTs(replayCurrentTimeMs)}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  stepReplayTo(replayCursorRef.current - 1, false);
                }}
                disabled={replayCursor <= 0}
                aria-label="Mundur 1 langkah"
                className="h-6 w-6 flex items-center justify-center bg-white/10 hover:bg-white/20 disabled:opacity-40 border border-white/20 rounded cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setReplayPlaying((p) => !p)}
                aria-label={replayPlaying ? 'Pause replay' : 'Play replay'}
                className={`h-6 px-2 flex items-center gap-0.5 font-black uppercase text-[9px] border rounded cursor-pointer ${
                  replayPlaying ? 'bg-[#F59E0B] text-[#121212] border-[#F59E0B]' : 'bg-[#059669] text-white border-[#059669]'
                }`}
              >
                {replayPlaying ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  if (replayModeRef.current === 'bar' && replayPlaybackStyleRef.current === 'tick') {
                    stepReplaySmoothTick();
                  } else {
                    stepReplayTo(replayCursorRef.current + 1, true);
                  }
                }}
                disabled={replayCursor >= replayTotal - 1}
                aria-label="Maju 1 langkah"
                className="h-6 w-6 flex items-center justify-center bg-white/10 hover:bg-white/20 disabled:opacity-40 border border-white/20 rounded cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              {replayMode === 'bar' && (
                <button
                  type="button"
                  onClick={() => setReplayPlaybackStyle((st) => (st === 'tick' ? 'bar' : 'tick'))}
                  className={`h-6 px-1.5 font-black uppercase text-[8.5px] border border-white/25 rounded cursor-pointer ${
                    replayPlaybackStyle === 'tick' ? 'bg-[#059669] text-white' : 'bg-[#2563EB] text-white'
                  }`}
                >
                  {replayPlaybackStyle}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const speeds: Array<1 | 2 | 5 | 10 | 25> = [1, 2, 5, 10, 25];
                  setReplaySpeed((s) => speeds[(speeds.indexOf(s) + 1) % speeds.length]);
                }}
                className="h-6 px-1.5 bg-white/10 border border-white/20 rounded font-black text-[9px] cursor-pointer"
                aria-label={`Kecepatan ${replaySpeed}x`}
              >
                {replaySpeed}x
              </button>
              <button
                type="button"
                onClick={handleExitLiveBacktest}
                aria-label="Keluar backtest"
                className="h-6 px-1.5 bg-[#DC2626] text-white font-black uppercase text-[8.5px] border border-white/25 rounded cursor-pointer"
              >
                Exit
              </button>
            </div>
          </div>

          {/* Desktop full replay bar (preserved intact) */}
          <div className="hidden md:flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 max-w-full">
            <span className="px-1.5 py-0.5 bg-[#FFD000] text-[#121212] font-black uppercase text-[9px] shrink-0">
              BACKTEST ({replaySource === 'mt5' ? 'MT5' : 'SIM'} {replayMode === 'tick' ? 'TICK' : 'BAR'})
            </span>
            <strong className="text-[11px] shrink-0">{replaySymbol}</strong>
            <span className="text-[#93C5FD] inline-flex items-center gap-1 shrink-0">
              {replayTimeframe}
              {replaySwitchingTf && (
                <span className="inline-block w-2.5 h-2.5 border border-[#93C5FD] border-t-transparent rounded-full animate-spin" />
              )}
            </span>
            <span className="text-[#34D399] font-bold shrink-0">
              {formatReplayTs(replayCurrentTimeMs)}
            </span>
            <span className="text-white/70 shrink-0">
              ({replayCursor + 1}/{replayTotal}<span className="hidden sm:inline"> → {formatReplayTs(replayEndTimeMs)}</span>)
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0, replayTotal - 1)}
            value={replayCursor}
            onChange={(e) => {
              setReplayPlaying(false);
              stepReplayTo(Number(e.target.value), false);
            }}
            aria-label="Scrubber posisi backtest"
            className="flex-1 min-w-[110px] accent-[#FFD000] cursor-pointer"
          />

          <div className="flex flex-wrap items-center gap-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setReplayPlaying(false);
                stepReplayTo(replayCursorRef.current - 1, false);
              }}
              disabled={replayCursor <= 0}
              title="Mundur 1 langkah"
              className="h-6 w-6 flex items-center justify-center bg-white/10 hover:bg-white/20 disabled:opacity-40 border border-white/20 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setReplayPlaying((p) => !p)}
              title={replayPlaying ? 'Pause' : 'Play'}
              className={`h-6 px-2 flex items-center gap-1 font-black uppercase border cursor-pointer ${
                replayPlaying ? 'bg-[#F59E0B] text-[#121212] border-[#F59E0B]' : 'bg-[#059669] text-white border-[#059669]'
              }`}
            >
              {replayPlaying ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
              <span>{replayPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setReplayPlaying(false);
                if (replayModeRef.current === 'bar' && replayPlaybackStyleRef.current === 'tick') {
                  stepReplaySmoothTick();
                } else {
                  stepReplayTo(replayCursorRef.current + 1, true);
                }
              }}
              disabled={replayCursor >= replayTotal - 1}
              title={replayMode === 'tick' || replayPlaybackStyle === 'tick' ? 'Maju 1 tick halus' : 'Maju 1 bar'}
              className="h-6 w-6 flex items-center justify-center bg-white/10 hover:bg-white/20 disabled:opacity-40 border border-white/20 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            {replayMode === 'bar' && (
              <div className="flex items-center border border-white/25 overflow-hidden" title="Pilih gerakan candle: TICK (halus seperti live) atau BAR (lompat per candle)">
                {(['tick', 'bar'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReplayPlaybackStyle(st)}
                    className={`h-6 px-1.5 font-black uppercase text-[9px] cursor-pointer ${
                      replayPlaybackStyle === st
                        ? st === 'tick'
                          ? 'bg-[#059669] text-white'
                          : 'bg-[#2563EB] text-white'
                        : 'bg-white/10 text-white/75 hover:bg-white/20'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                const speeds: Array<1 | 2 | 5 | 10 | 25> = [1, 2, 5, 10, 25];
                setReplaySpeed((s) => speeds[(speeds.indexOf(s) + 1) % speeds.length]);
              }}
              className="h-6 px-1.5 bg-white/10 hover:bg-white/20 border border-white/20 font-black cursor-pointer"
              title="Ubah kecepatan replay (1x - 25x)"
            >
              {replaySpeed}x
            </button>
            <button
              type="button"
              onClick={handleReset}
              title="Reset saldo virtual backtest"
              className="h-6 w-6 flex items-center justify-center bg-white/10 hover:bg-white/20 border border-white/20 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setShowBacktestModal(true)}
              className="h-6 px-1.5 bg-white/10 hover:bg-white/20 border border-white/20 font-bold uppercase text-[9px] cursor-pointer"
            >
              Cakupan
            </button>
            <button
              type="button"
              disabled={isSavingLiveBacktest}
              onClick={() => void handleSaveLiveBacktestToDashboard()}
              title="Simpan hasil backtest terisolasi ke Dashboard (terpisah dari akun Live)"
              className="h-6 px-2 bg-[#1040C0] hover:bg-[#0D3399] disabled:opacity-50 text-white font-black uppercase text-[9px] border border-white/30 inline-flex items-center gap-1 cursor-pointer"
            >
              <Save className="w-3 h-3" />
              <span>{isSavingLiveBacktest ? 'Simpan...' : 'Simpan→Dash'}</span>
            </button>
            <button
              type="button"
              onClick={handleExitLiveBacktest}
              className="h-6 px-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white font-black uppercase text-[9px] border border-white/30 cursor-pointer"
            >
              Keluar Live
            </button>
          </div>
          </div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Dedicated Telemetry Bar (Desktop only — tucked cleanly inside ⋯ menu on mobile) */}
      {(selectedSymbol || isReplayActive) && (
        <div className="hidden md:flex shrink-0 bg-white border-b border-[#121212]/25 px-3 py-1 flex-nowrap overflow-x-auto scrollbar-none whitespace-nowrap items-center gap-x-2.5 text-[10px] font-mono tabular-nums">
          <strong className="text-[10px] sm:text-[11px] shrink-0">{displaySymbol}</strong>
          <span className="text-[#DC2626] font-bold shrink-0">Bid {metrics.bid > 0 ? metrics.bid.toFixed(liveQuote?.digits ?? 2) : '--'}</span>
          <span className="text-[#2563EB] font-bold shrink-0">Ask {metrics.ask > 0 ? metrics.ask.toFixed(liveQuote?.digits ?? 2) : '--'}</span>
          {isReplayActive ? (
            <span className="text-[#059669] font-bold shrink-0">ISOLATED REPLAY • Spread {config.spreadPoints}pt</span>
          ) : (
            <>
              <span className="font-bold shrink-0">{liveQuote?.source === 'mt5' && typeof liveQuote.pingMs === 'number' ? `Ping ${liveQuote.pingMs.toFixed(0)}ms` : 'Ping --'}</span>
              {liveQuote?.source === 'mt5' && typeof liveQuote.eaPushMs === 'number' && <span className="text-[#525252] shrink-0">EA {liveQuote.eaPushMs.toFixed(0)}ms</span>}
              <span className={`shrink-0 ${streamStatus === 'connected' ? 'text-[#059669]' : 'text-[#B45309]'}`}>{streamTransport}: {streamStatus}</span>
              {liveQuote && <span className="text-[#525252] shrink-0">age {tickAgeMs}ms</span>}
              <span className="text-[#525252] shrink-0">
                {(totalBrokerBars || candles.length).toLocaleString()} bar
              </span>
              <button
                type="button"
                onClick={() => void handlePullFullHistory(false)}
                disabled={historyProgress?.state === 'queued' || historyProgress?.state === 'downloading'}
                className="px-1.5 py-0.5 bg-[#EBF2FF] hover:bg-[#DBEAFE] disabled:opacity-50 text-[#1040C0] border border-[#1040C0] font-black uppercase text-[8.5px] inline-flex items-center gap-0.5 cursor-pointer shrink-0"
                title="Unduh semua riwayat candle dari broker MT5"
              >
                <Download className="w-2.5 h-2.5" />
                <span>
                  {historyProgress?.state === 'downloading'
                    ? `${Math.min(99, Math.round((historyProgress.loadedBars / Math.max(1, historyProgress.brokerTotalBars && historyProgress.brokerTotalBars < historyProgress.targetBars ? historyProgress.brokerTotalBars : historyProgress.targetBars)) * 100))}%${historyProgress.barsPerSec ? ` • ${fmtBarsRate(historyProgress.barsPerSec)}` : ''}`
                    : historyProgress?.state === 'queued' || hasActiveQueue
                      ? `Unduh ${Object.values(allHistoryProgress).filter((p) => p.state === 'complete').length}/${Math.max(1, Object.values(allHistoryProgress).filter((p) => p.state !== 'idle').length)} TF...`
                      : historyProgress?.state === 'complete' && !hideDownloadCard
                        ? 'Selesai ✓'
                        : 'Unduh Semua'}
                </span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Dedicated Pinned Equity Strip (Desktop only — mobile has clean Bar 2 above!) */}
      {(selectedSymbol || isReplayActive) && (
        <div
          className={`hidden md:flex shrink-0 border-b-2 border-[#121212] px-3 py-1 font-mono tabular-nums flex-wrap items-center justify-between gap-x-3 gap-y-0.5 transition-colors ${
            combinedFloatAccount > 0.01
              ? 'bg-[#E7F9F0]'
              : combinedFloatAccount < -0.01
                ? 'bg-[#FDECEC]'
                : 'bg-[#FAF9F5]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                combinedFloatAccount > 0.01
                  ? 'bg-[#059669] animate-pulse'
                  : combinedFloatAccount < -0.01
                    ? 'bg-[#DC2626] animate-pulse'
                    : 'bg-[#94A3B8]'
              }`}
            />
            <span className="text-[9px] sm:text-[9.5px] font-black uppercase tracking-wider text-[#525252]">Equity</span>
            <strong
              className={`text-xs sm:text-sm font-black ${
                combinedFloatAccount > 0.01
                  ? 'text-[#065F46]'
                  : combinedFloatAccount < -0.01
                    ? 'text-[#991B1B]'
                    : 'text-[#121212]'
              }`}
            >
              {formatAccountNumber(combinedEquity, isRealMode && realAcct?.currency === 'USD' ? 2 : 0)} {isRealMode && realAcct ? realAcct.currency : metrics.unit}
            </strong>
            <span className="text-[9.5px] font-bold text-[#525252]">
              {isRealMode && realAcct ? `#${realAcct.login}` : `(~$${usdEquity.toFixed(2)})`}
            </span>
            <span
              className={`text-[8.5px] font-black uppercase px-1.5 py-0.5 border border-[#121212] ${
                isReplayActive
                  ? 'bg-[#FEF3C7] text-[#B45309]'
                  : isRealMode
                    ? mt5Status?.armed
                      ? 'bg-[#DC2626] text-white animate-pulse'
                      : 'bg-[#FEE2E2] text-[#991B1B]'
                    : 'bg-[#D1FAE5] text-[#065F46]'
              }`}
            >
              {isReplayActive
                ? 'Isolated'
                : isRealMode
                  ? `${realAcct?.tradeMode || 'MT5'} ${mt5Status?.armed ? 'ARMED' : 'DISARMED'}`
                  : 'Paper DB'}
            </span>
            {!isReplayActive && (
              <div className="inline-flex border border-[#121212] bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setRealGridRunning(false);
                    setRealPolaNRunning(false);
                    setExecMode('PAPER');
                  }}
                  className={`px-1.5 py-0.5 text-[8.5px] font-black uppercase cursor-pointer ${
                    execMode === 'PAPER' ? 'bg-[#121212] text-[#FFD000]' : 'text-[#525252] hover:bg-[#FAF9F5]'
                  }`}
                >
                  Paper
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (mt5Status?.armed) setExecMode('REAL_MT5');
                    else setShowRealMt5Modal(true);
                  }}
                  className={`px-1.5 py-0.5 text-[8.5px] font-black uppercase cursor-pointer border-l border-[#121212] inline-flex items-center gap-0.5 ${
                    execMode === 'REAL_MT5' ? 'bg-[#DC2626] text-white' : 'text-[#991B1B] hover:bg-[#FEF2F2]'
                  }`}
                >
                  <ShieldAlert className="w-2.5 h-2.5" />
                  <span>Real MT5</span>
                </button>
              </div>
            )}
            {isRealMode && (
              <button
                type="button"
                onClick={() => setShowRealMt5Modal(true)}
                className="px-1.5 py-0.5 text-[8.5px] font-black uppercase border border-[#121212] bg-white hover:bg-[#FFFDEB] cursor-pointer"
              >
                {mt5Status?.armed ? 'Guard' : 'ARM'}
              </button>
            )}
            {isRealMode && (mt5Status?.armed || realSymPositions.length > 0 || realSymOrders.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('KILL SWITCH: Disarm + batal semua pending + tutup posisi Magic ReplayFX sekarang?')) {
                    void handleKillSwitch();
                  }
                }}
                className="px-1.5 py-0.5 text-[8.5px] font-black uppercase border border-[#121212] bg-[#DC2626] hover:bg-[#B91C1C] text-white cursor-pointer"
              >
                Kill
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[9.5px] sm:text-[10.5px]">
            <span className="text-[#525252]">
              Saldo: <strong className="text-[#121212]">{formatAccountNumber(combinedBalance, isRealMode && realAcct?.currency === 'USD' ? 2 : 0)} {isRealMode && realAcct ? realAcct.currency : metrics.unit}</strong>
            </span>
            <span
              className={`font-black ${
                combinedFloatAccount > 0.01
                  ? 'text-[#059669]'
                  : combinedFloatAccount < -0.01
                    ? 'text-[#DC2626]'
                    : 'text-[#64748B]'
              }`}
            >
              Float: {combinedFloatAccount > 0 ? '+' : ''}
              {formatAccountNumber(combinedFloatAccount, isRealMode && realAcct?.currency === 'USD' ? 2 : 0)} {isRealMode && realAcct ? realAcct.currency : metrics.unit}
            </span>
            {isRealMode && realAcct && (
              <span className="text-[#525252]">
                Margin: <strong className="text-[#121212]">{formatAccountNumber(realAcct.margin, realAcct.currency === 'USD' ? 2 : 0)}</strong>
              </span>
            )}
            {!isRealMode && Math.abs(polaNMetrics.netPnlAccount) > 0.01 && (
              <span className={`px-1.5 py-0.5 border border-[#121212]/30 bg-white font-black text-[9px] sm:text-[9.5px] ${polaNMetrics.netPnlAccount >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}`}>
                Pola N: {polaNMetrics.netPnlAccount >= 0 ? '+' : ''}{formatAccountNumber(polaNMetrics.netPnlAccount, 0)}
              </span>
            )}
            {(realMartingaleViewMetrics.buyBasket?.tpPrice || realMartingaleViewMetrics.sellBasket?.tpPrice) && (
              <span className="px-1.5 py-0.5 border border-[#059669] bg-[#E7F9F0] text-[#065F46] font-black text-[9px] sm:text-[9.5px]">
                TP:{' '}
                {[
                  realMartingaleViewMetrics.buyBasket?.tpPrice
                    ? `B ${realMartingaleViewMetrics.buyBasket.tpPrice.toFixed(liveQuote?.digits ?? 2)}`
                    : null,
                  realMartingaleViewMetrics.sellBasket?.tpPrice
                    ? `S ${realMartingaleViewMetrics.sellBasket.tpPrice.toFixed(liveQuote?.digits ?? 2)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Main Split Workspace — Desktop: side-by-side; Mobile: spacious Opsi A tab views */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 min-w-0 overflow-hidden">
        {/* Chart Area: Desktop always visible; Mobile visible when mobileNav === 'chart' */}
        <div
          className={`relative min-w-0 min-h-0 bg-white ${
            mobileNav === 'chart' ? 'flex flex-col flex-1' : 'hidden md:flex md:flex-col md:flex-1'
          }`}
        >
          <div className="relative flex-1 min-h-0 w-full flex overflow-hidden">
            {showDrawingTools && (
              <div className="hidden md:block shrink-0 p-1 bg-[#FAF9F5] border-r-2 border-[#121212] overflow-y-auto z-20">
                <DrawingToolbar
                  layoutIdPrefix="lt-desk-draw"
                  activeTool={activeTool}
                  onToolChange={setActiveTool}
                  onDeleteSelected={() => {
                    if (!selectedDrawingId) return;
                    handleDrawingsChange(drawings.filter((d) => d.id !== selectedDrawingId));
                    setSelectedDrawingId(null);
                  }}
                  onDeleteAll={() => {
                    handleDrawingsChange([]);
                    setSelectedDrawingId(null);
                  }}
                  hasSelectedDrawing={Boolean(selectedDrawingId)}
                  hasDrawings={drawings.length > 0}
                  lockRR={lockRR}
                  onToggleLockRR={() => setLockRR((v) => !v)}
                  isAiCopilotOpen={isAiCopilotOpen}
                  onToggleAiCopilot={() => setIsAiCopilotOpen((v) => !v)}
                />
              </div>
            )}

            <div ref={chartAreaRef} className="relative flex-1 min-w-0 min-h-0 overflow-hidden touch-none overscroll-none">
              {/* Mobile Collapsible Slim Translucent LEFT Drawing Rail (32px, 1-tap fold!) */}
              <MobileDrawingRail
                layoutIdPrefix="lt-mob-rail"
                activeTool={activeTool}
                onToolChange={setActiveTool}
                onDeleteSelected={() => {
                  if (!selectedDrawingId) return;
                  handleDrawingsChange(drawings.filter((d) => d.id !== selectedDrawingId));
                  setSelectedDrawingId(null);
                }}
                onDeleteAll={() => {
                  handleDrawingsChange([]);
                  setSelectedDrawingId(null);
                }}
                hasSelectedDrawing={Boolean(selectedDrawingId)}
                hasDrawings={drawings.length > 0}
                lockRR={lockRR}
                onToggleLockRR={() => setLockRR((v) => !v)}
              />
              <CandlestickChart
                ref={chartHandleRef}
                candles={candles}
                timeframe={isReplayActive ? replayTimeframe : timeframe}
                symbol={displaySymbol}
                isLoading={awaitingBars && candles.length === 0}
                appMode="replay"
                isPlaying={isReplayActive && replayPlaying}
                activeTrade={activeOrderTrade}
                activeTrades={activeChartTrades}
                indicators={indicators}
                onIndicatorsChange={setIndicators}
                activeTool={activeTool}
                onToolChange={setActiveTool}
                drawings={drawings}
                onDrawingsChange={handleDrawingsChange}
                selectedDrawingId={selectedDrawingId}
                onSelectDrawing={setSelectedDrawingId}
                followReplay={followLive}
                onDisableFollowReplay={() => setFollowLive(false)}
                onReplaySelectionClick={handleDoubleTapReplayStart}
                onLoadOlderCandles={handleLoadOlderCandles}
                lockRR={lockRR}
                pendingOrders={displayedPendingOrders}
                onCancelPendingOrder={handleCancelPendingOrder}
                onEditPendingOrder={handleEditPendingOrder}
                onCloseActiveTrade={(id) => handleClosePosition(id || activeOrderTrade?.id || '')}
                onModifyActiveTrade={handleModifyActiveTrade}
                plannedOrder={plannedTrade}
                onPlannedOrderChange={handlePlannedOrderChange}
                onExecutePlannedTrade={() => void handleConfirmVisualOrder()}
                isVisualOrderActive={isVisualOrderActive}
                onConfirmVisualOrder={handleConfirmVisualOrder}
                onCancelVisualOrder={handleCancelVisualOrder}
                balance={usdBalance}
                equity={usdEquity}
                floatingPnL={usdFloat}
                hasOpenPositions={isRealMode ? realSymPositions.length > 0 : (simState.positions.length > 0 || polaNState.positions.length > 0)}
                overlayLines={overlayLines}
                polaNVisual={polaNVisual}
                isLiveMode={!isReplayActive}
                currentTimeMs={isReplayActive ? replayCurrentTimeMs : (liveQuote?.timeMs ?? null)}
              />

              {/* Non-blocking Loading / Detailed Deep History Download Progress Card / Edge Reached Notice */}
              {(loadingOlder || (historyProgress && !hideDownloadCard && (historyProgress.state === 'queued' || historyProgress.state === 'downloading' || historyProgress.state === 'complete')) || (edgeReachedNotice && !isReplayActive)) && (
                <div className="absolute bottom-14 md:bottom-9 left-1/2 -translate-x-1/2 z-30 pointer-events-auto max-w-[calc(100%-16px)]">
                  {historyProgress && !hideDownloadCard && (historyProgress.state === 'queued' || historyProgress.state === 'downloading' || historyProgress.state === 'complete') ? (
                    <DownloadProgressCard
                      symbol={displaySymbol}
                      active={historyProgress}
                      allTimeframes={Object.values(allHistoryProgress)}
                      variant="floating"
                      onRetry={() => void handlePullFullHistory(Object.keys(allHistoryProgress).length > 1)}
                      onDismiss={() => setHideDownloadCard(true)}
                    />
                  ) : loadingOlder ? (
                    <div className="flex items-center gap-2 bg-[#121212]/95 text-white border-2 border-[#FFD000] px-3 py-1.5 shadow-[2px_2px_0px_0px_#121212] font-mono text-[10px] font-bold">
                      <div className="w-3 h-3 border-2 border-[#FFD000] border-t-transparent animate-spin rounded-full shrink-0" />
                      <span className="truncate">Memuat candle lama dari server...</span>
                    </div>
                  ) : edgeReachedNotice ? (
                    <div
                      className={`flex flex-wrap items-center gap-2 border-2 px-2.5 py-1.5 shadow-[2px_2px_0px_0px_#121212] font-mono text-[9.5px] font-bold ${
                        edgeReachedNotice.remaining > 50
                          ? 'bg-[#FFFBEB] text-[#92400E] border-[#D97706]'
                          : 'bg-[#121212]/95 text-white border-[#FFD000]'
                      }`}
                    >
                      <span>
                        Ujung data{' '}
                        {new Date(edgeReachedNotice.oldestTime * 1000).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                        })}{' '}
                        ({edgeReachedNotice.loadedBars.toLocaleString()} bar)
                        {edgeReachedNotice.remaining > 50
                          ? ` • Tersisa ${edgeReachedNotice.remaining.toLocaleString()} bar di MT5 (pasang ulang EA v2.12 + Reset Inputs)`
                          : ' • Batas data tersimpan tercapai'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handlePullFullHistory(false)}
                        className="px-1.5 py-0.5 bg-[#059669] hover:bg-[#047857] text-white font-black uppercase border border-[#121212] cursor-pointer"
                      >
                        Tarik Ulang
                      </button>
                      <button
                        type="button"
                        aria-label="Tutup pemberitahuan ujung data"
                        onClick={() => setEdgeReachedNotice(null)}
                        className="px-1 opacity-75 hover:opacity-100 cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ) : null}
                </div>
              )}

              {/* Floating Active Drawing Tool Pill (Mobile) */}
              {selectedSymbol && activeTool !== 'cursor' && (
                <div className="md:hidden absolute top-2 left-2 z-[35] flex items-center gap-1.5 bg-[#121212] text-white px-2.5 py-1 border border-white/20 shadow-[2px_2px_0px_0px_#FFD000] text-[10px] font-mono font-bold">
                  <span className="uppercase">{activeTool.replace('_', ' ')}</span>
                  <span className="text-white/70">• tarik di chart</span>
                  <button
                    type="button"
                    onClick={() => setActiveTool('cursor')}
                    className="ml-1 px-1.5 py-0.5 bg-[#DC2626] text-white font-black uppercase text-[9px] cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              )}

              {/* Floating Draggable MurplyFX AI Copilot (exact Chart Replay behavior) */}
              <AnimatePresence>
                {isAiCopilotOpen && (
                  <motion.div
                    drag
                    dragMomentum={false}
                    dragConstraints={chartAreaRef}
                    dragElastic={0.04}
                    initial={{ opacity: 0, scale: 0.95, y: -10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -10 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute top-2 right-2 sm:top-3 sm:right-3 z-30 w-[min(320px,calc(100%-16px))] sm:w-[360px] max-w-[calc(100%-16px)] max-h-[calc(100%-16px)] sm:max-h-[calc(100%-24px)] overflow-y-auto overflow-x-hidden pointer-events-auto"
                  >
                    <AiReplayCopilot
                      className="!w-full"
                      symbol={displaySymbol}
                      timeframe={isReplayActive ? replayTimeframe : timeframe}
                      currentPrice={metrics.bid}
                      candles={candles}
                      balance={usdBalance}
                      recentTrades={simState.history}
                      initialStrategyBias={aiStrategyHint}
                      onApplySignal={handleApplyAiSignal}
                      onExecuteMarket={(p) =>
                        handleOrderPanelOpenTrade({
                          side: p.side,
                          entryPrice: p.entryPrice,
                          slPrice: p.slPrice || 0,
                          tpPrice: p.tpPrice || 0,
                          volume: 0.01,
                          riskAmount: 0,
                        })
                      }
                      onPlacePending={(p) =>
                        handleOrderPanelPlacePending({
                          orderType: p.orderType as OrderExecutionType,
                          side: p.side,
                          entryPrice: p.price,
                          slPrice: p.slPrice || 0,
                          tpPrice: p.tpPrice || 0,
                          volume: 0.01,
                          riskAmount: 0,
                        })
                      }
                      onAddDrawings={(items) => handleDrawingsChange([...drawingsRef.current, ...items])}
                      onClearDrawings={() => {
                        handleDrawingsChange([]);
                        setSelectedDrawingId(null);
                      }}
                      isLiveRealMode={!isReplayActive}
                      mcpEnabled={mcpEnabled}
                      onToggleMcp={setMcpEnabled}
                      mcpStatus={mcpStatus}
                      onClose={() => setIsAiCopilotOpen(false)}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Reused Chart Replay Toast — Calm bottom-left inside chart area (never blocks OrderPanel BUY/SELL on mobile Split!) */}
              <div className="absolute bottom-11 md:bottom-9 left-2 z-[45] pointer-events-none w-[min(280px,calc(100%-16px))] flex justify-start">
                <TradeNotificationToast toast={toast} onDismiss={() => setToast(null)} />
              </div>

              {/* Empty state when no MT5/simulator feed yet */}
              {!selectedSymbol && !isReplayActive && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#FAF9F5]/95 p-4">
                  <div className="max-w-md w-full bg-white border-2 border-[#121212] shadow-[5px_5px_0px_0px_#121212] p-5 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-black uppercase">
                      <Radio className="w-5 h-5 text-[#089981]" />
                      <span>Menunggu Live Feed Dari MT5 Exness</span>
                    </div>
                    <p className="text-xs text-[#404040] leading-relaxed">
                      Terminal ini memakai ulang <strong>UI &amp; Engine Chart Replay</strong> (TradingViewChart, OrderPanel, DrawingToolbar, AI Copilot, Martingale) langsung dengan feed real-time MT5 &amp; SQLite Journal.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setShowSetupModal(true)}
                        className="py-2 bg-[#121212] text-white text-xs font-black uppercase border-2 border-[#121212] cursor-pointer"
                      >
                        Detail Setup MT5
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleSimulator}
                        className="py-2 bg-[#FFD000] text-[#121212] text-xs font-black uppercase border-2 border-[#121212] cursor-pointer"
                      >
                        Coba Test Feed
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBacktestModal(true)}
                      className="w-full py-2 bg-[#E7F9F0] hover:bg-[#D1FAE5] text-[#065F46] text-xs font-black uppercase border-2 border-[#059669] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <History className="w-4 h-4" />
                      <span>Lihat Cakupan Tick &amp; Backtest</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Opsi A Mobile Docked SELL | − LOT + | BUY bar (zero overlap with candles/volume!) */}
          {(selectedSymbol || isReplayActive) && (
            <MobileDockedOrderBar
              bidLabel={metrics.bid > 0 ? metrics.bid.toFixed(liveQuote?.digits ?? 2) : '--'}
              askLabel={metrics.ask > 0 ? metrics.ask.toFixed(liveQuote?.digits ?? 2) : '--'}
              lot={mobileLot}
              lotStep={config.brokerSpec?.lotStep && config.brokerSpec.lotStep > 0 ? config.brokerSpec.lotStep : 0.01}
              minLot={config.brokerSpec?.minLot && config.brokerSpec.minLot > 0 ? config.brokerSpec.minLot : 0.01}
              maxLot={config.brokerSpec?.maxBrokerLot && config.brokerSpec.maxBrokerLot > 0 ? config.brokerSpec.maxBrokerLot : 200}
              onLotChange={setMobileLot}
              onSell={() => handleManualEntry('SELL', mobileLot)}
              onBuy={() => handleManualEntry('BUY', mobileLot)}
              sellDisabled={metrics.bid <= 0}
              buyDisabled={metrics.ask <= 0}
            />
          )}
        </div>

        {/* Mobile Full-View AI Copilot Tab */}
        {mobileNav === 'ai' && (
          <div className="md:hidden flex-1 min-h-0 overflow-y-auto bg-[#F4F4F0] p-2">
            <AiReplayCopilot
              className="!w-full"
              symbol={displaySymbol}
              timeframe={isReplayActive ? replayTimeframe : timeframe}
              currentPrice={metrics.bid}
              candles={candles}
              balance={usdBalance}
              recentTrades={simState.history}
              initialStrategyBias={aiStrategyHint}
              onApplySignal={handleApplyAiSignal}
              onExecuteMarket={(p) =>
                handleOrderPanelOpenTrade({
                  side: p.side,
                  entryPrice: p.entryPrice,
                  slPrice: p.slPrice || 0,
                  tpPrice: p.tpPrice || 0,
                  volume: mobileLot,
                  riskAmount: 0,
                })
              }
              onPlacePending={(p) =>
                handleOrderPanelPlacePending({
                  orderType: p.orderType as OrderExecutionType,
                  side: p.side,
                  entryPrice: p.price,
                  slPrice: p.slPrice || 0,
                  tpPrice: p.tpPrice || 0,
                  volume: mobileLot,
                  riskAmount: 0,
                })
              }
              onAddDrawings={(items) => handleDrawingsChange([...drawingsRef.current, ...items])}
              onClearDrawings={() => {
                handleDrawingsChange([]);
                setSelectedDrawingId(null);
              }}
              isLiveRealMode={!isReplayActive}
              mcpEnabled={mcpEnabled}
              onToggleMcp={setMcpEnabled}
              mcpStatus={mcpStatus}
              onClose={() => setMobileNav('chart')}
            />
          </div>
        )}

        {/* Unified Right Sidebar (Desktop: always visible; Mobile: shown cleanly in Order or Bot tab!) */}
        <aside
          className={`w-full md:w-72 lg:w-80 shrink-0 md:border-l-2 border-[#121212] bg-[#F4F4F0] min-h-0 overflow-hidden flex-col ${
            mobileNav === 'order' || mobileNav === 'bot'
              ? 'flex flex-1 h-full md:flex-none'
              : 'hidden md:flex md:flex-none md:h-full'
          }`}
        >
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
            <div className={mobileNav === 'order' ? 'hidden md:block' : 'block'}>
            <BotStrategyPanel
              activeStrategy={activeBotStrategy}
              onChangeStrategy={setActiveBotStrategy}
              martingaleProps={{
                compactBot: true,
                symbol: displaySymbol,
                config,
                state: realMartingaleViewState,
                metrics: realMartingaleViewMetrics,
                mode: 'live',
                digits: liveQuote?.digits ?? 2,
                liveTelemetry: {
                  pingMs: liveQuote?.source === 'mt5' && typeof liveQuote.pingMs === 'number' ? liveQuote.pingMs : null,
                  eaPushMs: liveQuote?.source === 'mt5' && typeof liveQuote.eaPushMs === 'number' ? liveQuote.eaPushMs : null,
                  pendingExecCount,
                  useBrokerSpread,
                  source: liveQuote?.source ?? null,
                  dbSynced: isRealMode ? Boolean(mt5Status?.connected) : (!isReplayActive && Boolean(dbAccountId)),
                  accountName: isReplayActive
                    ? 'Backtest Terisolasi'
                    : isRealMode
                      ? realAcct
                        ? `MT5 ${realAcct.tradeMode} #${realAcct.login}`
                        : 'MT5 Real (Offline)'
                      : dbAccountName,
                },
                isReplayMode: true,
                isChartPlaying: isReplayActive ? replayPlaying : true,
                onConfigChange: handleConfigChange,
                onToggleBot: handleToggleBot,
                onToggleChartPlay: () => {
                  if (isReplayActiveRef.current) setReplayPlaying((p) => !p);
                },
                onStepForward: () => {
                  if (isReplayActiveRef.current) {
                    setReplayPlaying(false);
                    if (replayModeRef.current === 'bar' && replayPlaybackStyleRef.current === 'tick') {
                      stepReplaySmoothTick();
                    } else {
                      stepReplayTo(replayCursorRef.current + 1, true);
                    }
                  }
                },
                onActivateReplay: () => setShowBacktestModal(true),
                onManualEntry: handleManualEntry,
                onManualCloseAll: handleManualCloseAll,
                onManualCloseSide: handleManualCloseSide,
                onClosePosition: handleClosePosition,
                onReset: handleReset,
              }}
              polaNProps={{
                symbol: displaySymbol,
                timeframe,
                digits: liveQuote?.digits ?? 2,
                config: polaNConfig,
                acctConfig: config,
                state: realPolaNViewState,
                box: polaNBox,
                metrics: realPolaNViewMetrics,
                onConfigChange: (patch) => setPolaNConfig((prev) => ({ ...prev, ...patch })),
                onToggleBot: handleTogglePolaNBot,
                onArmNow: handleArmPolaNNow,
                onDrawBox: handleDrawPolaNBox,
                onAskAi: () => {
                  setAiStrategyHint('POLA_N');
                  setIsAiCopilotOpen(true);
                },
                onCancelPending: (id) => {
                  if (isRealMode && id.startsWith('mt5ord_')) {
                    const ticket = Number(id.replace('mt5ord_', ''));
                    if (ticket > 0) void dispatchMt5Order({ action: 'CANCEL_ORDER', symbol: selectedSymbol, ticket, tag: 'POLA_N' });
                    return;
                  }
                  const next = cancelPolaNPending(polaNStateRef.current, id, Date.now());
                  polaNStateRef.current = next;
                  setPolaNState(next);
                },
                onClosePosition: (id) => {
                  if (isRealMode && id.startsWith('mt5pos_')) {
                    const ticket = Number(id.replace('mt5pos_', ''));
                    if (ticket > 0) void dispatchMt5Order({ action: 'CLOSE_POSITION', symbol: selectedSymbol, ticket, tag: 'POLA_N' });
                    return;
                  }
                  const next = closePolaNPositionManual(polaNStateRef.current, id, metrics.bid, metrics.ask, Date.now(), configRef.current);
                  polaNStateRef.current = next;
                  setPolaNState(next);
                },
                onReset: () => {
                  polaNLastBarMsRef.current = null;
                  const fresh = createInitialPolaNState();
                  polaNStateRef.current = fresh;
                  setPolaNState(fresh);
                },
              }}
              timedProps={{
                symbol: displaySymbol,
                digits: liveQuote?.digits ?? 2,
                config: timedConfig,
                acctConfig: config,
                state: timedState,
                metrics: timedMetrics,
                isRealMode,
                onConfigChange: (patch) => {
                  const next = { ...timedConfigRef.current, ...patch };
                  timedConfigRef.current = next;
                  setTimedConfig(next);
                },
                onToggleBot: () => {
                  if (isRealMode) {
                    pushToast({
                      kind: 'INFO',
                      symbol: selectedSymbol,
                      title: 'Strategi Jam 04→16 (Paper)',
                      message: 'Mode aman aktif: beralih ke PAPER atau Backtest untuk menjalankan strategi otomatis.',
                    });
                    return;
                  }
                  const nextRunning = !timedStateRef.current.isRunning;
                  const next: TimedWindowState = {
                    ...timedStateRef.current,
                    isRunning: nextRunning,
                    statusNote: nextRunning ? 'Menunggu jam entry...' : 'Dijeda',
                  };
                  timedStateRef.current = next;
                  setTimedState(next);
                  pushToast({
                    kind: 'INFO',
                    symbol: displaySymbol,
                    title: nextRunning ? 'Jam 04→16 AKTIF' : 'Jam 04→16 Pause',
                    message: next.statusNote,
                  });
                },
                onManualEntry: () => {
                  if (isRealMode) return;
                  const q = liveQuoteRef.current;
                  const bid = metrics.bid || q?.bid || 0;
                  const ask = metrics.ask || q?.ask || bid;
                  const tMs = isReplayActiveRef.current ? replayCurrentTimeMsRef.current : (q?.timeMs || Date.now());
                  const snap = computeTimedEmaSnapshot(barsRef.current, timedConfigRef.current, (bid + ask) / 2);
                  const res = openTimedWindowManual(timedStateRef.current, bid, ask, tMs, combinedBalance, timedConfigRef.current, configRef.current, snap);
                  timedStateRef.current = res.state;
                  setTimedState(res.state);
                  if (res.event) pushToast({ kind: 'INFO', symbol: displaySymbol, title: 'Jam 04→16 Entry', message: res.event.message });
                },
                onManualClose: () => {
                  if (isRealMode) return;
                  const q = liveQuoteRef.current;
                  const bid = metrics.bid || q?.bid || 0;
                  const ask = metrics.ask || q?.ask || bid;
                  const tMs = isReplayActiveRef.current ? replayCurrentTimeMsRef.current : (q?.timeMs || Date.now());
                  const res = closeTimedWindowPositionManual(timedStateRef.current, bid, ask, tMs, configRef.current);
                  timedStateRef.current = res.state;
                  setTimedState(res.state);
                  if (res.event) pushToast({ kind: 'INFO', symbol: displaySymbol, title: 'Jam 04→16 Close', message: res.event.message });
                },
                onReset: () => {
                  const fresh = createInitialTimedWindowState();
                  timedStateRef.current = fresh;
                  setTimedState(fresh);
                },
              }}
            />
            </div>
            <div className={mobileNav === 'bot' ? 'hidden md:block' : 'block'}>
            <OrderPanel
              ref={orderPanelRef}
              symbol={displaySymbol}
              candles={candles}
              currentPrice={tradeSide === 'LONG' ? (metrics.ask || metrics.bid) : metrics.bid}
              balance={usdBalance}
              equity={usdEquity}
              floatingPnL={usdFloat}
              riskPercent={riskPercent}
              onRiskPercentChange={setRiskPercent}
              activeTrade={activeOrderTrade}
              pendingOrders={displayedPendingOrders}
              onCancelPendingOrder={handleCancelPendingOrder}
              onEditPendingOrder={handleEditPendingOrder}
              onOpenTrade={handleOrderPanelOpenTrade}
              onPlaceOrder={handleOrderPanelPlacePending}
              onVisualOrderSubmit={handleSubmitVisualOrder}
              onCloseTrade={(id) => handleClosePosition(id)}
              onModifyTrade={handleModifyActiveTrade}
              selectedSideOverride={tradeSide}
              onSideChange={setTradeSide}
              selectedOrderTypeOverride={orderTypeOverride}
              appMode="replay"
              onPlannedTradeChange={handleOrderPanelPlannedTradeChange}
              suppressPlannedSync={isVisualOrderActive}
              onPickChartEntry={handlePickChartEntry}
              controlledEntryPrice={controlledEntryPrice}
              controlledSlPrice={controlledSlPrice}
              controlledTpPrice={controlledTpPrice}
              lockRR={lockRR}
              onToggleLockRR={() => setLockRR((v) => !v)}
              priceSourceLabel="Harga Live MT5"
              contractSizeOverride={activeContractSize}
              digitsOverride={liveQuote?.digits ?? 2}
            />
            </div>
          </div>
        </aside>
      </div>

      {/* ── MOBILE OPSI A: Clean 4-Tab Bottom Navigation Bar ── */}
      <nav
        aria-label="Navigasi Terminal Mobile"
        className="md:hidden shrink-0 h-12 bg-white border-t-2 border-[#121212] pb-[env(safe-area-inset-bottom)] grid grid-cols-4 font-mono text-[9.5px] font-black uppercase select-none z-30"
      >
        {([
          { id: 'chart' as const, label: 'Chart', icon: CandleIcon },
          { id: 'order' as const, label: 'Order', icon: ReceiptText },
          { id: 'bot' as const, label: 'Bot', icon: Bot },
          { id: 'ai' as const, label: 'AI', icon: Sparkles },
        ]).map((tab, idx) => {
          const Icon = tab.icon;
          const active = mobileNav === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'ai') unlockTradeAudio();
                setMobileNav(tab.id);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                idx < 3 ? 'border-r border-[#121212]/15' : ''
              } ${active ? 'text-[#121212]' : 'text-[#64748B]'}`}
            >
              {active && (
                <motion.span
                  layoutId="lt-bottom-nav-act"
                  transition={MICRO_SPRING}
                  className="absolute inset-0 bg-[#FFD000]"
                  aria-hidden="true"
                />
              )}
              <Icon className="relative z-10 w-4 h-4 stroke-[2.2]" />
              <span className="relative z-10 leading-none">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Live Tick Coverage & Isolated Backtest Modal */}
      <LiveBacktestModal
        open={showBacktestModal}
        defaultSymbol={selectedSymbol || replaySymbol || 'BTCUSDc'}
        defaultTimeframe={timeframe}
        defaultAccountMode={config.accountMode}
        defaultBalanceIdr={config.initialBalanceIdr}
        defaultBalanceUsd={config.initialBalanceUsd}
        defaultIdcPerIdr={config.idcPerIdr}
        defaultStrategyType={activeBotStrategy}
        onClose={() => setShowBacktestModal(false)}
        onStartBacktest={handleStartLiveBacktest}
        onStartSimulator={() => void handleToggleSimulator()}
        onOpenParquetReplay={() => navigate('/backtest')}
      />

      {/* Real MT5 Execution Control & Safety Guard Modal (Hub v3.10) */}
      <RealMt5ControlModal
        open={showRealMt5Modal}
        status={mt5Status}
        onClose={() => setShowRealMt5Modal(false)}
        onStatusUpdated={(next) => setMt5Status(next)}
        onEnterRealMode={() => setExecMode('REAL_MT5')}
        onKillSwitch={() => void handleKillSwitch()}
      />

      {/* Setup MT5 Modal */}
      <AnimatePresence>
      {showSetupModal && (
        <motion.div
          key="lt-setup-backdrop"
          variants={BACKDROP_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
          onClick={() => setShowSetupModal(false)}
        >
          <motion.div
            key="lt-setup-dialog"
            variants={MODAL_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            role="dialog"
            aria-modal="true"
            aria-labelledby="setup-mt5-title"
            className="max-w-lg w-full bg-white border-2 border-[#121212] shadow-[6px_6px_0px_0px_#121212]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 bg-[#121212] text-white flex items-center justify-between">
              <h2 id="setup-mt5-title" className="font-mono text-xs font-black uppercase">Setup MT5 Universal Hub (v3.10 / v2.12)</h2>
              <button type="button" aria-label="Tutup modal Setup MT5" onClick={() => setShowSetupModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="p-2.5 bg-[#FEF2F2] border border-[#DC2626] text-[11px] font-bold text-[#991B1B] space-y-1">
                <div>
                  Untuk <strong>eksekusi order REAL</strong> (Manual + Grid/Martingale + Pola N) + sync saldo/posisi 1:1 dalam <strong>1 file EA</strong>, pakai <code>ReplayFX_RealTradeHub.mq5</code> (<strong>v3.10</strong>).
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowSetupModal(false);
                    setShowRealMt5Modal(true);
                  }}
                  className="px-2 py-1 bg-[#DC2626] text-white text-[10px] font-black uppercase border border-[#121212] cursor-pointer"
                >
                  Buka Kontrol &amp; Guard Real MT5
                </button>
              </div>
              <div className="p-2.5 bg-[#E7F9F0] border border-[#059669] text-[11px] font-bold text-[#065F46]">
                Untuk mode baca saja (read-only tanpa OrderSend), tetap tersedia <code>ReplayFX_LiveQuoteFeed.mq5</code> (<strong>v2.12</strong>).
              </div>
              <div className="space-y-1">
                <div className="font-black uppercase text-[10px]">File EA Terpadu (salin ke MQL5/Experts/ lalu F7 Compile)</div>
                <code className="block p-2 bg-[#F4F4F0] border border-[#121212] font-mono text-[10px] break-all">
                  server/integrations/mt5/ReplayFX_RealTradeHub.mq5
                </code>
              </div>
              <div className="space-y-1">
                <div className="font-black uppercase text-[10px]">URL WebRequest MT5</div>
                <div className="flex items-center gap-1">
                  <code className="flex-1 p-2 bg-[#F4F4F0] border border-[#121212] font-mono text-[11px]">http://127.0.0.1:5000</code>
                  <button type="button" onClick={() => copyText('url', 'http://127.0.0.1:5000')} className="p-2 border-2 border-[#121212] bg-white hover:bg-[#FFFDEB] cursor-pointer">
                    {copiedKey === 'url' ? <Check className="w-4 h-4 text-[#059669]" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <div className="font-black uppercase text-[10px]">InpApiKey</div>
                <div className="flex items-center gap-1">
                  <code className="flex-1 p-2 bg-[#F4F4F0] border border-[#121212] font-mono text-[11px]">replayfx_secret_token_123</code>
                  <button type="button" onClick={() => copyText('key', 'replayfx_secret_token_123')} className="p-2 border-2 border-[#121212] bg-white hover:bg-[#FFFDEB] cursor-pointer">
                    {copiedKey === 'key' ? <Check className="w-4 h-4 text-[#059669]" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button type="button" onClick={() => setShowSetupModal(false)} className="w-full py-2 bg-[#121212] text-white font-black uppercase text-xs cursor-pointer">
                Tutup
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
