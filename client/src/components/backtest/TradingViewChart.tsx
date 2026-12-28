import { AnimatePresence, motion } from 'framer-motion';
import { GripHorizontal, ChevronDown, ChevronUp, Plus, X, Edit3, Trash2, XCircle, SlidersHorizontal } from 'lucide-react';
import { ChartNewsOverlay } from './ChartNewsOverlay';
import {
  EconomicNewsCluster,
  EconomicNewsEvent,
  fetchEconomicNews,
  formatCandleCountdown,
  getTimeframeSecondsSafe,
  impactColor,
  impactRank,
} from '../../utils/economicNews';
import { format } from 'date-fns';
import { getOrderTypeLabel, validateOrderPrices } from './OrderTypes';
import { calculateAdaptiveSlDistance } from '../../shared/backtestEngine';
import {
  applyDrawingHandleDrag,
  calcFibLevelPrice,
  CLASSIC_FIBONACCI_LEVELS,
  createChartCoordMapper,
  DEFAULT_FIBONACCI_LEVELS,
  DrawingHandleType,
  FibLevelConfig,
  formatFibRatio,
  getTimeframeSeconds,
  hitTestDrawings,
  HoveredDrawingState,
  loadSavedFibTemplate,
  OverlayCandlePoint,
  OverlayDrawingItem,
  renderDrawingsOnCanvas,
  saveFibTemplate,
} from './chartDrawingOverlay';
import { PolaNVisualData, renderPolaNIndicatorOnCanvas } from './polaNCanvasIndicator';
import React, { useRef, useEffect, useCallback, useState, useImperativeHandle } from 'react';
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  IChartApi,
  ISeriesApi,
  UTCTimestamp,
  ColorType,
  CrosshairMode,
  LineStyle,
} from 'lightweight-charts';
import { ChartTimeframe, TradeSide } from '../../shared/backtestEngine';
import { PendingOrderRecord, OrderExecutionType } from './OrderTypes';

export type AppMode = 'analysis' | 'selecting' | 'replay';

export interface ChartCandle {
  time: string | Date | number;
  open: number;
  high: number;
  low: number;
  close: number;
  tickVolume?: number;
}

export interface ActiveTradeMarker {
  id?: string;
  side: TradeSide;
  entryPrice: number;
  slPrice: number;
  tpPrice: number;
  volume: number;
}

export interface ChartIndicators {
  sma20: boolean;
  sma50: boolean;
  sma200: boolean;
}

export interface PlannedOrderPreview {
  orderType?: OrderExecutionType;
  side: 'BUY' | 'SELL';
  entryPrice: number;
  slPrice?: number | null;
  tpPrice?: number | null;
  lotSize: number;
  riskAmount: number;
  targetProfit?: number;
  rrRatio?: number;
  isValid?: boolean;
  validationError?: string;
  hasSL?: boolean;
  hasTP?: boolean;
}

export interface DrawingItem {
  id: string;
  type: string;
  [key: string]: any;
}

export interface ChartOverlayLine {
  id?: string;
  price: number;
  title: string;
  color: string;
  lineWidth?: 1 | 2 | 3 | 4;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  axisLabelVisible?: boolean;
}

export interface CandlestickChartHandle {
  /** Imperative O(1) live/replay candle update without triggering React re-renders of 100k+ bars */
  updateTailCandle: (candle: ChartCandle) => void;
  /** Imperative ordered batch update for high-speed replay frames (e.g. 10x / 25x) */
  updateTailCandles: (candles: ChartCandle[]) => void;
}

export interface CandlestickChartProps {
  candles: ChartCandle[];
  timeframe?: ChartTimeframe;
  symbol?: string;
  isLoading?: boolean;
  error?: string | null;
  appMode?: AppMode;
  activeTrade?: ActiveTradeMarker | null;
  activeTrades?: ActiveTradeMarker[];
  indicators?: ChartIndicators;
  onIndicatorsChange?: (indicators: ChartIndicators) => void;
  activeTool?: string;
  onToolChange?: (tool: any) => void;
  drawings?: DrawingItem[];
  onDrawingsChange?: (drawings: DrawingItem[]) => void;
  selectedDrawingId?: string | null;
  onSelectDrawing?: (id: string | null) => void;
  onReplaySelectionClick?: (time: Date) => void;
  onSelectionTimeChange?: (time: Date | null) => void;
  onLoadOlderCandles?: () => void;
  onLoadNewerCandles?: () => void;
  followReplay?: boolean;
  onDisableFollowReplay?: () => void;
  lockRR?: boolean;
  isFullscreen?: boolean;
  pendingOrders?: PendingOrderRecord[];
  onCancelPendingOrder?: (id: string) => void;
  onEditPendingOrder?: (order: PendingOrderRecord) => void;
  onCloseActiveTrade?: (tradeId?: string) => void;
  onModifyActiveTrade?: (tradeId: string, updates: { slPrice?: number; tpPrice?: number }) => Promise<void> | void;
  plannedOrder?: PlannedOrderPreview | null;
  onPlannedOrderChange?: (newPlanned: { entryPrice: number; slPrice: number; tpPrice: number; lotSize?: number }) => void;
  onExecutePlannedTrade?: (pos?: any) => void;
  isVisualOrderActive?: boolean;
  onConfirmVisualOrder?: () => void;
  onCancelVisualOrder?: () => void;
  isTimeframeLoading?: boolean;
  balance?: number;
  equity?: number;
  floatingPnL?: number;
  floatingR?: number;
  hasOpenPositions?: boolean;
  overlayLines?: ChartOverlayLine[];
  polaNVisual?: PolaNVisualData | null;
  isMobile?: boolean;
  isPlaying?: boolean;
  /** Optional clock override (ms) for replay / isolated live backtest candle countdown & news relative times */
  currentTimeMs?: number | null;
  /** True when streaming live broker quotes (checks real Date.now() vs candle close; shows CLOSED if stale) */
  isLiveMode?: boolean;
  showCandleTimer?: boolean;
  showNews?: boolean;
}

// Convert any ISO string / Date / timestamp to Unix seconds integer (UTCTimestamp)
function toUtcTimestamp(timeInput: string | Date | number): UTCTimestamp {
  if (typeof timeInput === 'number') {
    return (timeInput > 10000000000 ? Math.floor(timeInput / 1000) : timeInput) as UTCTimestamp;
  }
  const d = typeof timeInput === 'string' ? new Date(timeInput) : timeInput;
  return Math.floor(d.getTime() / 1000) as UTCTimestamp;
}

// Calculate simple moving average
function calculateSMAData(candles: { time: UTCTimestamp; close: number }[], period: number) {
  const result: { time: UTCTimestamp; value: number }[] = [];
  if (candles.length < period) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += candles[i].close;
  }
  result.push({ time: candles[period - 1].time, value: sum / period });

  for (let i = period; i < candles.length; i++) {
    sum += candles[i].close - candles[i - period].close;
    result.push({ time: candles[i].time, value: sum / period });
  }
  return result;
}

function isIndexOrCryptoSymbol(sym: string): boolean {
  return (
    sym.includes('NSX') ||
    sym.includes('NAS') ||
    sym.includes('NDX') ||
    sym.includes('USTEC') ||
    sym.includes('US100') ||
    sym.includes('US30') ||
    sym.includes('US500') ||
    sym.includes('SPX') ||
    sym.includes('DAX') ||
    sym.includes('BTC') ||
    sym.includes('ETH') ||
    sym.includes('SOL')
  );
}

// Format price stepping based on symbol
function formatPriceStep(price: number, symbol?: string): number {
  const sym = (symbol || '').toUpperCase();
  if (isIndexOrCryptoSymbol(sym) || sym.includes('XAU') || sym.includes('XAG') || sym.includes('JPY')) {
    return Math.round(price * 100) / 100;
  }
  if (
    sym.includes('EUR') ||
    sym.includes('GBP') ||
    sym.includes('AUD') ||
    sym.includes('NZD') ||
    sym.includes('USD')
  ) {
    return Math.round(price * 100000) / 100000;
  }
  return Math.round(price * 100) / 100;
}

// Format price display text
function formatPriceDisplay(price: number, symbol?: string): string {
  if (!price || isNaN(price)) return '0.00';
  const sym = (symbol || '').toUpperCase();
  if (isIndexOrCryptoSymbol(sym) || sym.includes('XAU') || sym.includes('XAG') || sym.includes('JPY')) {
    return price.toFixed(2);
  }
  if (
    sym.includes('EUR') ||
    sym.includes('GBP') ||
    sym.includes('AUD') ||
    sym.includes('NZD') ||
    sym.includes('USD')
  ) {
    return price.toFixed(5);
  }
  return price.toFixed(2);
}

// Draw a sleek handle line + compact pill clipped inside plot area (never slices through right price-scale labels)
function drawHandle(
  ctx: CanvasRenderingContext2D,
  y: number,
  label: string,
  priceText: string,
  color: string,
  borderColor: string,
  _shadowColor: string,
  dashed: boolean,
  badgeX: number,
  plotWidth: number,
  isMobile: boolean,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.globalAlpha = 0.9;
  if (dashed) {
    ctx.setLineDash([5, 4]);
  } else {
    ctx.setLineDash([]);
  }
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(plotWidth, y);
  ctx.stroke();
  ctx.restore();

  const badgeText = priceText ? `${label} ${priceText}` : label;
  ctx.save();
  ctx.font = isMobile ? 'bold 11px "JetBrains Mono", "Fira Code", monospace' : 'bold 9.5px "JetBrains Mono", "Fira Code", monospace';
  const textW = ctx.measureText(badgeText).width;
  const padX = isMobile ? 8 : 6;
  const badgeW = textW + padX * 2;
  const badgeH = isMobile ? 20 : 17;
  const bx = Math.max(4, Math.min(plotWidth - badgeW - 4, badgeX));
  const by = y - badgeH / 2;

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(bx, by, badgeW, badgeH, 3);
  ctx.fill();

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 0.75;
  ctx.setLineDash([]);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, bx + padX, y);
  ctx.restore();
}

export const CandlestickChart = React.forwardRef<CandlestickChartHandle, CandlestickChartProps>(function CandlestickChart({
  candles,
  timeframe = 'M1',
  symbol = 'XAUUSD',
  isLoading = false,
  error = null,
  appMode = 'analysis',
  activeTrade,
  activeTrades,
  pendingOrders = [],
  indicators = { sma20: true, sma50: true, sma200: false },
  activeTool = 'cursor',
  onToolChange,
  drawings = [],
  onDrawingsChange,
  selectedDrawingId,
  onSelectDrawing,
  lockRR = false,
  onReplaySelectionClick,
  onSelectionTimeChange,
  onLoadOlderCandles,
  onLoadNewerCandles,
  followReplay = true,
  onDisableFollowReplay,
  plannedOrder,
  onPlannedOrderChange,
  isVisualOrderActive,
  onConfirmVisualOrder,
  onCancelVisualOrder,
  onCancelPendingOrder,
  onEditPendingOrder,
  onCloseActiveTrade,
  onModifyActiveTrade,
  overlayLines = [],
  polaNVisual = null,
  isMobile = false,
  isPlaying = false,
  currentTimeMs = null,
  isLiveMode,
  showCandleTimer = true,
  showNews = true,
}, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const dragCanvasRef = useRef<HTMLCanvasElement>(null);
  const countdownBadgeRef = useRef<HTMLDivElement>(null);
  const hoveredNewsXRef = useRef<number | null>(null);
  const selectedNewsXRef = useRef<number | null>(null);
  const selectedNewsImpactRef = useRef<EconomicNewsEvent['impact'] | null>(null);
  const currentTimeMsRef = useRef<number | null>(currentTimeMs);
  currentTimeMsRef.current = currentTimeMs;
  const effectiveLiveMode = isLiveMode ?? (currentTimeMs === null && appMode !== 'replay');
  const isLiveModeRef = useRef<boolean>(effectiveLiveMode);
  isLiveModeRef.current = effectiveLiveMode;

  const [timerEnabled, setTimerEnabled] = useState<boolean>(() => {
    if (!showCandleTimer) return false;
    try {
      const saved = window.localStorage.getItem('replayfx_show_timer_v1');
      if (saved === '0') return false;
    } catch {}
    return true;
  });
  const timerEnabledRef = useRef<boolean>(timerEnabled);
  timerEnabledRef.current = timerEnabled;

  const [newsEnabled, setNewsEnabled] = useState<boolean>(() => {
    if (!showNews) return false;
    try {
      const saved = window.localStorage.getItem('replayfx_show_news_v1');
      if (saved === '0') return false;
    } catch {}
    return true;
  });
  const [newsImpactFilter, setNewsImpactFilter] = useState<'all' | 'medium' | 'high'>(() => {
    try {
      const saved = window.localStorage.getItem('replayfx_news_impact_v1');
      if (saved === 'high' || saved === 'medium' || saved === 'all') return saved;
    } catch {}
    return 'all';
  });
  const [showAllCurrencies, setShowAllCurrencies] = useState<boolean>(false);
  const [newsEvents, setNewsEvents] = useState<EconomicNewsEvent[]>([]);
  const [newsCurrencies, setNewsCurrencies] = useState<string[]>([]);
  const [newsLoading, setNewsLoading] = useState<boolean>(false);
  const [newsStale, setNewsStale] = useState<boolean>(false);
  const [newsFetchedAt, setNewsFetchedAt] = useState<number>(0);
  const [newsDrawerOpen, setNewsDrawerOpen] = useState<boolean>(false);
  const [selectedNewsCluster, setSelectedNewsCluster] = useState<EconomicNewsCluster | null>(null);
  const [visibleNewsClusters, setVisibleNewsClusters] = useState<EconomicNewsCluster[]>([]);
  const [newsPlotWidth, setNewsPlotWidth] = useState<number>(320);
  const lastNewsPinSigRef = useRef<string>('');
  const lastNewsScanKeyRef = useRef<string>('');
  const newsEventsRef = useRef<EconomicNewsEvent[]>([]);
  newsEventsRef.current = newsEvents;
  const newsEnabledRef = useRef<boolean>(newsEnabled);
  newsEnabledRef.current = newsEnabled;

  const updateCandleCountdownDom = useCallback(() => {
    const el = countdownBadgeRef.current;
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const canvas = dragCanvasRef.current;
    if (!el) return;
    if (!timerEnabledRef.current || !chart || !series || !canvas || !sortedCandlesRef.current.length) {
      el.style.display = 'none';
      return;
    }
    const sc = sortedCandlesRef.current;
    const last = sc[sc.length - 1];
    const lastCandleSec = Math.floor(last.timeMs / 1000);
    const tfSec = getTimeframeSecondsSafe(timeframeRef.current);
    const closeSec = lastCandleSec + tfSec;
    const nowRefSec = isLiveModeRef.current
      ? Math.floor(Date.now() / 1000)
      : currentTimeMsRef.current !== null && currentTimeMsRef.current > 0
        ? Math.floor(currentTimeMsRef.current / 1000)
        : closeSec - tfSec;

    let label = '';
    let bgColor = '#089981';
    if (isLiveModeRef.current && nowRefSec > closeSec + tfSec * 2) {
      label = 'CLOSED';
      bgColor = '#64748B';
    } else {
      const remaining = Math.max(0, closeSec - nowRefSec);
      label = formatCandleCountdown(remaining, tfSec);
      const lastBar = candlesRef.current[candlesRef.current.length - 1];
      const isBull = lastBar ? lastBar.close >= lastBar.open : true;
      bgColor = isBull ? '#089981' : '#F23645';
    }

    const y = series.priceToCoordinate(last.close);
    if (y === null || !Number.isFinite(y) || y < 0 || y > canvas.height - 26) {
      el.style.display = 'none';
      return;
    }
    const rightScaleW = chart.priceScale('right').width();
    // Tuck cleanly directly beneath the active price label on the right scale (or flush right edge if hidden)
    const badgeH = 16;
    const maxTop = Math.max(4, canvas.height - 28 - badgeH);
    const topPx = y + 10 > maxTop ? Math.max(4, y - 10 - badgeH) : Math.max(4, y + 10);
    el.style.display = 'flex';
    el.style.top = `${Math.round(topPx)}px`;
    el.style.right = '0px';
    el.style.width = rightScaleW > 20 ? `${Math.round(rightScaleW)}px` : 'auto';
    el.style.backgroundColor = bgColor;
    el.textContent = label;
  }, []);

  const syncVisibleNewsPins = useCallback(() => {
    const chart = chartRef.current;
    const canvas = dragCanvasRef.current;
    if (!chart || !canvas) return;
    const rightW = chart.priceScale('right').width();
    const plotW = Math.max(40, canvas.width - rightW);
    const evList = newsEventsRef.current;
    if (!newsEnabledRef.current || evList.length === 0 || !sortedCandlesRef.current.length) {
      lastNewsScanKeyRef.current = '';
      if (lastNewsPinSigRef.current !== 'EMPTY') {
        lastNewsPinSigRef.current = 'EMPTY';
        setVisibleNewsClusters([]);
        setNewsPlotWidth(plotW);
      }
      return;
    }
    const sorted = sortedCandlesRef.current;
    const tfSec = getTimeframeSecondsSafe(timeframeRef.current);
    const tsApi = chart.timeScale();
    const visRange = tsApi.getVisibleLogicalRange();
    const scanKey = `${Math.round(plotW)}|${evList.length}|${sorted.length}|${timeframeRef.current}|${sorted[sorted.length - 1].timeMs}|${visRange ? `${Math.round(visRange.from)}:${Math.round(visRange.to)}` : 'n'}`;
    if (scanKey === lastNewsScanKeyRef.current) return;
    lastNewsScanKeyRef.current = scanKey;
    const firstSec = Math.floor(sorted[0].timeMs / 1000) - tfSec;
    const lastSec = Math.floor(sorted[sorted.length - 1].timeMs / 1000) + tfSec * 2;

    const byBucket = new Map<number, EconomicNewsEvent[]>();
    for (const ev of evList) {
      if (ev.timeSec < firstSec || ev.timeSec > lastSec) continue;
      const bucketSec = Math.floor(ev.timeSec / tfSec) * tfSec;
      const arr = byBucket.get(bucketSec);
      if (arr) arr.push(ev);
      else byBucket.set(bucketSec, [ev]);
    }

    const rawClusters: EconomicNewsCluster[] = [];
    for (const [bucketSec, grp] of Array.from(byBucket.entries()).sort((a, b) => a[0] - b[0])) {
      let x = tsApi.timeToCoordinate(bucketSec as UTCTimestamp);
      if (x === null && prevSeriesMetaRef.current?.sortedTimes.length) {
        // Fallback binary search to nearest existing bar timestamp
        const arr = prevSeriesMetaRef.current.sortedTimes;
        let lo = 0;
        let hi = arr.length - 1;
        let best = arr[0];
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          best = arr[mid];
          if (arr[mid] < bucketSec) lo = mid + 1;
          else if (arr[mid] > bucketSec) hi = mid - 1;
          else break;
        }
        if (Math.abs(best - bucketSec) <= tfSec * 4) {
          x = tsApi.timeToCoordinate(best as UTCTimestamp);
        }
      }
      if (x === null || x < 14 || x > plotW - 14) continue;
      let topImpact: EconomicNewsEvent['impact'] = 'Low';
      for (const e of grp) {
        if (impactRank(e.impact) > impactRank(topImpact)) topImpact = e.impact;
      }
      // Cluster tightly spaced pins (<22px apart) so circles never overlap on mobile/zoom-out
      const prev = rawClusters[rawClusters.length - 1];
      if (prev && Math.abs(x - prev.x) < 22) {
        prev.events.push(...grp);
        if (impactRank(topImpact) > impactRank(prev.highestImpact)) {
          prev.highestImpact = topImpact;
        }
        prev.x = Math.round((prev.x + x) / 2);
      } else {
        rawClusters.push({
          key: `nc_${bucketSec}`,
          bucketSec,
          x: Math.round(x),
          highestImpact: topImpact,
          events: [...grp],
        });
      }
    }

    const sig = `${Math.round(plotW)}|${rawClusters.map((c) => `${c.key}:${c.x}:${c.events.length}`).join(',')}`;
    if (sig !== lastNewsPinSigRef.current) {
      lastNewsPinSigRef.current = sig;
      setNewsPlotWidth(plotW);
      setVisibleNewsClusters(rawClusters);
    }
  }, []);

  const loadNews = useCallback(async (forceRefresh = false) => {
    setNewsLoading(true);
    try {
      const res = await fetchEconomicNews(symbolRef.current, {
        all: showAllCurrencies,
        impact: newsImpactFilter,
        refresh: forceRefresh,
      });
      if (res.ok) {
        setNewsEvents(Array.isArray(res.events) ? res.events : []);
        setNewsCurrencies(Array.isArray(res.currencies) ? res.currencies : []);
        setNewsStale(Boolean(res.stale));
        setNewsFetchedAt(res.fetchedAt || Date.now());
      }
    } catch {
      // fail silently so chart stays uninterrupted offline
    } finally {
      setNewsLoading(false);
    }
  }, [showAllCurrencies, newsImpactFilter]);

  useEffect(() => {
    void loadNews(false);
    const interval = setInterval(() => void loadNews(false), 15 * 60 * 1000);
    return () => clearInterval(interval);
  }, [symbol, showAllCurrencies, newsImpactFilter, loadNews]);

  useEffect(() => {
    const id = window.setInterval(() => {
      updateCandleCountdownDom();
    }, 1000);
    updateCandleCountdownDom();
    return () => window.clearInterval(id);
  }, [updateCandleCountdownDom, timeframe, timerEnabled, effectiveLiveMode]);

  useEffect(() => {
    selectedNewsXRef.current = selectedNewsCluster ? selectedNewsCluster.x : null;
    selectedNewsImpactRef.current = selectedNewsCluster ? selectedNewsCluster.highestImpact : null;
    redrawDragCanvasRefSafe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNewsCluster]);

  useEffect(() => {
    lastNewsPinSigRef.current = '';
    syncVisibleNewsPins();
  }, [newsEvents, newsEnabled, timeframe, candles.length, syncVisibleNewsPins]);

  const redrawDragCanvasRefSafe = () => {
    requestAnimationFrame(() => redrawDragCanvas());
  };
  const [dblConfirm, setDblConfirm] = useState<{ time: Date; price: number } | null>(null);
  // Floating Panel State
  const overlayPosRef = useRef<{ x: number; y: number } | null>(null);
  const overlayDragState = useRef({
    isDragging: false,
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0,
  });
  const [overlayCollapsed, setOverlayCollapsed] = useState<boolean>(false);
  const overlayContainerRef = useRef<HTMLDivElement>(null);
  const [lotInputStr, setLotInputStr] = useState<string>('0.01');
  const [selectedActiveTradePopup, setSelectedActiveTradePopup] = useState<ActiveTradeMarker | null>(null);
  const [editActiveSlStr, setEditActiveSlStr] = useState<string>('');
  const [editActiveTpStr, setEditActiveTpStr] = useState<string>('');
  const [activeModifyError, setActiveModifyError] = useState<string | null>(null);
  const [isSavingActiveModify, setIsSavingActiveModify] = useState<boolean>(false);
  const [selectedPendingPopup, setSelectedPendingPopup] = useState<PendingOrderRecord | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingFibId, setEditingFibId] = useState<string | null>(null);
  const [newFibRatioStr, setNewFibRatioStr] = useState<string>('1.618');
  const [newFibColor, setNewFibColor] = useState<string>('#D97706');

  useEffect(() => {
    if (!activeTrade) {
      setSelectedActiveTradePopup(null);
      setActiveModifyError(null);
    } else if (selectedActiveTradePopup && (!selectedActiveTradePopup.id || selectedActiveTradePopup.id === activeTrade.id)) {
      setSelectedActiveTradePopup(activeTrade);
    }
  }, [activeTrade]);

  useEffect(() => {
    if (selectedPendingPopup && !pendingOrders.some((p) => p.id === selectedPendingPopup.id)) {
      setSelectedPendingPopup(null);
    }
  }, [pendingOrders, selectedPendingPopup]);

  // Sync lot input string when plannedOrder changes
  useEffect(() => {
    if (plannedOrder) {
      setLotInputStr(plannedOrder.lotSize.toString());
    } else {
      overlayPosRef.current = null;
    }
  }, [plannedOrder]);

  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const sma20SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const sma50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const sma200SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  // Price lines for Active Trade, Pending Orders & Planned Order
  const activeTradeLinesRef = useRef<any[]>([]);
  const pendingOrderLinesRef = useRef<any[]>([]);
  const overlayLinesMapRef = useRef<Map<string, any>>(new Map());
  const plannedEntryLineRef = useRef<any>(null);
  const plannedSlLineRef = useRef<any>(null);
  const plannedTpLineRef = useRef<any>(null);

  // Dragging state tracking ref
  const activeDragTypeRef = useRef<'ENTRY' | 'SL' | 'TP' | null>(null);
  const prevFollowReplayRef = useRef<boolean>(followReplay);
  const mobileRef = useRef(isMobile);
  mobileRef.current = isMobile;

  // Drawing interaction refs
  const drawingDraftRef = useRef<OverlayDrawingItem | null>(null);
  const measureBoxRef = useRef<OverlayDrawingItem | null>(null);
  const draftOriginPxRef = useRef<{ x: number; y: number } | null>(null);
  const activeDrawingDragRef = useRef<{
    drawingId: string;
    handleType: DrawingHandleType;
    initialDrawing: OverlayDrawingItem;
    startTimeMs: number;
    startPrice: number;
  } | null>(null);
  const activeTradeDragRef = useRef<{
    trade: ActiveTradeMarker;
    lineType: 'SL' | 'TP';
    startX: number;
    startY: number;
    previewPrice: number;
    hasDragged: boolean;
  } | null>(null);
  const clickedOrderCandidateRef = useRef<{
    kind: 'ACTIVE' | 'PENDING';
    trade?: ActiveTradeMarker;
    pending?: PendingOrderRecord;
    startX: number;
    startY: number;
  } | null>(null);
  const emptyTapStartRef = useRef<{ x: number; y: number } | null>(null);
  const activePointersRef = useRef<Set<number>>(new Set());
  const isChartLockedRef = useRef<boolean>(false);
  const suppressNextEndEventRef = useRef<boolean>(false);

  // Refs to prevent stale closures inside chart mount subscriptions
  const appModeRef = useRef<AppMode>(appMode);
  appModeRef.current = appMode;
  const followReplayRef = useRef<boolean>(followReplay);
  followReplayRef.current = followReplay;
  const candlesRef = useRef<ChartCandle[]>(candles);
  candlesRef.current = candles;
  const symbolRef = useRef<string>(symbol);
  symbolRef.current = symbol;
  const timeframeRef = useRef<ChartTimeframe>(timeframe);
  timeframeRef.current = timeframe;
  const activeToolRef = useRef<string>(activeTool);
  activeToolRef.current = activeTool;
  const drawingsRef = useRef<DrawingItem[]>(drawings);
  drawingsRef.current = drawings;
  const selectedDrawingIdRef = useRef<string | null | undefined>(selectedDrawingId);
  selectedDrawingIdRef.current = selectedDrawingId;
  const lockRRRef = useRef<boolean>(lockRR);
  lockRRRef.current = lockRR;
  const activeTradeRef = useRef<ActiveTradeMarker | null | undefined>(activeTrade);
  activeTradeRef.current = activeTrade;
  const activeTradesRef = useRef<ActiveTradeMarker[] | undefined>(activeTrades);
  activeTradesRef.current = activeTrades;
  const pendingOrdersRef = useRef<PendingOrderRecord[]>(pendingOrders);
  pendingOrdersRef.current = pendingOrders;
  const polaNVisualRef = useRef<PolaNVisualData | null | undefined>(polaNVisual);
  polaNVisualRef.current = polaNVisual;
  const onToolChangeRef = useRef(onToolChange);
  onToolChangeRef.current = onToolChange;
  const onDrawingsChangeRef = useRef(onDrawingsChange);
  onDrawingsChangeRef.current = onDrawingsChange;
  const onSelectDrawingRef = useRef(onSelectDrawing);
  onSelectDrawingRef.current = onSelectDrawing;
  const onReplaySelectionClickRef = useRef(onReplaySelectionClick);
  onReplaySelectionClickRef.current = onReplaySelectionClick;
  const onSelectionTimeChangeRef = useRef(onSelectionTimeChange);
  onSelectionTimeChangeRef.current = onSelectionTimeChange;
  const onModifyActiveTradeRef = useRef(onModifyActiveTrade);
  onModifyActiveTradeRef.current = onModifyActiveTrade;
  const onLoadOlderCandlesRef = useRef(onLoadOlderCandles);
  onLoadOlderCandlesRef.current = onLoadOlderCandles;
  const onLoadNewerCandlesRef = useRef(onLoadNewerCandles);
  onLoadNewerCandlesRef.current = onLoadNewerCandles;
  const indicatorsRef = useRef<ChartIndicators>(indicators);
  indicatorsRef.current = indicators;
  const rafRedrawRef = useRef<number | null>(null);
  const lastEdgeFetchRef = useRef<number>(0);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastDblTriggerRef = useRef<number>(0);
  const prevSeriesMetaRef = useRef<{
    symbol: string;
    timeframe: string;
    firstTs: number;
    lastTs: number;
    count: number;
    indSig?: string;
    sortedTimes: number[];
  } | null>(null);
  const sortedCandlesRef = useRef<OverlayCandlePoint[]>([]);
  const hoveredDrawingRef = useRef<HoveredDrawingState | null>(null);
  const hoveredOrderLineRef = useRef<{ price: number; color: string } | null>(null);

  const plannedOrderRef = useRef<PlannedOrderPreview | null | undefined>(plannedOrder);
  useEffect(() => {
    plannedOrderRef.current = plannedOrder;
  }, [plannedOrder]);

  const buildCoordMapper = useCallback(() => {
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const canvas = dragCanvasRef.current;
    if (!chart || !series || !canvas) return null;
    const sortedTimes = prevSeriesMetaRef.current?.sortedTimes ?? [];
    return createChartCoordMapper(
      chart,
      series,
      sortedTimes,
      timeframeRef.current,
      canvas.width,
      canvas.height
    );
  }, []);

  // ─── Canvas Redraw ────────────────────────────────────────────────────────
  const redrawDragCanvas = useCallback(() => {
    const canvas = dragCanvasRef.current;
    const series = candleSeriesRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!series) return;

    const plotW = chartRef.current
      ? Math.max(40, w - chartRef.current.priceScale('right').width())
      : w;

    // 0. Subtle vertical dashed guide line when hovering or selecting an Economic News pin
    const guideX = hoveredNewsXRef.current ?? selectedNewsXRef.current;
    if (guideX !== null && guideX >= 0 && guideX <= plotW) {
      const col = selectedNewsImpactRef.current ? impactColor(selectedNewsImpactRef.current).border : '#DC2626';
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(Math.round(guideX) + 0.5, 0);
      ctx.lineTo(Math.round(guideX) + 0.5, Math.max(0, h - 26));
      ctx.stroke();
      ctx.restore();
    }

    // Keep Candle Close Countdown & Bottom News Pins pixel-synced with zero extra React re-renders
    updateCandleCountdownDom();
    syncVisibleNewsPins();

    // 1. Subtle SL/TP zone shading + drag preview for Active Trades (lines & right labels owned solely by Lightweight Charts — zero duplicate lines or sliced text!)
    const tradesList = activeTradesRef.current && activeTradesRef.current.length > 0
      ? activeTradesRef.current
      : activeTradeRef.current
        ? [activeTradeRef.current]
        : [];

    for (const tr of tradesList) {
      const dragPreview =
        activeTradeDragRef.current &&
        activeTradeDragRef.current.trade.entryPrice === tr.entryPrice &&
        (!activeTradeDragRef.current.trade.id || activeTradeDragRef.current.trade.id === tr.id)
          ? activeTradeDragRef.current
          : null;
      const effSl = dragPreview?.lineType === 'SL' ? dragPreview.previewPrice : tr.slPrice;
      const effTp = dragPreview?.lineType === 'TP' ? dragPreview.previewPrice : tr.tpPrice;

      const eY = series.priceToCoordinate(tr.entryPrice);
      const slY = effSl > 0 ? series.priceToCoordinate(effSl) : null;
      const tpY = effTp > 0 ? series.priceToCoordinate(effTp) : null;
      if (eY !== null && slY !== null) {
        ctx.save();
        ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
        ctx.fillRect(0, Math.min(eY, slY), plotW, Math.abs(eY - slY));
        ctx.restore();
      }
      if (eY !== null && tpY !== null) {
        ctx.save();
        ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
        ctx.fillRect(0, Math.min(eY, tpY), plotW, Math.abs(eY - tpY));
        ctx.restore();
      }
      if (dragPreview?.lineType === 'SL' && slY !== null) {
        drawHandle(
          ctx,
          slY,
          'SL',
          formatPriceDisplay(effSl, symbol),
          '#DC2626',
          '#991B1B',
          '#991B1B',
          true,
          10,
          plotW,
          isMobile,
        );
      }
      if (dragPreview?.lineType === 'TP' && tpY !== null) {
        drawHandle(
          ctx,
          tpY,
          'TP',
          formatPriceDisplay(effTp, symbol),
          '#059669',
          '#065F46',
          '#065F46',
          true,
          10,
          plotW,
          isMobile,
        );
      }
    }

    // 2. Subtle shaded zones for Pending Orders (clipped to plot area)
    for (const poOrd of pendingOrdersRef.current) {
      const eY = series.priceToCoordinate(poOrd.entryPrice);
      const slY = poOrd.slPrice > 0 ? series.priceToCoordinate(poOrd.slPrice) : null;
      const tpY = poOrd.tpPrice > 0 ? series.priceToCoordinate(poOrd.tpPrice) : null;
      if (eY !== null && slY !== null) {
        ctx.save();
        ctx.fillStyle = 'rgba(239, 68, 68, 0.06)';
        ctx.fillRect(0, Math.min(eY, slY), plotW, Math.abs(eY - slY));
        ctx.restore();
      }
      if (eY !== null && tpY !== null) {
        ctx.save();
        ctx.fillStyle = 'rgba(16, 185, 129, 0.06)';
        ctx.fillRect(0, Math.min(eY, tpY), plotW, Math.abs(eY - tpY));
        ctx.restore();
      }
    }

    // 2b. Subtle hover glow highlight on hovered active/pending order line (clipped to plotW)
    if (hoveredOrderLineRef.current) {
      const hy = series.priceToCoordinate(hoveredOrderLineRef.current.price);
      if (hy !== null) {
        ctx.save();
        ctx.strokeStyle = hoveredOrderLineRef.current.color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.32;
        ctx.beginPath();
        ctx.moveTo(0, hy);
        ctx.lineTo(plotW, hy);
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.moveTo(0, hy);
        ctx.lineTo(plotW, hy);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3. Render native live Pola N Baku indicator + user drawings, active draft, and measure overlay
    const mapper = buildCoordMapper();
    if (mapper) {
      if (polaNVisualRef.current?.visible) {
        renderPolaNIndicatorOnCanvas(ctx, mapper, polaNVisualRef.current, sortedCandlesRef.current);
      }
      renderDrawingsOnCanvas(
        ctx,
        mapper,
        drawingsRef.current,
        drawingDraftRef.current,
        measureBoxRef.current,
        selectedDrawingIdRef.current,
        (p) => formatPriceDisplay(p, symbolRef.current),
        sortedCandlesRef.current,
        hoveredDrawingRef.current
      );
    }

    // 4. Planned Order Handles (Entry / SL / TP before execution)
    const po = plannedOrderRef.current;
    if (!po || !(po.entryPrice > 0)) return;

    const entryY = series.priceToCoordinate(po.entryPrice);
    const slY = po.slPrice && po.slPrice > 0 ? series.priceToCoordinate(po.slPrice) : null;
    const tpY = po.tpPrice && po.tpPrice > 0 ? series.priceToCoordinate(po.tpPrice) : null;

    if (entryY !== null && slY !== null) {
      const zoneTop = Math.min(entryY, slY);
      const zoneH = Math.abs(entryY - slY);
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.11)';
      ctx.fillRect(0, zoneTop, plotW, zoneH);
      ctx.restore();
    }

    if (entryY !== null && tpY !== null) {
      const zoneTop = Math.min(entryY, tpY);
      const zoneH = Math.abs(entryY - tpY);
      ctx.save();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.11)';
      ctx.fillRect(0, zoneTop, plotW, zoneH);
      ctx.restore();
    }

    if (slY !== null) {
      drawHandle(
        ctx, slY,
        'SL', formatPriceDisplay(po.slPrice ?? 0, symbol),
        '#DC2626', '#991B1B', '#991B1B',
        true, 10, plotW, isMobile,
      );
    }

    if (tpY !== null) {
      drawHandle(
        ctx, tpY,
        'TP', formatPriceDisplay(po.tpPrice ?? 0, symbol),
        '#059669', '#065F46', '#065F46',
        true, 10, plotW, isMobile,
      );
    }

    if (entryY !== null) {
      drawHandle(
        ctx, entryY,
        'ENTRY', formatPriceDisplay(po.entryPrice, symbol),
        '#0284C7', '#0369A1', '#0369A1',
        false, 10, plotW, isMobile,
      );
    }
  }, [symbol, buildCoordMapper, updateCandleCountdownDom, syncVisibleNewsPins]);

  // ─── Initialize Lightweight Chart Engine (v5.2) ───────────────────────────
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height: chartContainerRef.current.clientHeight || 450,
      layout: {
        background: { type: ColorType.Solid, color: '#FAF7EE' },
        textColor: '#1E293B',
        fontSize: mobileRef.current ? 10 : 11,
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
      },
      grid: {
        vertLines: { color: mobileRef.current ? 'rgba(0,0,0,0.08)' : 'rgba(0,0,0,0.05)', style: LineStyle.Solid },
        horzLines: { color: mobileRef.current ? 'rgba(0,0,0,0.08)' : 'rgba(0,0,0,0.05)', style: LineStyle.Solid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#94A3B8',
          width: mobileRef.current ? 1 : 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1E293B',
        },
        horzLine: {
          color: '#94A3B8',
          width: mobileRef.current ? 1 : 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1E293B',
        },
      },
      rightPriceScale: {
        visible: true,
        borderColor: '#CBD5E1',
        minimumWidth: mobileRef.current ? 56 : 64,
        scaleMargins: {
          top: mobileRef.current ? 0.08 : 0.12,
          bottom: mobileRef.current ? 0.18 : 0.15,
        },
        autoScale: true,
      },
      timeScale: {
        borderColor: '#CBD5E1',
        timeVisible: true,
        secondsVisible: timeframe === 'M1',
        barSpacing: mobileRef.current ? 8 : 10,
        minBarSpacing: mobileRef.current ? 2 : 1.5,
        rightOffset: mobileRef.current ? 12 : 18,
        fixLeftEdge: false,
        fixRightEdge: false,
        shiftVisibleRangeOnNewBar: followReplay,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    // Add Candlestick Series
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#089981',
      downColor: '#F23645',
      borderVisible: false,
      wickUpColor: '#089981',
      wickDownColor: '#F23645',
      priceFormat: {
        type: 'price',
        precision: 2,
        minMove: 0.01,
      },
    });

    // Add Volume Histogram Series
    const volumeSeries = chart.addSeries(HistogramSeries, {
      color: 'rgba(8, 153, 129, 0.35)',
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume_scale',
    });

    chart.priceScale('volume_scale').applyOptions({
      scaleMargins: {
        top: mobileRef.current ? 0.80 : 0.82,
        bottom: 0.0,
      },
    });

    // Keep right price scale visible on mobile too (compact 56px / 10px font)
    // so prices, ASK/BID numeric tags, and the candle close countdown badge stay legible & aligned.

    // Add SMA Series
    const sma20 = chart.addSeries(LineSeries, {
      color: '#3B82F6',
      lineWidth: 2,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });
    const sma50 = chart.addSeries(LineSeries, {
      color: '#F97316',
      lineWidth: 2,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });
    const sma200 = chart.addSeries(LineSeries, {
      color: '#8B5CF6',
      lineWidth: 2,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    sma20SeriesRef.current = sma20;
    sma50SeriesRef.current = sma50;
    sma200SeriesRef.current = sma200;

    const resolveChartTarget = (rawTime: unknown, point?: { x: number; y: number } | null): { time: Date; price: number } | null => {
      const list = candlesRef.current;
      let timeSec: number | null = typeof rawTime === 'number' ? rawTime : null;

      if (timeSec === null && point) {
        const coordTime = chart.timeScale().coordinateToTime(point.x);
        if (typeof coordTime === 'number') {
          timeSec = coordTime;
        } else if (list.length > 0) {
          const logical = chart.timeScale().coordinateToLogical(point.x);
          if (logical !== null && !isNaN(logical)) {
            const idx = Math.max(0, Math.min(list.length - 1, Math.round(logical)));
            timeSec = toUtcTimestamp(list[idx].time);
          }
        }
      }

      if (timeSec === null) return null;

      let price = list.length > 0 ? list[list.length - 1].close : 0;
      if (point) {
        const p = candleSeries.coordinateToPrice(point.y);
        if (p !== null && !isNaN(p) && p > 0) {
          price = p;
        }
      }

      return { time: new Date(timeSec * 1000), price };
    };

    // Click handler strictly for Replay 'selecting' mode
    const handleChartClick = (param: any) => {
      if (appModeRef.current !== 'selecting') return;
      const target = resolveChartTarget(param?.time, param?.point);
      if (target) {
        onReplaySelectionClickRef.current?.(target.time);
      }
    };
    chart.subscribeClick(handleChartClick);

    // Double-click handler to open Replay Start confirmation (or start immediately in selecting/Shift+Click)
    const handleChartDblClick = (param: any) => {
      if (activeToolRef.current !== 'cursor' && activeToolRef.current !== 'crosshair') return;
      if (activeDrawingDragRef.current || drawingDraftRef.current) return;
      const nowMs = Date.now();
      if (nowMs - lastDblTriggerRef.current < 250) return;
      lastDblTriggerRef.current = nowMs;

      const target = resolveChartTarget(param?.time, param?.point);
      if (!target) return;

      if (appModeRef.current === 'selecting' || param?.sourceEvent?.shiftKey) {
        if (!onReplaySelectionClickRef.current) return;
        onReplaySelectionClickRef.current(target.time);
      } else {
        if (!onReplaySelectionClickRef.current) return;
        setDblConfirm(target);
      }
    };
    chart.subscribeDblClick(handleChartDblClick);

    // Coalesce crosshair & visible-range overlay redraws to at most 1 per animation frame
    // (prevents 16 synchronous canvas redraws inside a single updateTailCandles tick burst!)
    const queueCoalescedRedraw = () => {
      if (rafRedrawRef.current !== null) return;
      rafRedrawRef.current = requestAnimationFrame(() => {
        rafRedrawRef.current = null;
        redrawDragCanvas();
      });
    };

    // Redraw overlay canvas on crosshair move
    const handleCrosshairMove = (param: any) => {
      queueCoalescedRedraw();

      if (appModeRef.current === 'selecting' && param?.time) {
        onSelectionTimeChangeRef.current?.(new Date((param.time as number) * 1000));
      }
    };
    chart.subscribeCrosshairMove(handleCrosshairMove);

    const handleVisibleRangeChange = () => {
      queueCoalescedRedraw();
      const range = chart.timeScale().getVisibleLogicalRange();
      const totalBars = candlesRef.current.length;
      if (!range || totalBars === 0) return;

      const nowMs = Date.now();
      if (nowMs - lastEdgeFetchRef.current < 350) return;

      if (range.from < 25) {
        lastEdgeFetchRef.current = nowMs;
        onLoadOlderCandlesRef.current?.();
      } else if (appModeRef.current === 'analysis' && range.to > totalBars - 10) {
        lastEdgeFetchRef.current = nowMs;
        onLoadNewerCandlesRef.current?.();
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleVisibleRangeChange);

    // Catch price-axis vertical scale drag and touch double-tap for mobile replay selection
    let priceAxisDragging = false;
    let touchDownInfo: { x: number; y: number } | null = null;
    const onChartPointerDown = (e: PointerEvent) => {
      priceAxisDragging = true;
      if (e.pointerType === 'touch') {
        touchDownInfo = { x: e.clientX, y: e.clientY };
      }
    };
    const onChartPointerMove = () => { if (priceAxisDragging) redrawDragCanvas(); };
    const onChartPointerUp = (e: PointerEvent) => {
      priceAxisDragging = false;
      if (e.pointerType !== 'touch' || !touchDownInfo || !chartContainerRef.current) return;
      const moved = Math.hypot(e.clientX - touchDownInfo.x, e.clientY - touchDownInfo.y);
      touchDownInfo = null;
      if (moved > 14 || activeDragTypeRef.current || activeDrawingDragRef.current || drawingDraftRef.current) return;
      if (activeToolRef.current !== 'cursor' && activeToolRef.current !== 'crosshair') return;

      const rect = chartContainerRef.current.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      if (relX > rect.width - 60 || relY > rect.height - 28) return;

      const nowMs = Date.now();
      if (
        lastTapRef.current &&
        nowMs - lastTapRef.current.time < 340 &&
        Math.hypot(relX - lastTapRef.current.x, relY - lastTapRef.current.y) < 28
      ) {
        lastTapRef.current = null;
        if (nowMs - lastDblTriggerRef.current < 250) return;
        lastDblTriggerRef.current = nowMs;
        const target = resolveChartTarget(null, { x: relX, y: relY });
        if (target) {
          if (!onReplaySelectionClickRef.current) return;
          if (appModeRef.current === 'selecting') {
            onReplaySelectionClickRef.current?.(target.time);
          } else {
            setDblConfirm(target);
          }
        }
      } else {
        lastTapRef.current = { time: nowMs, x: relX, y: relY };
      }
    };
    const chartEl = chartContainerRef.current;
    chartEl?.addEventListener('pointerdown', onChartPointerDown);
    chartEl?.addEventListener('pointermove', onChartPointerMove, { passive: true });
    chartEl?.addEventListener('pointerup', onChartPointerUp);
    chartEl?.addEventListener('pointercancel', onChartPointerUp);

    // Responsive Auto-Resize — sync both chart and drag canvas
    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0 || !chartRef.current) return;
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) {
        chartRef.current.applyOptions({ width, height });
        const canvas = dragCanvasRef.current;
        if (canvas) {
          canvas.width = width;
          canvas.height = height;
        }
        redrawDragCanvas();
        updateCandleCountdownDom();
      }
    });
    resizeObserver.observe(chartContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      chartEl?.removeEventListener('pointerdown', onChartPointerDown);
      chartEl?.removeEventListener('pointermove', onChartPointerMove);
      chartEl?.removeEventListener('pointerup', onChartPointerUp);
      chartEl?.removeEventListener('pointercancel', onChartPointerUp);
      try {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleVisibleRangeChange);
        chart.unsubscribeCrosshairMove(handleCrosshairMove);
        chart.unsubscribeClick(handleChartClick);
        chart.unsubscribeDblClick(handleChartDblClick);
      } catch (_) {}
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  // Update timeScale options dynamically when followReplay or timeframe changes
  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.applyOptions({
      timeScale: {
        shiftVisibleRangeOnNewBar: followReplay,
        secondsVisible: timeframe === 'M1',
      },
    });

    // Only scroll back to latest candle when followReplay is explicitly toggled ON by user
    if (followReplay && !prevFollowReplayRef.current) {
      chartRef.current.timeScale().scrollToRealTime();
    }
    prevFollowReplayRef.current = followReplay;
  }, [followReplay, timeframe]);

  // Unified chart interaction lock — freezes lightweight-charts pan/zoom/scale while ANY drawing, handle, or order drag is active
  const isOverlayInteractionActive = useCallback(
    () =>
      Boolean(
        activeDragTypeRef.current ||
          activeTradeDragRef.current ||
          activeDrawingDragRef.current ||
          drawingDraftRef.current ||
          clickedOrderCandidateRef.current
      ),
    []
  );

  const syncChartInteractionLock = useCallback((forceLock?: boolean) => {
    const chart = chartRef.current;
    if (!chart) return;
    const isDrawingArmed = activeToolRef.current !== 'cursor' && activeToolRef.current !== 'crosshair';
    const shouldLock = Boolean(forceLock ?? isOverlayInteractionActive()) || isDrawingArmed;
    if (isChartLockedRef.current === shouldLock) return;
    isChartLockedRef.current = shouldLock;
    chart.applyOptions({
      handleScroll: shouldLock
        ? false
        : {
            mouseWheel: true,
            pressedMouseMove: true,
            horzTouchDrag: true,
            vertTouchDrag: true,
          },
      handleScale: shouldLock
        ? false
        : {
            axisPressedMouseMove: true,
            mouseWheel: true,
            pinch: true,
          },
    });
  }, [isOverlayInteractionActive]);

  const abortOverlayInteractions = useCallback((revertDrawing: boolean) => {
    if (activeDrawingDragRef.current) {
      if (revertDrawing) {
        const drag = activeDrawingDragRef.current;
        const reverted = drawingsRef.current.map((d) =>
          d.id === drag.drawingId ? (drag.initialDrawing as DrawingItem) : d
        );
        drawingsRef.current = reverted;
        onDrawingsChangeRef.current?.(reverted);
      }
      activeDrawingDragRef.current = null;
    }
    activeDragTypeRef.current = null;
    activeTradeDragRef.current = null;
    clickedOrderCandidateRef.current = null;
    emptyTapStartRef.current = null;
    drawingDraftRef.current = null;
    draftOriginPxRef.current = null;
    syncChartInteractionLock(false);
  }, [syncChartInteractionLock]);

  // Freeze chart pan/pinch while an active drawing tool is armed so touch dragging draws cleanly
  useEffect(() => {
    syncChartInteractionLock();
  }, [activeTool, syncChartInteractionLock]);

  // Capture-phase interceptor for legacy mouse/touch events used internally by lightweight-charts v5.
  // Stopping pointerdown alone does NOT block lightweight-charts' mousedown/mousemove/touchstart/touchmove listeners!
  useEffect(() => {
    const outer = containerRef.current;
    if (!outer) return;

    const isInsideCanvas = (target: EventTarget | null) =>
      Boolean(chartContainerRef.current && target instanceof Node && chartContainerRef.current.contains(target));

    const onStartCapture = (e: Event) => {
      if (!isInsideCanvas(e.target)) return;
      // 2+ finger touch pinch: always abort single-finger overlay drag & pass through to lightweight-charts zoom
      if (typeof TouchEvent !== 'undefined' && e instanceof TouchEvent && e.touches.length >= 2) {
        suppressNextEndEventRef.current = false;
        abortOverlayInteractions(true);
        requestAnimationFrame(() => redrawDragCanvas());
        return;
      }
      const isDrawingArmed = activeToolRef.current !== 'cursor' && activeToolRef.current !== 'crosshair';
      if (isOverlayInteractionActive() || isDrawingArmed) {
        suppressNextEndEventRef.current = true;
        e.stopPropagation();
        if (e.cancelable) e.preventDefault();
      }
    };

    const onMoveCapture = (e: Event) => {
      if (typeof TouchEvent !== 'undefined' && e instanceof TouchEvent && e.touches.length >= 2) {
        suppressNextEndEventRef.current = false;
        abortOverlayInteractions(true);
        return;
      }
      if (isOverlayInteractionActive()) {
        e.stopPropagation();
        if (e.cancelable) e.preventDefault();
      }
    };

    const onEndCapture = (e: Event) => {
      if (!suppressNextEndEventRef.current) return;
      const remainingTouches =
        typeof TouchEvent !== 'undefined' && e instanceof TouchEvent ? e.touches.length : 0;
      if (remainingTouches === 0) {
        suppressNextEndEventRef.current = false;
      }
      if (isInsideCanvas(e.target)) {
        e.stopPropagation();
        if (e.cancelable) e.preventDefault();
      }
    };

    const onWindowReset = () => {
      activePointersRef.current.clear();
      suppressNextEndEventRef.current = false;
      abortOverlayInteractions(true);
      requestAnimationFrame(() => redrawDragCanvas());
    };

    outer.addEventListener('touchstart', onStartCapture, { capture: true, passive: false });
    outer.addEventListener('touchmove', onMoveCapture, { capture: true, passive: false });
    outer.addEventListener('touchend', onEndCapture, { capture: true, passive: false });
    outer.addEventListener('touchcancel', onEndCapture, { capture: true, passive: false });
    outer.addEventListener('mousedown', onStartCapture, { capture: true, passive: false });
    outer.addEventListener('mousemove', onMoveCapture, { capture: true, passive: false });
    outer.addEventListener('mouseup', onEndCapture, { capture: true, passive: false });
    window.addEventListener('blur', onWindowReset);
    document.addEventListener('visibilitychange', onWindowReset);

    return () => {
      outer.removeEventListener('touchstart', onStartCapture, true);
      outer.removeEventListener('touchmove', onMoveCapture, true);
      outer.removeEventListener('touchend', onEndCapture, true);
      outer.removeEventListener('touchcancel', onEndCapture, true);
      outer.removeEventListener('mousedown', onStartCapture, true);
      outer.removeEventListener('mousemove', onMoveCapture, true);
      outer.removeEventListener('mouseup', onEndCapture, true);
      window.removeEventListener('blur', onWindowReset);
      document.removeEventListener('visibilitychange', onWindowReset);
    };
  }, [abortOverlayInteractions, isOverlayInteractionActive, redrawDragCanvas]);

  const scheduleOverlayRedraw = useCallback(() => {
    if (rafRedrawRef.current !== null) return;
    rafRedrawRef.current = requestAnimationFrame(() => {
      rafRedrawRef.current = null;
      redrawDragCanvas();
    });
  }, [redrawDragCanvas]);

  useEffect(() => {
    return () => {
      if (rafRedrawRef.current !== null) {
        cancelAnimationFrame(rafRedrawRef.current);
        rafRedrawRef.current = null;
      }
    };
  }, []);

  const applyTailCandleImperative = useCallback((lc: ChartCandle, skipRedraw = false) => {
    const cSeries = candleSeriesRef.current;
    const vSeries = volumeSeriesRef.current;
    const prevMeta = prevSeriesMetaRef.current;
    if (!cSeries || !vSeries || !prevMeta) return;
    const ts = toUtcTimestamp(lc.time);
    if (ts < prevMeta.lastTs) return;
    const isRoll = ts > prevMeta.lastTs;
    const isUp = lc.close >= lc.open;
    try {
      cSeries.update({
        time: ts as UTCTimestamp,
        open: lc.open,
        high: lc.high,
        low: lc.low,
        close: lc.close,
      });
      vSeries.update({
        time: ts as UTCTimestamp,
        value: lc.tickVolume || Math.round(Math.abs(lc.close - lc.open) * 100) || 10,
        color: isUp ? 'rgba(8, 153, 129, 0.35)' : 'rgba(242, 54, 69, 0.35)',
      });
      const fastItem: OverlayCandlePoint = { timeMs: ts * 1000, high: lc.high, low: lc.low, close: lc.close };
      if (isRoll) {
        prevMeta.lastTs = ts;
        prevMeta.count += 1;
        prevMeta.sortedTimes.push(ts);
        sortedCandlesRef.current.push(fastItem);
        const MAX_SORTED = 1000000;
        if (sortedCandlesRef.current.length > MAX_SORTED) {
          const trim = sortedCandlesRef.current.length - MAX_SORTED;
          sortedCandlesRef.current = sortedCandlesRef.current.slice(trim);
          prevMeta.sortedTimes = prevMeta.sortedTimes.slice(trim);
        }
      } else if (sortedCandlesRef.current.length > 0 && sortedCandlesRef.current[sortedCandlesRef.current.length - 1].timeMs === ts * 1000) {
        sortedCandlesRef.current[sortedCandlesRef.current.length - 1] = fastItem;
      } else if (sortedCandlesRef.current.length === 0 || sortedCandlesRef.current[sortedCandlesRef.current.length - 1].timeMs < ts * 1000) {
        sortedCandlesRef.current.push(fastItem);
      }
      const ind = indicatorsRef.current;
      const sc = sortedCandlesRef.current;
      const updateTailSma = (series: ISeriesApi<'Line'> | null, enabled: boolean, period: number) => {
        if (!series || !enabled || sc.length < period) return;
        let sum = 0;
        for (let i = sc.length - period; i < sc.length; i++) sum += sc[i].close;
        series.update({ time: ts as UTCTimestamp, value: sum / period });
      };
      updateTailSma(sma20SeriesRef.current, ind.sma20, 20);
      updateTailSma(sma50SeriesRef.current, ind.sma50, 50);
      updateTailSma(sma200SeriesRef.current, ind.sma200, 200);
      // Note: shiftVisibleRangeOnNewBar handles advancing the viewport on new bars natively;
      // manually incrementing logical range here double-shifted (+2 per bar) and pushed all candles off-screen left.
    } catch {
      // ignore out-of-order transient updates
    }
    if (!skipRedraw) scheduleOverlayRedraw();
  }, [scheduleOverlayRedraw]);

  useImperativeHandle(ref, () => ({
    updateTailCandle: (candle: ChartCandle) => {
      applyTailCandleImperative(candle, false);
    },
    updateTailCandles: (items: ChartCandle[]) => {
      if (!items.length) return;
      for (let i = 0; i < items.length; i++) {
        applyTailCandleImperative(items[i], true);
      }
      scheduleOverlayRedraw();
    },
  }), [applyTailCandleImperative, scheduleOverlayRedraw]);

  // Feed Data into Series (Deduplicated, Sorted, O(1) Live-Tick Fast-Path & Scroll-Preserving)
  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current || candles.length === 0) return;

    const prevMeta = prevSeriesMetaRef.current;
    const sameContext = Boolean(prevMeta && prevMeta.symbol === symbol && prevMeta.timeframe === timeframe);
    const indSig = `${indicators.sma20 ? 1 : 0}${indicators.sma50 ? 1 : 0}${indicators.sma200 ? 1 : 0}`;

    // O(1) / O(K) fast-path for live ticks, stale trailing snapshots during playback, and forward multi-bar rolls
    // (avoids rebuilding 20k-250k bar Map/sort/setData arrays on every tick batch!)
    if (sameContext && prevMeta && prevMeta.indSig === indSig && prevMeta.count > 0) {
      const lastIdx = candles.length - 1;
      const fastFirstTs = toUtcTimestamp(candles[0].time);
      const fastLastTs = toUtcTimestamp(candles[lastIdx].time);

      // Ignore stale trailing React snapshots during active replay BEFORE running O(N log N) Map/sort
      if (
        isPlaying &&
        fastFirstTs === prevMeta.firstTs &&
        (fastLastTs < prevMeta.lastTs || (fastLastTs === prevMeta.lastTs && candles.length < prevMeta.count))
      ) {
        return;
      }

      const isIntraTick = candles.length === prevMeta.count && fastFirstTs === prevMeta.firstTs && fastLastTs === prevMeta.lastTs;
      const isSingleRoll = candles.length === prevMeta.count + 1 && fastFirstTs === prevMeta.firstTs && fastLastTs > prevMeta.lastTs;
      const deltaCount = candles.length - prevMeta.count;
      const isSmallMultiRoll =
        deltaCount > 1 &&
        deltaCount <= 64 &&
        fastFirstTs === prevMeta.firstTs &&
        fastLastTs > prevMeta.lastTs &&
        toUtcTimestamp(candles[prevMeta.count - 1].time) === prevMeta.lastTs;

      if (isIntraTick || isSingleRoll || isSmallMultiRoll) {
        const startI = isIntraTick ? lastIdx : prevMeta.count;
        const updateTailSma = (series: ISeriesApi<'Line'> | null, enabled: boolean, period: number, endIdx: number, ts: number) => {
          if (!series || !enabled || endIdx + 1 < period) return;
          let sum = 0;
          for (let j = endIdx + 1 - period; j <= endIdx; j++) sum += candles[j].close;
          series.update({ time: ts as UTCTimestamp, value: sum / period });
        };
        for (let i = startI; i <= lastIdx; i++) {
          const lc = candles[i];
          const ts = i === lastIdx ? fastLastTs : toUtcTimestamp(lc.time);
          if (i > startI && ts <= prevMeta.lastTs) continue;
          const isUp = lc.close >= lc.open;
          candleSeriesRef.current.update({
            time: ts as UTCTimestamp,
            open: lc.open,
            high: lc.high,
            low: lc.low,
            close: lc.close,
          });
          volumeSeriesRef.current.update({
            time: ts as UTCTimestamp,
            value: lc.tickVolume || Math.round(Math.abs(lc.close - lc.open) * 100) || 10,
            color: isUp ? 'rgba(8, 153, 129, 0.35)' : 'rgba(242, 54, 69, 0.35)',
          });
          updateTailSma(sma20SeriesRef.current, indicators.sma20, 20, i, ts);
          updateTailSma(sma50SeriesRef.current, indicators.sma50, 50, i, ts);
          updateTailSma(sma200SeriesRef.current, indicators.sma200, 200, i, ts);
          const fastItem = { timeMs: ts * 1000, high: lc.high, low: lc.low, close: lc.close };
          if (!isIntraTick) {
            prevMeta.lastTs = ts;
            prevMeta.count = i + 1;
            prevMeta.sortedTimes.push(ts);
            sortedCandlesRef.current.push(fastItem);
          } else if (sortedCandlesRef.current.length > 0 && sortedCandlesRef.current[sortedCandlesRef.current.length - 1].timeMs === fastItem.timeMs) {
            sortedCandlesRef.current[sortedCandlesRef.current.length - 1] = fastItem;
          } else if (sortedCandlesRef.current.length === 0 || sortedCandlesRef.current[sortedCandlesRef.current.length - 1].timeMs < fastItem.timeMs) {
            sortedCandlesRef.current.push(fastItem);
          }
        }
        const MAX_SORTED = 1000000;
        if (sortedCandlesRef.current.length > MAX_SORTED) {
          const trim = sortedCandlesRef.current.length - MAX_SORTED;
          sortedCandlesRef.current = sortedCandlesRef.current.slice(trim);
          prevMeta.sortedTimes = prevMeta.sortedTimes.slice(trim);
        }
        scheduleOverlayRedraw();
        return;
      }
    }

    const timeMap = new Map<number, ChartCandle>();
    for (const c of candles) {
      const ts = toUtcTimestamp(c.time);
      timeMap.set(ts, c);
    }
    const sortedTimestamps = Array.from(timeMap.keys()).sort((a, b) => a - b);
    if (sortedTimestamps.length === 0) return;

    const firstTs = sortedTimestamps[0];
    const lastTs = sortedTimestamps[sortedTimestamps.length - 1];

    const buildCandle = (ts: number) => {
      const c = timeMap.get(ts)!;
      return {
        time: ts as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      };
    };

    const buildVolume = (ts: number) => {
      const c = timeMap.get(ts)!;
      const isUp = c.close >= c.open;
      return {
        time: ts as UTCTimestamp,
        value: c.tickVolume || Math.round(Math.abs(c.close - c.open) * 100) || 10,
        color: isUp ? 'rgba(8, 153, 129, 0.35)' : 'rgba(242, 54, 69, 0.35)',
      };
    };

    const formattedCandles = sortedTimestamps.map(buildCandle);

    const updateSmaSeries = () => {
      if (sma20SeriesRef.current) {
        sma20SeriesRef.current.setData(indicators.sma20 ? calculateSMAData(formattedCandles, 20) : []);
      }
      if (sma50SeriesRef.current) {
        sma50SeriesRef.current.setData(indicators.sma50 ? calculateSMAData(formattedCandles, 50) : []);
      }
      if (sma200SeriesRef.current) {
        sma200SeriesRef.current.setData(indicators.sma200 ? calculateSMAData(formattedCandles, 200) : []);
      }
    };

    if (
      sameContext &&
      prevMeta &&
      firstTs === prevMeta.firstTs &&
      lastTs === prevMeta.lastTs &&
      sortedTimestamps.length === prevMeta.count
    ) {
      // Live intra-candle tick update (or indicator toggle): update latest candle in-place, preserve viewport
      candleSeriesRef.current.update(buildCandle(lastTs));
      volumeSeriesRef.current.update(buildVolume(lastTs));
      updateSmaSeries();
    } else if (
      sameContext &&
      prevMeta &&
      firstTs === prevMeta.firstTs &&
      lastTs > prevMeta.lastTs
    ) {
      const appendedTimes = sortedTimestamps.filter((ts) => ts > prevMeta.lastTs);
      if (appendedTimes.length > 0 && appendedTimes.length <= 5) {
        // Incremental append (Next / Play step forward): let lightweight-charts preserve the user's exact rightOffset / empty right space
        for (const ts of appendedTimes) {
          candleSeriesRef.current.update(buildCandle(ts));
          volumeSeriesRef.current.update(buildVolume(ts));
        }
        updateSmaSeries();
      } else {
        const prevLogical = chartRef.current?.timeScale().getVisibleLogicalRange();
        const isScrolledBack = Boolean(prevLogical && prevLogical.to < prevMeta.count - 5);
        const formattedVolume = sortedTimestamps.map(buildVolume);
        candleSeriesRef.current.setData(formattedCandles);
        volumeSeriesRef.current.setData(formattedVolume);
        updateSmaSeries();
        if (isScrolledBack && prevLogical) {
          chartRef.current?.timeScale().setVisibleLogicalRange(prevLogical);
        }
      }
    } else if (
      sameContext &&
      prevMeta &&
      firstTs < prevMeta.firstTs &&
      lastTs >= prevMeta.lastTs
    ) {
      // Older candles prepended on left pan: preserve user's visible logical range
      const prevLogical = chartRef.current?.timeScale().getVisibleLogicalRange();
      const addedBefore = sortedTimestamps.filter((ts) => ts < prevMeta.firstTs).length;
      const formattedVolume = sortedTimestamps.map(buildVolume);
      candleSeriesRef.current.setData(formattedCandles);
      volumeSeriesRef.current.setData(formattedVolume);
      updateSmaSeries();
      if (prevLogical && addedBefore > 0) {
        chartRef.current?.timeScale().setVisibleLogicalRange({
          from: prevLogical.from + addedBefore,
          to: prevLogical.to + addedBefore,
        });
      }
    } else if (
      sameContext &&
      prevMeta &&
      firstTs === prevMeta.firstTs &&
      lastTs < prevMeta.lastTs
    ) {
      // During active replay, React state updates from setCandles can trail behind imperative
      // applyTailCandleImperative() pushes by 1+ bars. Treating that stale snapshot as a step-back
      // triggers setData() + restores prevLogical on a shorter series, increasing rightOffset by +1
      // per bar until all candles drift off the left edge of the chart.
      if (isPlaying) {
        return;
      }
      // Step back in replay: preserve zoom/pan position without drifting rightOffset
      const prevLogical = chartRef.current?.timeScale().getVisibleLogicalRange();
      const removedCount = Math.max(0, prevMeta.count - sortedTimestamps.length);
      const formattedVolume = sortedTimestamps.map(buildVolume);
      candleSeriesRef.current.setData(formattedCandles);
      volumeSeriesRef.current.setData(formattedVolume);
      updateSmaSeries();
      if (prevLogical) {
        const wasNearRight = prevLogical.to >= prevMeta.count - 5;
        chartRef.current?.timeScale().setVisibleLogicalRange(
          wasNearRight && removedCount > 0
            ? { from: prevLogical.from - removedCount, to: prevLogical.to - removedCount }
            : prevLogical
        );
      }
    } else {
      // Initial load, symbol/timeframe switch, or replay jump
      const formattedVolume = sortedTimestamps.map(buildVolume);
      candleSeriesRef.current.setData(formattedCandles);
      volumeSeriesRef.current.setData(formattedVolume);
      updateSmaSeries();
      chartRef.current?.timeScale().scrollToRealTime();
    }

    prevSeriesMetaRef.current = {
      symbol,
      timeframe,
      firstTs,
      lastTs,
      count: sortedTimestamps.length,
      indSig,
      sortedTimes: sortedTimestamps,
    };
    sortedCandlesRef.current = sortedTimestamps.map((ts) => {
      const c = timeMap.get(ts)!;
      return { timeMs: ts * 1000, high: c.high, low: c.low, close: c.close };
    });

    // Redraw drag canvas after candles update (wait for TV to compute layout)
    requestAnimationFrame(() => redrawDragCanvas());
  }, [candles, indicators, symbol, timeframe, isPlaying, redrawDragCanvas]);

  // Redraw overlay canvas when drawings, selection, trades, pendingOrders, plannedOrder, or polaNVisual change
  useEffect(() => {
    requestAnimationFrame(() => redrawDragCanvas());
  }, [plannedOrder, drawings, selectedDrawingId, activeTrade, activeTrades, pendingOrders, polaNVisual, redrawDragCanvas]);

  // Cancel in-progress drawing draft when switching tools or pressing Escape
  useEffect(() => {
    if (activeTool === 'cursor' || activeTool === 'crosshair') {
      if (drawingDraftRef.current) {
        drawingDraftRef.current = null;
        draftOriginPxRef.current = null;
        requestAnimationFrame(() => redrawDragCanvas());
      }
    } else {
      measureBoxRef.current = null;
      requestAnimationFrame(() => redrawDragCanvas());
    }
  }, [activeTool, redrawDragCanvas]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (drawingDraftRef.current || measureBoxRef.current) {
          drawingDraftRef.current = null;
          measureBoxRef.current = null;
          draftOriginPxRef.current = null;
          onToolChangeRef.current?.('cursor');
          requestAnimationFrame(() => redrawDragCanvas());
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [redrawDragCanvas]);

  // Render Active Trade Price Lines (Bold & High-Contrast SL / TP)
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    const s = candleSeriesRef.current;

    for (const line of activeTradeLinesRef.current) {
      try { s.removePriceLine(line); } catch (_) {}
    }
    activeTradeLinesRef.current = [];

    const tradesList = activeTrades && activeTrades.length > 0
      ? activeTrades
      : activeTrade
        ? [activeTrade]
        : [];

    tradesList.forEach((tr, idx) => {
      const isBuy = tr.side === 'LONG';
      const prefix = tradesList.length > 1 ? `#${idx + 1} ` : '';
      const shortSide = tradesList.length > 1 ? (isBuy ? 'B' : 'S') : (isBuy ? 'BUY' : 'SELL');
      activeTradeLinesRef.current.push(
        s.createPriceLine({
          price: tr.entryPrice,
          color: isBuy ? '#1E40AF' : '#9F1239',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${prefix}${shortSide} ${tr.volume}L`,
        })
      );
      if (tr.slPrice > 0) {
        activeTradeLinesRef.current.push(
          s.createPriceLine({
            price: tr.slPrice,
            color: '#DC2626',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `${prefix}SL`,
          })
        );
      }
      if (tr.tpPrice > 0) {
        activeTradeLinesRef.current.push(
          s.createPriceLine({
            price: tr.tpPrice,
            color: '#059669',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `${prefix}TP`,
          })
        );
      }
    });
  }, [activeTrade, activeTrades]);

  // Render Pending Orders Price Lines (Slim Dashed Lines)
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    const s = candleSeriesRef.current;

    for (const line of pendingOrderLinesRef.current) {
      try { s.removePriceLine(line); } catch (_) {}
    }
    pendingOrderLinesRef.current = [];

    for (const poOrd of pendingOrders) {
      const entryColor = poOrd.side === 'LONG' ? '#0284C7' : '#E11D48';
      pendingOrderLinesRef.current.push(
        s.createPriceLine({
          price: poOrd.entryPrice,
          color: entryColor,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${poOrd.orderType.replace('_', ' ')} ${poOrd.volume.toFixed(2)}L`,
        })
      );
      if (poOrd.slPrice > 0) {
        pendingOrderLinesRef.current.push(
          s.createPriceLine({
            price: poOrd.slPrice,
            color: '#DC2626',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: 'SL',
          })
        );
      }
      if (poOrd.tpPrice > 0) {
        pendingOrderLinesRef.current.push(
          s.createPriceLine({
            price: poOrd.tpPrice,
            color: '#059669',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: 'TP',
          })
        );
      }
    }
  }, [pendingOrders]);

  // Render Planned Order Price Lines on Right Price Scale (axis labels)
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    const s = candleSeriesRef.current;

    if (plannedEntryLineRef.current) {
      s.removePriceLine(plannedEntryLineRef.current);
      plannedEntryLineRef.current = null;
    }
    if (plannedSlLineRef.current) {
      s.removePriceLine(plannedSlLineRef.current);
      plannedSlLineRef.current = null;
    }
    if (plannedTpLineRef.current) {
      s.removePriceLine(plannedTpLineRef.current);
      plannedTpLineRef.current = null;
    }

    if (plannedOrder && plannedOrder.entryPrice > 0) {
      plannedEntryLineRef.current = s.createPriceLine({
        price: plannedOrder.entryPrice,
        color: '#0284C7',
        lineWidth: 1,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `PLAN ${plannedOrder.side} ${plannedOrder.lotSize}L`,
      });
      if (plannedOrder.slPrice && plannedOrder.slPrice > 0) {
        plannedSlLineRef.current = s.createPriceLine({
          price: plannedOrder.slPrice,
          color: '#DC2626',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'SL',
        });
      }
      if (plannedOrder.tpPrice && plannedOrder.tpPrice > 0) {
        plannedTpLineRef.current = s.createPriceLine({
          price: plannedOrder.tpPrice,
          color: '#059669',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'TP',
        });
      }
    }
  }, [plannedOrder]);

  // Render custom overlay price lines (e.g. MT5 Bid/Ask & Martingale Grid/BE/TP/SL) reused via keyed Map
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    const s = candleSeriesRef.current;
    const map = overlayLinesMapRef.current;
    const activeKeys = new Set<string>();

    overlayLines.forEach((ol, idx) => {
      if (!Number.isFinite(ol.price) || ol.price <= 0) return;
      const key = ol.id || `ol_${idx}`;
      activeKeys.add(key);
      const style = ol.lineStyle === 'solid'
        ? LineStyle.Solid
        : ol.lineStyle === 'dotted'
          ? LineStyle.Dotted
          : LineStyle.Dashed;
      const opts = {
        price: ol.price,
        color: ol.color,
        lineWidth: ol.lineWidth ?? 1,
        lineStyle: style,
        axisLabelVisible: ol.axisLabelVisible ?? true,
        title: ol.title,
      };
      const existing = map.get(key);
      if (existing) {
        existing.applyOptions(opts);
      } else {
        map.set(key, s.createPriceLine(opts));
      }
    });

    for (const [key, line] of map.entries()) {
      if (!activeKeys.has(key)) {
        try { s.removePriceLine(line); } catch (_) {}
        map.delete(key);
      }
    }
  }, [overlayLines]);

  // Shared hit-test for active trades and pending order lines on the chart canvas
  const hitTestOrderLines = useCallback((relY: number, isTouch = false) => {
    const series = candleSeriesRef.current;
    if (!series) return null;
    const HIT_RADIUS = isTouch ? 20 : 7;

    const tradesList = activeTradesRef.current && activeTradesRef.current.length > 0
      ? activeTradesRef.current
      : activeTradeRef.current
        ? [activeTradeRef.current]
        : [];

    for (const tr of tradesList) {
      const slY = tr.slPrice > 0 ? series.priceToCoordinate(tr.slPrice) : null;
      const tpY = tr.tpPrice > 0 ? series.priceToCoordinate(tr.tpPrice) : null;
      const entryY = series.priceToCoordinate(tr.entryPrice);
      if (slY !== null && Math.abs(relY - slY) <= HIT_RADIUS) {
        return { kind: 'ACTIVE' as const, lineType: 'SL' as const, trade: tr };
      }
      if (tpY !== null && Math.abs(relY - tpY) <= HIT_RADIUS) {
        return { kind: 'ACTIVE' as const, lineType: 'TP' as const, trade: tr };
      }
      if (entryY !== null && Math.abs(relY - entryY) <= HIT_RADIUS) {
        return { kind: 'ACTIVE' as const, lineType: 'ENTRY' as const, trade: tr };
      }
    }

    for (const poOrd of pendingOrdersRef.current) {
      const entryY = series.priceToCoordinate(poOrd.entryPrice);
      const slY = poOrd.slPrice > 0 ? series.priceToCoordinate(poOrd.slPrice) : null;
      const tpY = poOrd.tpPrice > 0 ? series.priceToCoordinate(poOrd.tpPrice) : null;
      if (
        (entryY !== null && Math.abs(relY - entryY) <= HIT_RADIUS) ||
        (slY !== null && Math.abs(relY - slY) <= HIT_RADIUS) ||
        (tpY !== null && Math.abs(relY - tpY) <= HIT_RADIUS)
      ) {
        return { kind: 'PENDING' as const, pending: poOrd };
      }
    }

    return null;
  }, []);

  // ─── Capture Phase: Planned Order Handles + Active/Pending Orders + Drawing Tools ──
  const handleContainerPointerDownCapture = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const series = candleSeriesRef.current;
    const container = chartContainerRef.current;
    if (!container || !series) return;
    if (activePointersRef.current.size >= 2) return;
    if (!container.contains(e.target as Node)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const isTouch = e.pointerType === 'touch';
    if (isTouch) {
      activePointersRef.current.add(e.pointerId);
      // Multi-touch (e.g. 2-finger pinch zoom): abort any single-finger drag/draft so chart zooms cleanly
      if (activePointersRef.current.size >= 2) {
        suppressNextEndEventRef.current = false;
        abortOverlayInteractions(true);
        scheduleOverlayRedraw();
        return;
      }
    }

    const rect = container.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;

    const mapper = buildCoordMapper();
    if (!mapper) return;
    // Keep right price axis and bottom time axis free for scaling even when orders/drawings are near edges
    if (relX < 0 || relX >= mapper.plotWidth || relY < 0 || relY >= mapper.plotHeight) {
      return;
    }

    // 1. Planned Order Handle Drag Priority
    const po = plannedOrderRef.current;
    if (po && po.entryPrice > 0) {
      const HIT_RADIUS = isTouch ? 24 : 16;
      const entryY = series.priceToCoordinate(po.entryPrice);
      const slY = po.slPrice && po.slPrice > 0 ? series.priceToCoordinate(po.slPrice) : null;
      const tpY = po.tpPrice && po.tpPrice > 0 ? series.priceToCoordinate(po.tpPrice) : null;

      let hitType: 'ENTRY' | 'SL' | 'TP' | null = null;
      if (entryY !== null && Math.abs(relY - entryY) <= HIT_RADIUS) hitType = 'ENTRY';
      else if (slY !== null && Math.abs(relY - slY) <= HIT_RADIUS) hitType = 'SL';
      else if (tpY !== null && Math.abs(relY - tpY) <= HIT_RADIUS) hitType = 'TP';

      if (hitType) {
        e.preventDefault();
        e.stopPropagation();
        activeDragTypeRef.current = hitType;
        syncChartInteractionLock(true);
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
        return;
      }
    }

    const tool = activeToolRef.current;

    // 1a. Explicit drawing handles (WIDTH / WIDTH_LEFT / TP / SL / ENTRY / P1 / P2) take priority over active order lines
    if ((tool === 'cursor' || tool === 'crosshair') && appModeRef.current !== 'selecting') {
      const handleHit = hitTestDrawings(relX, relY, mapper, drawingsRef.current, selectedDrawingIdRef.current, { touch: isTouch });
      if (handleHit && handleHit.handleType !== 'MOVE_ALL') {
        e.preventDefault();
        e.stopPropagation();
        measureBoxRef.current = null;
        onSelectDrawingRef.current?.(handleHit.drawing.id);
        const startTimeMs = mapper.xToTimeMs(relX) ?? Date.now();
        const rawP = mapper.yToPrice(relY);
        const startPrice = rawP !== null && !isNaN(rawP) ? rawP : 0;
        activeDrawingDragRef.current = {
          drawingId: handleHit.drawing.id,
          handleType: handleHit.handleType,
          initialDrawing: { ...handleHit.drawing },
          startTimeMs,
          startPrice,
        };
        syncChartInteractionLock(true);
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
        scheduleOverlayRedraw();
        return;
      }
    }

    // 1b. Executed Active Trade & Pending Order Lines (clickable to modify/close, SL/TP draggable)
    if ((tool === 'cursor' || tool === 'crosshair') && appModeRef.current !== 'selecting') {
      const orderHit = hitTestOrderLines(relY, isTouch);
      if (orderHit) {
        e.preventDefault();
        e.stopPropagation();
        if (orderHit.kind === 'ACTIVE') {
          if ((orderHit.lineType === 'SL' || orderHit.lineType === 'TP') && orderHit.trade.id && onModifyActiveTradeRef.current) {
            const initialPrice = orderHit.lineType === 'SL' ? orderHit.trade.slPrice : orderHit.trade.tpPrice;
            activeTradeDragRef.current = {
              trade: orderHit.trade,
              lineType: orderHit.lineType,
              startX: e.clientX,
              startY: e.clientY,
              previewPrice: initialPrice,
              hasDragged: false,
            };
          } else {
            clickedOrderCandidateRef.current = {
              kind: 'ACTIVE',
              trade: orderHit.trade,
              startX: e.clientX,
              startY: e.clientY,
            };
          }
          syncChartInteractionLock(true);
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
          return;
        }
        if (orderHit.kind === 'PENDING') {
          clickedOrderCandidateRef.current = {
            kind: 'PENDING',
            pending: orderHit.pending,
            startX: e.clientX,
            startY: e.clientY,
          };
          syncChartInteractionLock(true);
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
          return;
        }
      }
    }

    // 2. Active Drawing Tool Creation
    if (tool !== 'cursor' && tool !== 'crosshair') {
      e.preventDefault();
      e.stopPropagation();
      measureBoxRef.current = null;

      const timeMs = mapper.xToTimeMs(relX);
      const rawPrice = mapper.yToPrice(relY);
      if (timeMs === null || rawPrice === null || isNaN(rawPrice) || rawPrice <= 0) return;
      const price = formatPriceStep(rawPrice, symbolRef.current);

      if (tool === 'hline') {
        const nd: DrawingItem = { id: `d-${Date.now()}`, type: 'hline', price };
        onDrawingsChangeRef.current?.([...drawingsRef.current, nd]);
        onSelectDrawingRef.current?.(nd.id);
        onToolChangeRef.current?.('cursor');
        scheduleOverlayRedraw();
        return;
      }

      if (tool === 'vline') {
        const nd: DrawingItem = { id: `d-${Date.now()}`, type: 'vline', time: timeMs };
        onDrawingsChangeRef.current?.([...drawingsRef.current, nd]);
        onSelectDrawingRef.current?.(nd.id);
        onToolChangeRef.current?.('cursor');
        scheduleOverlayRedraw();
        return;
      }

      if (tool === 'text') {
        const nd: DrawingItem = {
          id: `d-${Date.now()}`,
          type: 'text',
          time: timeMs,
          startTime: timeMs,
          price,
          startPrice: price,
          text: 'Catatan',
          color: '#121212',
          fontSize: 12,
          showBackground: true,
        };
        onDrawingsChangeRef.current?.([...drawingsRef.current, nd]);
        onSelectDrawingRef.current?.(nd.id);
        setEditingTextId(nd.id);
        setEditingFibId(null);
        onToolChangeRef.current?.('cursor');
        scheduleOverlayRedraw();
        return;
      }

      if (tool === 'long_position' || tool === 'short_position') {
        const isLong = tool === 'long_position';
        const dist = calculateAdaptiveSlDistance(candlesRef.current, price, symbolRef.current);
        const slPrice = formatPriceStep(isLong ? Math.max(0.01, price - dist) : price + dist, symbolRef.current);
        const tpPrice = formatPriceStep(isLong ? price + dist * 2 : Math.max(0.01, price - dist * 2), symbolRef.current);
        const endTime = timeMs + getTimeframeSeconds(timeframeRef.current) * 1000 * 18;
        const nd: DrawingItem = {
          id: `d-${Date.now()}`,
          type: tool,
          startTime: timeMs,
          endTime,
          startPrice: price,
          slPrice,
          tpPrice,
          lockRR: lockRRRef.current,
        };
        onDrawingsChangeRef.current?.([...drawingsRef.current, nd]);
        onSelectDrawingRef.current?.(nd.id);
        onToolChangeRef.current?.('cursor');
        scheduleOverlayRedraw();
        return;
      }

      // Multi-point tools: trendline, rect, fibonacci, measure
      if (!drawingDraftRef.current) {
        const fibTpl = tool === 'fibonacci' ? loadSavedFibTemplate() : null;
        drawingDraftRef.current = {
          id: `d-${Date.now()}`,
          type: tool,
          startTime: timeMs,
          startPrice: price,
          endTime: timeMs,
          endPrice: price,
          ...(fibTpl
            ? {
                fibLevels: fibTpl.fibLevels.map((l) => ({ ...l })),
                showPrice: fibTpl.showPrice,
                showFibBg: fibTpl.showFibBg,
              }
            : {}),
        };
        draftOriginPxRef.current = { x: relX, y: relY };
        syncChartInteractionLock(true);
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
        requestAnimationFrame(() => redrawDragCanvas());
      } else {
        const completed: OverlayDrawingItem = {
          ...drawingDraftRef.current,
          endTime: timeMs,
          endPrice: price,
        };
        drawingDraftRef.current = null;
        draftOriginPxRef.current = null;
        if (completed.type === 'measure') {
          measureBoxRef.current = completed;
        } else {
          onDrawingsChangeRef.current?.([...drawingsRef.current, completed as DrawingItem]);
          onSelectDrawingRef.current?.(completed.id);
        }
        onToolChangeRef.current?.('cursor');
        requestAnimationFrame(() => redrawDragCanvas());
      }
      return;
    }

    // 3. Cursor / Crosshair Mode: Check existing drawing hit for selection / drag
    if (appModeRef.current !== 'selecting') {
      const hit = hitTestDrawings(relX, relY, mapper, drawingsRef.current, selectedDrawingIdRef.current, { touch: isTouch });
      if (hit) {
        e.preventDefault();
        e.stopPropagation();
        measureBoxRef.current = null;
        onSelectDrawingRef.current?.(hit.drawing.id);
        const startTimeMs = mapper.xToTimeMs(relX) ?? Date.now();
        const rawP = mapper.yToPrice(relY);
        const startPrice = rawP !== null && !isNaN(rawP) ? rawP : 0;
        activeDrawingDragRef.current = {
          drawingId: hit.drawing.id,
          handleType: hit.handleType,
          initialDrawing: { ...hit.drawing },
          startTimeMs,
          startPrice,
        };
        syncChartInteractionLock(true);
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
        scheduleOverlayRedraw();
        return;
      }
      emptyTapStartRef.current = { x: e.clientX, y: e.clientY };
    }
  }, [abortOverlayInteractions, buildCoordMapper, hitTestOrderLines, redrawDragCanvas, syncChartInteractionLock]);

  const handleContainerPointerMoveCapture = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const series = candleSeriesRef.current;
    const container = chartContainerRef.current;
    if (!container || !series) return;
    if (activePointersRef.current.size >= 2) return;
    // Recover automatically if a mouse button was released outside the browser viewport
    if (e.pointerType === 'mouse' && e.buttons === 0 && isOverlayInteractionActive()) {
      abortOverlayInteractions(false);
    }

    const rect = container.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;

    // 1. Active Planned Order Handle Drag
    const po = plannedOrderRef.current;
    if (activeDragTypeRef.current && po) {
      e.preventDefault();
      e.stopPropagation();

      const rawPrice = series.coordinateToPrice(relY);
      if (rawPrice === null || isNaN(rawPrice) || rawPrice <= 0) return;

      const newPrice = formatPriceStep(rawPrice, symbolRef.current);
      const type = activeDragTypeRef.current;

      let newEntry = po.entryPrice;
      let newSl = po.slPrice || 0;
      let newTp = po.tpPrice || 0;

      if (type === 'ENTRY') newEntry = newPrice;
      else if (type === 'SL') newSl = newPrice;
      else if (type === 'TP') newTp = newPrice;

      onPlannedOrderChange?.({
        entryPrice: newEntry,
        slPrice: newSl,
        tpPrice: newTp,
      });

      requestAnimationFrame(() => redrawDragCanvas());
      return;
    }

    // 1b. Active Trade SL/TP Drag Preview
    if (activeTradeDragRef.current) {
      e.preventDefault();
      e.stopPropagation();
      const drag = activeTradeDragRef.current;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 5) {
        drag.hasDragged = true;
      }
      if (drag.hasDragged) {
        const rawPrice = series.coordinateToPrice(relY);
        if (rawPrice !== null && !isNaN(rawPrice) && rawPrice > 0) {
          drag.previewPrice = formatPriceStep(rawPrice, symbolRef.current);
          requestAnimationFrame(() => redrawDragCanvas());
        }
      }
      return;
    }

    // 2. Active Drawing Draft Preview
    if (drawingDraftRef.current) {
      e.preventDefault();
      e.stopPropagation();
      const mapper = buildCoordMapper();
      if (mapper) {
        const timeMs = mapper.xToTimeMs(relX);
        const rawPrice = mapper.yToPrice(relY);
        if (timeMs !== null && rawPrice !== null && !isNaN(rawPrice) && rawPrice > 0) {
          drawingDraftRef.current = {
            ...drawingDraftRef.current,
            endTime: timeMs,
            endPrice: formatPriceStep(rawPrice, symbolRef.current),
          };
          requestAnimationFrame(() => redrawDragCanvas());
        }
      }
      return;
    }

    // 3. Active Drawing Drag / Handle Resize
    if (activeDrawingDragRef.current) {
      e.preventDefault();
      e.stopPropagation();
      const mapper = buildCoordMapper();
      if (!mapper) return;
      const curTimeMs = mapper.xToTimeMs(relX);
      const curPrice = mapper.yToPrice(relY);
      if (curTimeMs === null || curPrice === null || isNaN(curPrice) || curPrice <= 0) return;

      const drag = activeDrawingDragRef.current;
      const updated = applyDrawingHandleDrag(
        drag.initialDrawing,
        drag.handleType,
        curTimeMs,
        curPrice,
        drag.startTimeMs,
        drag.startPrice,
        lockRRRef.current,
        (p) => formatPriceStep(p, symbolRef.current)
      );
      const nextDrawings = drawingsRef.current.map((d) =>
        d.id === drag.drawingId ? (updated as DrawingItem) : d
      );
      drawingsRef.current = nextDrawings;
      onDrawingsChangeRef.current?.(nextDrawings);
      requestAnimationFrame(() => redrawDragCanvas());
      return;
    }

    // 4. Hover cursor & canvas highlight feedback (drawing handles > order lines > drawing body)
    const tool = activeToolRef.current;
    const tvDiv = container.querySelector('.tv-lightweight-charts') as HTMLElement | null;

    const setHoverState = (
      nextDraw: HoveredDrawingState | null,
      nextOrd: { price: number; color: string } | null
    ) => {
      const prevD = hoveredDrawingRef.current;
      const prevO = hoveredOrderLineRef.current;
      const sameD =
        (prevD === null && nextDraw === null) ||
        (prevD !== null &&
          nextDraw !== null &&
          prevD.drawingId === nextDraw.drawingId &&
          prevD.handleType === nextDraw.handleType);
      const sameO =
        (prevO === null && nextOrd === null) ||
        (prevO !== null &&
          nextOrd !== null &&
          prevO.price === nextOrd.price &&
          prevO.color === nextOrd.color);
      if (!sameD || !sameO) {
        hoveredDrawingRef.current = nextDraw;
        hoveredOrderLineRef.current = nextOrd;
        requestAnimationFrame(() => redrawDragCanvas());
      }
    };

    if (tool !== 'cursor' && tool !== 'crosshair') {
      setHoverState(null, null);
      const mapper = buildCoordMapper();
      const inPlot = mapper ? (relX >= 0 && relX < mapper.plotWidth && relY >= 0 && relY < mapper.plotHeight) : true;
      const cur = inPlot ? 'crosshair' : '';
      container.style.cursor = cur || 'default';
      if (tvDiv) tvDiv.style.cursor = cur;
      return;
    }

    if (po && po.entryPrice > 0) {
      const HIT_RADIUS = 16;
      const entryY = series.priceToCoordinate(po.entryPrice);
      const slY = po.slPrice && po.slPrice > 0 ? series.priceToCoordinate(po.slPrice) : null;
      const tpY = po.tpPrice && po.tpPrice > 0 ? series.priceToCoordinate(po.tpPrice) : null;
      const nearPlanned = (entryY !== null && Math.abs(relY - entryY) <= HIT_RADIUS)
        || (slY !== null && Math.abs(relY - slY) <= HIT_RADIUS)
        || (tpY !== null && Math.abs(relY - tpY) <= HIT_RADIUS);
      if (nearPlanned) {
        setHoverState(null, null);
        container.style.cursor = 'ns-resize';
        if (tvDiv) tvDiv.style.cursor = 'ns-resize';
        return;
      }
    }

    const mapper = buildCoordMapper();
    const hit = mapper
      ? hitTestDrawings(relX, relY, mapper, drawingsRef.current, selectedDrawingIdRef.current)
      : null;

    // Prioritize explicit drawing handles (WIDTH / WIDTH_LEFT / TP / SL / ENTRY / P1 / P2) over order lines
    if (hit && hit.handleType !== 'MOVE_ALL') {
      setHoverState({ drawingId: hit.drawing.id, handleType: hit.handleType }, null);
      const c = hit.handleType === 'SL' || hit.handleType === 'TP'
        ? 'ns-resize'
        : hit.handleType === 'WIDTH' || hit.handleType === 'WIDTH_LEFT'
          ? 'ew-resize'
          : hit.handleType === 'P1' || hit.handleType === 'P2'
            ? 'crosshair'
            : 'move';
      container.style.cursor = c;
      if (tvDiv) tvDiv.style.cursor = c;
      return;
    }

    if (appModeRef.current !== 'selecting') {
      const orderHit = hitTestOrderLines(relY);
      if (orderHit) {
        if (orderHit.kind === 'ACTIVE') {
          const p = orderHit.lineType === 'SL'
            ? orderHit.trade.slPrice
            : orderHit.lineType === 'TP'
              ? orderHit.trade.tpPrice
              : orderHit.trade.entryPrice;
          const col = orderHit.lineType === 'SL'
            ? '#DC2626'
            : orderHit.lineType === 'TP'
              ? '#059669'
              : orderHit.trade.side === 'LONG' ? '#1E40AF' : '#9F1239';
          setHoverState(null, { price: p, color: col });
        } else {
          setHoverState(null, {
            price: orderHit.pending.entryPrice,
            color: orderHit.pending.side === 'LONG' ? '#1E40AF' : '#9F1239',
          });
        }
        const cur = orderHit.kind === 'ACTIVE' && (orderHit.lineType === 'SL' || orderHit.lineType === 'TP') && orderHit.trade.id && onModifyActiveTradeRef.current
          ? 'ns-resize'
          : 'pointer';
        container.style.cursor = cur;
        if (tvDiv) tvDiv.style.cursor = cur;
        return;
      }
    }

    if (hit) {
      setHoverState({ drawingId: hit.drawing.id, handleType: hit.handleType }, null);
      container.style.cursor = 'move';
      if (tvDiv) tvDiv.style.cursor = 'move';
    } else {
      setHoverState(null, null);
      container.style.cursor = 'crosshair';
      if (tvDiv) tvDiv.style.cursor = '';
    }
  }, [onPlannedOrderChange, buildCoordMapper, redrawDragCanvas]);

  const openActiveTradePopup = useCallback((tr: ActiveTradeMarker, errMsg: string | null = null) => {
    setSelectedPendingPopup(null);
    setSelectedActiveTradePopup(tr);
    setEditActiveSlStr(tr.slPrice > 0 ? formatPriceDisplay(tr.slPrice, symbolRef.current) : '');
    setEditActiveTpStr(tr.tpPrice > 0 ? formatPriceDisplay(tr.tpPrice, symbolRef.current) : '');
    setActiveModifyError(errMsg);
  }, []);

  const handleContainerPointerCancelCapture = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    suppressNextEndEventRef.current = false;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
    abortOverlayInteractions(true);
    requestAnimationFrame(() => redrawDragCanvas());
  }, [abortOverlayInteractions, redrawDragCanvas]);

  const handleContainerPointerUpCapture = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    const tapSlop = e.pointerType === 'touch' ? 10 : 6;
    if (activeDragTypeRef.current) {
      e.stopPropagation();
      activeDragTypeRef.current = null;
      syncChartInteractionLock(false);
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
      return;
    }

    if (activeTradeDragRef.current) {
      e.stopPropagation();
      const drag = activeTradeDragRef.current;
      activeTradeDragRef.current = null;
      syncChartInteractionLock(false);
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}

      if (!drag.hasDragged) {
        openActiveTradePopup(drag.trade);
      } else if (drag.trade.id && onModifyActiveTradeRef.current) {
        const nextSL = drag.lineType === 'SL' ? drag.previewPrice : drag.trade.slPrice;
        const nextTP = drag.lineType === 'TP' ? drag.previewPrice : drag.trade.tpPrice;
        const checkType = drag.trade.side === 'LONG' ? 'MARKET_BUY' : 'MARKET_SELL';
        const v = validateOrderPrices(checkType, 0, drag.trade.entryPrice, nextSL, nextTP, symbolRef.current);
        if (v.isValid) {
          void onModifyActiveTradeRef.current(drag.trade.id, { slPrice: nextSL, tpPrice: nextTP });
        } else {
          openActiveTradePopup(drag.trade, v.error || 'Level SL/TP tidak valid untuk arah posisi.');
        }
      }
      requestAnimationFrame(() => redrawDragCanvas());
      return;
    }

    if (clickedOrderCandidateRef.current) {
      e.stopPropagation();
      const cand = clickedOrderCandidateRef.current;
      clickedOrderCandidateRef.current = null;
      syncChartInteractionLock(false);
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
      const moved = Math.hypot(e.clientX - cand.startX, e.clientY - cand.startY);
      if (moved < tapSlop) {
        if (cand.kind === 'ACTIVE' && cand.trade) {
          openActiveTradePopup(cand.trade);
        } else if (cand.kind === 'PENDING' && cand.pending) {
          setSelectedActiveTradePopup(null);
          setSelectedPendingPopup(cand.pending);
        }
      }
      return;
    }

    if (activeDrawingDragRef.current) {
      e.stopPropagation();
      activeDrawingDragRef.current = null;
      syncChartInteractionLock(false);
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
      return;
    }

    // Drag-to-draw completion if user pressed & dragged > 12px for multi-point tools
    if (drawingDraftRef.current && draftOriginPxRef.current && chartContainerRef.current) {
      const rect = chartContainerRef.current.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      const dist = Math.hypot(relX - draftOriginPxRef.current.x, relY - draftOriginPxRef.current.y);
      if (dist > 12) {
        e.stopPropagation();
        const mapper = buildCoordMapper();
        if (mapper) {
          const timeMs = mapper.xToTimeMs(relX);
          const rawPrice = mapper.yToPrice(relY);
          const completed: OverlayDrawingItem = {
            ...drawingDraftRef.current,
            endTime: timeMs ?? drawingDraftRef.current.endTime,
            endPrice:
              rawPrice !== null && !isNaN(rawPrice) && rawPrice > 0
                ? formatPriceStep(rawPrice, symbolRef.current)
                : drawingDraftRef.current.endPrice,
          };
          drawingDraftRef.current = null;
          draftOriginPxRef.current = null;
          syncChartInteractionLock(false);
          if (completed.type === 'measure') {
            measureBoxRef.current = completed;
          } else {
            onDrawingsChangeRef.current?.([...drawingsRef.current, completed as DrawingItem]);
            onSelectDrawingRef.current?.(completed.id);
          }
          onToolChangeRef.current?.('cursor');
          requestAnimationFrame(() => redrawDragCanvas());
        }
        try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
        return;
      }
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
      return;
    }

    if (emptyTapStartRef.current) {
      const moved = Math.hypot(e.clientX - emptyTapStartRef.current.x, e.clientY - emptyTapStartRef.current.y);
      emptyTapStartRef.current = null;
      if (moved < tapSlop) {
        if (selectedActiveTradePopup) setSelectedActiveTradePopup(null);
        if (selectedPendingPopup) setSelectedPendingPopup(null);
        if (newsDrawerOpen) setNewsDrawerOpen(false);
        if (selectedNewsCluster) setSelectedNewsCluster(null);
        if (measureBoxRef.current) {
          measureBoxRef.current = null;
          requestAnimationFrame(() => redrawDragCanvas());
        }
        // On touch, allow tapping the interior of an unselected rect/position box to select it (showing the Delete bar)
        // while dragging inside still pans the chart cleanly.
        const container = chartContainerRef.current;
        const mapper = e.pointerType === 'touch' && container ? buildCoordMapper() : null;
        if (mapper && container) {
          const rect = container.getBoundingClientRect();
          const relX = e.clientX - rect.left;
          const relY = e.clientY - rect.top;
          const tapHit = hitTestDrawings(relX, relY, mapper, drawingsRef.current, selectedDrawingIdRef.current, { touch: false });
          if (tapHit) {
            onSelectDrawingRef.current?.(tapHit.drawing.id);
            requestAnimationFrame(() => redrawDragCanvas());
            return;
          }
        }
        if (selectedDrawingIdRef.current) {
          onSelectDrawingRef.current?.(null);
        }
      }
    }
  }, [buildCoordMapper, hitTestOrderLines, openActiveTradePopup, redrawDragCanvas, selectedActiveTradePopup, selectedPendingPopup, newsDrawerOpen, selectedNewsCluster, syncChartInteractionLock]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-0 flex flex-col bg-[#FAF7EE] select-none touch-none overscroll-none"
      onPointerDownCapture={handleContainerPointerDownCapture}
      onPointerMoveCapture={handleContainerPointerMoveCapture}
      onPointerUpCapture={handleContainerPointerUpCapture}
      onPointerCancelCapture={handleContainerPointerCancelCapture}
      onPointerLeave={() => {
        if (hoveredDrawingRef.current || hoveredOrderLineRef.current) {
          hoveredDrawingRef.current = null;
          hoveredOrderLineRef.current = null;
          requestAnimationFrame(() => redrawDragCanvas());
        }
      }}
    >
      {/* TradingView Chart Canvas Container — TV owns this div entirely */}
      <div ref={chartContainerRef} className="w-full flex-1 min-h-0 touch-none overscroll-none" />

      {/* Drag canvas — sibling to chartContainerRef, rendered OUTSIDE TV's container.
          Handles all Entry/SL/TP line drawing and drag interactions via Canvas 2D API. */}
      <canvas
        ref={dragCanvasRef}
        className="absolute top-0 left-0 w-full h-full pointer-events-none"
        style={{ zIndex: 20 }}
      />

      {/* TradingView-style Candle Close Countdown Badge (direct DOM ref — zero React re-renders per second) */}
      <div
        ref={countdownBadgeRef}
        style={{ display: 'none', zIndex: 26 }}
        className="absolute items-center justify-center px-1 h-[16px] text-[9.5px] font-mono font-black text-white tabular-nums tracking-tight pointer-events-none select-none rounded-l-[2px] shadow-[0_1px_2px_rgba(0,0,0,0.22)]"
        aria-live="off"
      />

      {/* TradingView-style Economic News Pins, Popover & Top-Left HUD */}
      <ChartNewsOverlay
        symbol={symbol}
        events={newsEvents}
        currencies={newsCurrencies}
        loading={newsLoading}
        stale={newsStale}
        fetchedAt={newsFetchedAt}
        visibleClusters={visibleNewsClusters}
        selectedCluster={selectedNewsCluster}
        onSelectCluster={setSelectedNewsCluster}
        onHoverNewsX={(x) => {
          hoveredNewsXRef.current = x;
          requestAnimationFrame(() => redrawDragCanvas());
        }}
        newsEnabled={newsEnabled}
        onToggleNewsEnabled={() => {
          setNewsEnabled((v) => {
            const next = !v;
            try { window.localStorage.setItem('replayfx_show_news_v1', next ? '1' : '0'); } catch {}
            if (!next) setSelectedNewsCluster(null);
            return next;
          });
        }}
        timerEnabled={timerEnabled}
        onToggleTimerEnabled={() => {
          setTimerEnabled((v) => {
            const next = !v;
            try { window.localStorage.setItem('replayfx_show_timer_v1', next ? '1' : '0'); } catch {}
            return next;
          });
        }}
        impactFilter={newsImpactFilter}
        onChangeImpactFilter={(f) => {
          setNewsImpactFilter(f);
          try { window.localStorage.setItem('replayfx_news_impact_v1', f); } catch {}
        }}
        showAllCurrencies={showAllCurrencies}
        onToggleShowAllCurrencies={() => setShowAllCurrencies((v) => !v)}
        isDrawerOpen={newsDrawerOpen}
        onToggleDrawer={setNewsDrawerOpen}
        onRefresh={() => void loadNews(true)}
        refNowMs={!effectiveLiveMode && currentTimeMs ? currentTimeMs : Date.now()}
        plotWidth={newsPlotWidth}
        activeTool={activeTool}
        bottomOffsetPx={28}
      />

      {/* Loading & Status Overlay */}
      {isLoading && (
        <div className="absolute inset-0 bg-[#FAF7EE]/60 backdrop-blur-[1px] flex items-center justify-center z-20 pointer-events-none">
          <div className="flex items-center gap-2 bg-[#FFFDEB] border-2 border-[#121212] px-3 py-1.5 shadow-[2px_2px_0px_0px_#121212]">
            <div className="w-3 h-3 border-2 border-[#121212] border-t-transparent animate-spin rounded-full" />
            <span className="text-xs font-bold text-[#121212] uppercase tracking-wider">
              Loading {symbol} ({timeframe})...
            </span>
          </div>
        </div>
      )}

      {/* Selected Drawing Floating Action Bar & Inline Text / Fibonacci Settings */}
      {selectedDrawingId &&
        !isVisualOrderActive &&
        !selectedActiveTradePopup &&
        !selectedPendingPopup &&
        (activeTool === 'cursor' || activeTool === 'crosshair') &&
        (() => {
          const selDrawing = drawings.find((d) => d.id === selectedDrawingId);
          if (!selDrawing) return null;
          const labelMap: Record<string, string> = {
            hline: 'H-LINE',
            vline: 'V-LINE',
            trendline: 'TRENDLINE',
            rect: 'RECT ZONE',
            text: 'TEKS',
            fibonacci: 'FIBONACCI',
            long_position: 'LONG POS',
            short_position: 'SHORT POS',
          };
          const label = labelMap[selDrawing.type] || selDrawing.type.toUpperCase();
          const updateSelectedDrawing = (patch: Partial<DrawingItem>, syncFibTemplate = false) => {
            const next = drawingsRef.current.map((d) => (d.id === selDrawing.id ? { ...d, ...patch } : d));
            drawingsRef.current = next;
            onDrawingsChangeRef.current?.(next);
            if (syncFibTemplate) {
              const updated = next.find((d) => d.id === selDrawing.id);
              if (updated && updated.type === 'fibonacci') {
                saveFibTemplate({
                  fibLevels: (updated.fibLevels || DEFAULT_FIBONACCI_LEVELS).map((l: FibLevelConfig) => ({ ...l })),
                  showPrice: updated.showPrice !== false,
                  showFibBg: updated.showFibBg === true,
                });
              }
            }
            requestAnimationFrame(() => redrawDragCanvas());
          };
          const isTextOpen = selDrawing.type === 'text' && editingTextId === selDrawing.id;
          const isFibOpen = selDrawing.type === 'fibonacci' && editingFibId === selDrawing.id;
          const fibLevels: FibLevelConfig[] =
            selDrawing.fibLevels && selDrawing.fibLevels.length > 0
              ? selDrawing.fibLevels
              : DEFAULT_FIBONACCI_LEVELS;
          const TEXT_COLORS = ['#121212', '#1040C0', '#059669', '#DC2626', '#D97706', '#7C3AED'];

          return (
            <div
              className="absolute top-2 left-1/2 -translate-x-1/2 z-40 pointer-events-auto max-w-[calc(100%-16px)] flex flex-col items-center gap-1.5"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              role="toolbar"
              aria-label="Aksi gambar terpilih"
            >
              <div className="bg-white/95 backdrop-blur-md border-2 border-[#121212] shadow-[3px_3px_0px_0px_#121212] rounded-lg px-2 py-1 flex items-center gap-1.5 flex-wrap justify-center">
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-black uppercase bg-[#EBF2FF] text-[#1040C0] border border-[#121212] rounded whitespace-nowrap">
                  {label}
                </span>
                {selDrawing.type === 'text' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingFibId(null);
                      setEditingTextId((cur) => (cur === selDrawing.id ? null : selDrawing.id));
                    }}
                    className={`min-h-[30px] flex items-center gap-1 px-2 py-1 font-mono font-black text-[10.5px] uppercase border border-[#121212] rounded cursor-pointer whitespace-nowrap ${
                      isTextOpen ? 'bg-[#FFD000] text-[#121212]' : 'bg-[#FFFDEB] hover:bg-[#FEF3C7] text-[#121212]'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Teks</span>
                  </button>
                )}
                {selDrawing.type === 'fibonacci' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingTextId(null);
                      setEditingFibId((cur) => (cur === selDrawing.id ? null : selDrawing.id));
                    }}
                    className={`min-h-[30px] flex items-center gap-1 px-2 py-1 font-mono font-black text-[10.5px] uppercase border border-[#121212] rounded cursor-pointer whitespace-nowrap ${
                      isFibOpen ? 'bg-[#FFD000] text-[#121212]' : 'bg-[#EBF2FF] hover:bg-[#DBEAFE] text-[#1040C0]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Setting Fib</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = drawingsRef.current.filter((d) => d.id !== selDrawing.id);
                    drawingsRef.current = next;
                    onDrawingsChangeRef.current?.(next);
                    onSelectDrawingRef.current?.(null);
                    setEditingTextId(null);
                    setEditingFibId(null);
                    requestAnimationFrame(() => redrawDragCanvas());
                  }}
                  className="min-h-[30px] flex items-center gap-1 px-2.5 py-1 bg-[#FEE2E2] hover:bg-[#FCA5A5] active:scale-95 text-[#DC2626] font-mono font-black text-[11px] uppercase border border-[#DC2626] rounded cursor-pointer whitespace-nowrap"
                  aria-label="Hapus gambar terpilih"
                >
                  <Trash2 className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Hapus</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectDrawingRef.current?.(null);
                    setEditingTextId(null);
                    setEditingFibId(null);
                    requestAnimationFrame(() => redrawDragCanvas());
                  }}
                  className="min-h-[30px] min-w-[30px] flex items-center justify-center text-[#525252] hover:text-[#121212] hover:bg-slate-100 rounded cursor-pointer"
                  aria-label="Batal pilih gambar"
                >
                  <X className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>

              {/* Inline Text Annotation Editor */}
              {isTextOpen && (
                <div className="w-[min(290px,calc(100vw-24px))] bg-white border-2 border-[#121212] shadow-[4px_4px_0px_0px_#121212] rounded-lg p-2.5 space-y-2 text-[10px] font-mono">
                  <div className="flex items-center justify-between">
                    <span className="font-black uppercase text-[#121212]">Edit Catatan Teks</span>
                    <button
                      type="button"
                      onClick={() => setEditingTextId(null)}
                      className="p-0.5 hover:bg-slate-100 rounded cursor-pointer"
                      aria-label="Tutup editor teks"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    autoFocus
                    value={String(selDrawing.text ?? selDrawing.label ?? '')}
                    onChange={(e) => updateSelectedDrawing({ text: e.target.value, label: e.target.value.slice(0, 24) })}
                    placeholder="Tulis catatan chart..."
                    className="w-full px-2 py-1.5 border-2 border-[#121212] rounded bg-[#FAF9F5] text-xs font-bold text-[#121212] focus:outline-none focus:border-[#1040C0] resize-none select-text"
                  />
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1">
                      {TEXT_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateSelectedDrawing({ color: c })}
                          style={{ backgroundColor: c }}
                          className={`w-5 h-5 rounded border cursor-pointer ${
                            (selDrawing.color || '#121212').toLowerCase() === c.toLowerCase() ? 'border-2 border-[#FFD000] scale-110' : 'border-[#121212]/40'
                          }`}
                          aria-label={`Warna ${c}`}
                        />
                      ))}
                      <input
                        type="color"
                        value={selDrawing.color || '#121212'}
                        onChange={(e) => updateSelectedDrawing({ color: e.target.value })}
                        title="Pilih warna bebas"
                        className="w-5 h-5 p-0 border border-[#121212] rounded cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <select
                        value={Number(selDrawing.fontSize) || 12}
                        onChange={(e) => updateSelectedDrawing({ fontSize: Number(e.target.value) })}
                        className="px-1 py-0.5 border border-[#121212] rounded bg-white text-[10px] font-bold cursor-pointer"
                      >
                        {[10, 12, 14, 18, 22].map((sz) => (
                          <option key={sz} value={sz}>{sz}px</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => updateSelectedDrawing({ showBackground: selDrawing.showBackground === false ? true : false })}
                        className={`px-1.5 py-0.5 border border-[#121212] rounded font-black uppercase text-[9px] cursor-pointer ${
                          selDrawing.showBackground !== false ? 'bg-[#121212] text-white' : 'bg-white text-[#525252]'
                        }`}
                      >
                        BG {selDrawing.showBackground !== false ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TradingView-Style Fibonacci Settings Editor */}
              {isFibOpen && (
                <div className="w-[min(320px,calc(100vw-24px))] max-h-[60vh] overflow-y-auto bg-white border-2 border-[#121212] shadow-[4px_4px_0px_0px_#121212] rounded-lg p-2.5 space-y-2 text-[10px] font-mono">
                  <div className="flex items-center justify-between border-b border-[#121212]/15 pb-1.5">
                    <span className="font-black uppercase text-[#121212]">Setting Fibonacci</span>
                    <button
                      type="button"
                      onClick={() => setEditingFibId(null)}
                      className="p-0.5 hover:bg-slate-100 rounded cursor-pointer"
                      aria-label="Tutup setting fibonacci"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Toggles & Presets */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="inline-flex items-center gap-1 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selDrawing.showPrice !== false}
                        onChange={(e) => updateSelectedDrawing({ showPrice: e.target.checked }, true)}
                        className="accent-[#1040C0]"
                      />
                      <span>Harga Kanan</span>
                    </label>
                    <label className="inline-flex items-center gap-1 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selDrawing.showFibBg === true}
                        onChange={(e) => updateSelectedDrawing({ showFibBg: e.target.checked }, true)}
                        className="accent-[#1040C0]"
                      />
                      <span>Background</span>
                    </label>
                    <label className="inline-flex items-center gap-1 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selDrawing.reverse === true}
                        onChange={(e) => updateSelectedDrawing({ reverse: e.target.checked }, false)}
                        className="accent-[#1040C0]"
                      />
                      <span>Balik 0↔1</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => updateSelectedDrawing({ fibLevels: DEFAULT_FIBONACCI_LEVELS.map((l) => ({ ...l })), showFibBg: false, showPrice: true }, true)}
                      className="py-1 px-1.5 bg-[#E7F9F0] hover:bg-[#D1FAE5] border border-[#059669] text-[#065F46] font-black text-[9px] uppercase rounded cursor-pointer"
                    >
                      OTE (0 / 0.618 / 0.705 / 1)
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelectedDrawing({ fibLevels: CLASSIC_FIBONACCI_LEVELS.map((l) => ({ ...l })) }, true)}
                      className="py-1 px-1.5 bg-[#F4F4F0] hover:bg-[#FFFDEB] border border-[#121212] text-[#121212] font-black text-[9px] uppercase rounded cursor-pointer"
                    >
                      Klasik (Semua)
                    </button>
                  </div>

                  {/* Per-level controls */}
                  <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
                    {fibLevels.map((lvl, idx) => (
                      <div key={idx} className="flex items-center gap-1.5 bg-[#FAF9F5] border border-[#121212]/20 rounded px-1.5 py-1">
                        <input
                          type="checkbox"
                          checked={lvl.visible}
                          onChange={(e) => {
                            const updated = fibLevels.map((x, i) => (i === idx ? { ...x, visible: e.target.checked } : x));
                            updateSelectedDrawing({ fibLevels: updated }, true);
                          }}
                          className="accent-[#1040C0] shrink-0"
                        />
                        <input
                          type="number"
                          step="0.001"
                          value={lvl.value}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (!Number.isFinite(num)) return;
                            const updated = fibLevels.map((x, i) => (i === idx ? { ...x, value: num } : x));
                            updateSelectedDrawing({ fibLevels: updated }, true);
                          }}
                          className="w-16 px-1 py-0.5 bg-white border border-[#121212]/40 rounded text-[10px] font-bold text-[#121212] select-text"
                        />
                        <input
                          type="color"
                          value={lvl.color || '#64748B'}
                          onChange={(e) => {
                            const updated = fibLevels.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x));
                            updateSelectedDrawing({ fibLevels: updated }, true);
                          }}
                          className="w-6 h-5 p-0 border border-[#121212]/50 rounded cursor-pointer shrink-0"
                          title={`Warna level ${formatFibRatio(lvl.value)}`}
                        />
                        <span className="flex-1 text-[9px] text-[#525252] truncate tabular-nums">
                          {selDrawing.startPrice != null && selDrawing.endPrice != null
                            ? formatPriceDisplay(
                                calcFibLevelPrice(selDrawing.startPrice, selDrawing.endPrice, lvl.value, selDrawing.reverse === true),
                                symbol,
                              )
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = fibLevels.filter((_, i) => i !== idx);
                            updateSelectedDrawing({ fibLevels: updated.length > 0 ? updated : DEFAULT_FIBONACCI_LEVELS.map((l) => ({ ...l })) }, true);
                          }}
                          className="p-0.5 text-[#DC2626] hover:bg-[#FEE2E2] rounded cursor-pointer shrink-0"
                          title="Hapus level"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Add custom level */}
                  <div className="pt-1.5 border-t border-[#121212]/15 flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.001"
                      value={newFibRatioStr}
                      onChange={(e) => setNewFibRatioStr(e.target.value)}
                      placeholder="1.618"
                      className="w-20 px-1.5 py-1 bg-white border-2 border-[#121212] rounded text-[10px] font-bold select-text"
                    />
                    <input
                      type="color"
                      value={newFibColor}
                      onChange={(e) => setNewFibColor(e.target.value)}
                      className="w-6 h-6 p-0 border border-[#121212] rounded cursor-pointer shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = Number(newFibRatioStr);
                        if (!Number.isFinite(val)) return;
                        const nextLevels = [...fibLevels, { value: val, visible: true, color: newFibColor }].sort((a, b) => a.value - b.value);
                        updateSelectedDrawing({ fibLevels: nextLevels }, true);
                      }}
                      className="flex-1 py-1 px-2 bg-[#121212] hover:bg-[#2a2a2a] text-white font-black text-[9.5px] uppercase rounded inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tambah</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

      {/* Executed Active Position Click-to-Modify Floating Popup */}
      {selectedActiveTradePopup && (() => {
        const tr = selectedActiveTradePopup;
        const isBuy = tr.side === 'LONG';
        const parsedSL = parseFloat(editActiveSlStr) || 0;
        const parsedTP = parseFloat(editActiveTpStr) || 0;
        const checkType = isBuy ? 'MARKET_BUY' : 'MARKET_SELL';
        const validation = validateOrderPrices(checkType, 0, tr.entryPrice, parsedSL, parsedTP, symbol);
        const stepAttr = isIndexOrCryptoSymbol((symbol || '').toUpperCase()) || (symbol || '').toUpperCase().includes('XAU') ? '0.01' : '0.0001';

        const handleSavePopup = async () => {
          if (!tr.id || !onModifyActiveTrade || !validation.isValid) return;
          setIsSavingActiveModify(true);
          setActiveModifyError(null);
          try {
            await onModifyActiveTrade(tr.id, { slPrice: parsedSL, tpPrice: parsedTP });
            setSelectedActiveTradePopup(null);
          } catch (err: any) {
            setActiveModifyError(err?.message || 'Gagal menyimpan perubahan SL/TP.');
          } finally {
            setIsSavingActiveModify(false);
          }
        };

        return (
          <div className="absolute top-2 sm:top-14 left-1/2 -translate-x-1/2 z-50 pointer-events-auto w-[min(320px,calc(100%-16px))]">
            <div className="bg-white/95 backdrop-blur-md border-2 border-[#121212] shadow-[4px_4px_0px_0px_#121212] rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 bg-[#F0F0F0] border-b-2 border-[#121212]">
                <div className="flex items-center gap-2">
                  <span className={`px-1.5 py-0.5 text-[10px] font-black font-mono border border-[#121212] rounded ${isBuy ? 'bg-[#E7F9F0] text-[#059669]' : 'bg-[#FDECEC] text-[#DC2626]'}`}>
                    OPEN {isBuy ? 'BUY' : 'SELL'}
                  </span>
                  <span className="font-mono font-black text-xs text-[#121212]">
                    @{formatPriceDisplay(tr.entryPrice, symbol)}
                  </span>
                  <span className="text-[10px] font-mono font-bold text-[#717182]">
                    {tr.volume.toFixed(2)}L
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedActiveTradePopup(null)}
                  className="p-1 text-[#717182] hover:text-[#121212] rounded cursor-pointer"
                  aria-label="Tutup popup modify"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 space-y-2.5">
                <div className="flex items-center justify-between text-[10px] font-bold text-[#475569]">
                  <span>Modify SL / TP (atau geser garis SL/TP di chart)</span>
                  <button
                    type="button"
                    onClick={() => setEditActiveSlStr(formatPriceDisplay(tr.entryPrice, symbol))}
                    className="px-1.5 py-0.5 bg-[#FFFDEB] border border-[#121212] rounded font-mono font-bold text-[#121212] hover:bg-[#FEF3C7] cursor-pointer"
                  >
                    SL → BE
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[9px] font-black uppercase text-[#DC2626] mb-0.5">Stop Loss (SL)</label>
                    <input
                      type="number"
                      step={stepAttr}
                      value={editActiveSlStr}
                      onChange={(e) => { setEditActiveSlStr(e.target.value); setActiveModifyError(null); }}
                      placeholder="0 (tanpa SL)"
                      className="w-full bg-[#FFF0F0] border-2 border-[#121212] rounded px-2 py-1 text-xs font-mono font-bold text-[#121212] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-black uppercase text-[#059669] mb-0.5">Take Profit (TP)</label>
                    <input
                      type="number"
                      step={stepAttr}
                      value={editActiveTpStr}
                      onChange={(e) => { setEditActiveTpStr(e.target.value); setActiveModifyError(null); }}
                      placeholder="0 (tanpa TP)"
                      className="w-full bg-[#F0FFF8] border-2 border-[#121212] rounded px-2 py-1 text-xs font-mono font-bold text-[#121212] outline-none"
                    />
                  </div>
                </div>

                {(activeModifyError || !validation.isValid) && (
                  <div className="p-1.5 bg-[#FDECEC] border border-[#DC2626] rounded text-[10px] text-[#DC2626] font-bold leading-tight">
                    {activeModifyError || validation.error}
                  </div>
                )}

                <div className="flex items-center gap-1.5 pt-0.5">
                  {onCloseActiveTrade && (
                    <button
                      type="button"
                      onClick={() => {
                        onCloseActiveTrade(tr.id);
                        setSelectedActiveTradePopup(null);
                      }}
                      className="px-2.5 py-1.5 bg-[#FEE2E2] hover:bg-[#FCA5A5] text-[#DC2626] border-2 border-[#121212] rounded font-mono font-black text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Tutup</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedActiveTradePopup(null)}
                    className="flex-1 py-1.5 bg-white hover:bg-slate-100 border-2 border-[#121212] rounded font-mono font-bold text-[11px] text-[#121212] cursor-pointer"
                  >
                    Batal
                  </button>
                  {onModifyActiveTrade && tr.id && (
                    <button
                      type="button"
                      disabled={!validation.isValid || isSavingActiveModify}
                      onClick={handleSavePopup}
                      className="flex-1 py-1.5 bg-[#1040C0] hover:bg-[#0D3399] disabled:bg-slate-300 disabled:text-slate-500 text-white border-2 border-[#121212] rounded font-mono font-black text-[11px] shadow-[2px_2px_0px_0px_#121212] active:shadow-none cursor-pointer"
                    >
                      {isSavingActiveModify ? 'Simpan...' : 'Simpan'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Pending Order Click-to-Edit/Cancel Floating Bar */}
      {selectedPendingPopup && (
        <div className="absolute top-2 sm:top-14 left-1/2 -translate-x-1/2 z-50 pointer-events-auto max-w-[calc(100%-16px)]">
          <div className="bg-white/95 backdrop-blur-md border-2 border-[#121212] shadow-[4px_4px_0px_0px_#121212] rounded-xl px-3 py-2 flex items-center gap-2.5">
            <span className={`px-1.5 py-0.5 text-[10px] font-black font-mono border border-[#121212] rounded ${selectedPendingPopup.side === 'LONG' ? 'bg-[#E7F9F0] text-[#059669]' : 'bg-[#FDECEC] text-[#DC2626]'}`}>
              {selectedPendingPopup.orderType.replace('_', ' ')}
            </span>
            <span className="font-mono font-black text-xs text-[#121212]">
              @{formatPriceDisplay(selectedPendingPopup.entryPrice, symbol)}
            </span>
            {onEditPendingOrder && (
              <button
                type="button"
                onClick={() => {
                  onEditPendingOrder(selectedPendingPopup);
                  setSelectedPendingPopup(null);
                }}
                className="flex items-center gap-1 px-2 py-1 bg-[#1040C0] hover:bg-[#0D3399] text-white font-bold text-xs rounded border border-[#121212] cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
            )}
            {onCancelPendingOrder && (
              <button
                type="button"
                onClick={() => {
                  onCancelPendingOrder(selectedPendingPopup.id);
                  setSelectedPendingPopup(null);
                }}
                className="flex items-center gap-1 px-2 py-1 bg-[#FEE2E2] hover:bg-[#FCA5A5] text-[#DC2626] font-bold text-xs rounded border border-[#121212] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedPendingPopup(null)}
              className="p-1 text-[#717182] hover:text-[#121212] rounded cursor-pointer"
              aria-label="Tutup popup pending"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Visual Order Confirmation UI (RESTORED ORIGINAL UI) */}
      {isVisualOrderActive && plannedOrder && (() => {
        const isBuy = plannedOrder.side === 'BUY';
        const sideColor = isBuy ? '#059669' : '#DC2626';
        const sideBg = isBuy ? '#E7F9F0' : '#FDECEC';
        
        return (
          <div className="absolute bottom-2 sm:bottom-16 left-1/2 -translate-x-1/2 z-50 pointer-events-auto w-[min(320px,calc(100%-16px))]">
            <div className="w-full bg-white/95 backdrop-blur-md border-2 border-[#121212] shadow-[4px_4px_0px_0px_#121212] rounded-xl overflow-hidden">
              
              {/* Header Grip Row */}
              <div className="flex items-center justify-between px-2 py-1.5 bg-[#F0F0F0] border-b-2 border-[#121212] select-none">
                <div className="flex items-center gap-1.5">
                  <span
                    className="text-[9px] font-black uppercase tracking-wider px-1 py-0.5 border border-[#121212] rounded"
                    style={{ background: sideBg, color: sideColor }}
                  >
                    {plannedOrder.side}
                  </span>
                  <span className="text-[9px] font-black uppercase tracking-wider text-[#717182]">
                    {plannedOrder.orderType ? getOrderTypeLabel(plannedOrder.orderType) : 'Order'}
                  </span>
                </div>
              </div>

              {/* Body */}
              <div className="p-2 space-y-1.5">
                  {/* Inline Stats & Lot Row: Entry, R:R, and Lot Size */}
                  <div className="flex items-center justify-between gap-2 border border-[#121212] bg-slate-50 rounded px-2 py-1">
                    <div className="flex items-center gap-2">
                      <div>
                        <span className="text-[8px] font-black uppercase text-[#717182] block leading-none">Entry</span>
                        <span className="font-mono font-black text-xs text-[#121212]">{plannedOrder.entryPrice.toFixed(2)}</span>
                      </div>
                      <div className="border-l border-slate-300 pl-2">
                        <span className="text-[8px] font-black uppercase text-[#717182] block leading-none">R:R</span>
                        <span className="font-mono font-black text-xs text-[#1040C0]">
                          {plannedOrder.rrRatio && plannedOrder.rrRatio > 0 ? `1:${plannedOrder.rrRatio.toFixed(2)}` : '-'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[9px] font-black uppercase text-[#121212]">Lot:</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={lotInputStr}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLotInputStr(val);
                          const num = parseFloat(val);
                          if (!isNaN(num) && num > 0) {
                            onPlannedOrderChange?.({
                              entryPrice: plannedOrder.entryPrice,
                              slPrice: plannedOrder.slPrice || 0,
                              tpPrice: plannedOrder.tpPrice || 0,
                              lotSize: Math.round(num * 100) / 100,
                            });
                          }
                        }}
                        className="w-14 bg-white border border-[#121212] rounded px-1 py-0.5 text-xs font-mono font-black text-[#121212] outline-none text-center shadow-[1px_1px_0px_0px_#121212]"
                        placeholder="0.01"
                      />
                    </div>
                  </div>

                  {/* Merged SL/Risk & TP/Target Cards */}
                  <div className="flex items-center gap-1.5">
                    {plannedOrder.slPrice && plannedOrder.slPrice > 0 ? (
                      <div className="flex-1 flex items-center justify-between bg-[#FFF0F0] border border-[#DC2626] rounded px-2 py-1 text-xs">
                        <div>
                          <div className="flex items-center gap-1">
                            <span className="text-[8px] uppercase font-black text-[#DC2626]">SL</span>
                            <span className="font-mono font-bold text-xs text-[#121212]">{plannedOrder.slPrice.toFixed(2)}</span>
                          </div>
                          <div className="text-[9px] font-mono font-extrabold text-[#DC2626]">
                            -${plannedOrder.riskAmount.toFixed(2)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onPlannedOrderChange?.({ entryPrice: plannedOrder.entryPrice, slPrice: 0, tpPrice: plannedOrder.tpPrice || 0 }); }}
                          className="w-4 h-4 flex items-center justify-center text-[#DC2626] hover:bg-red-100 rounded-full cursor-pointer font-black text-[10px]"
                        >✕</button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const dist = calculateAdaptiveSlDistance(candles, plannedOrder.entryPrice, symbol);
                          const newSL = Math.round((isBuy ? plannedOrder.entryPrice - dist : plannedOrder.entryPrice + dist) * 100) / 100;
                          onPlannedOrderChange?.({ entryPrice: plannedOrder.entryPrice, slPrice: newSL, tpPrice: plannedOrder.tpPrice || 0 });
                        }}
                        className="flex-1 min-h-[30px] py-1 px-2 border border-dashed border-[#DC2626] text-[#DC2626] font-bold text-[10px] rounded flex items-center justify-center gap-1 cursor-pointer hover:bg-red-50 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" /><span>+ SL</span>
                      </button>
                    )}

                    {plannedOrder.tpPrice && plannedOrder.tpPrice > 0 ? (
                      <div className="flex-1 flex items-center justify-between bg-[#F0FFF8] border border-[#059669] rounded px-2 py-1 text-xs">
                        <div>
                          <div className="flex items-center gap-1">
                            <span className="text-[8px] uppercase font-black text-[#059669]">TP</span>
                            <span className="font-mono font-bold text-xs text-[#121212]">{plannedOrder.tpPrice.toFixed(2)}</span>
                          </div>
                          <div className="text-[9px] font-mono font-extrabold text-[#059669]">
                            +${(plannedOrder.targetProfit || 0).toFixed(2)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onPlannedOrderChange?.({ entryPrice: plannedOrder.entryPrice, slPrice: plannedOrder.slPrice || 0, tpPrice: 0 }); }}
                          className="w-4 h-4 flex items-center justify-center text-[#059669] hover:bg-green-100 rounded-full cursor-pointer font-black text-[10px]"
                        >✕</button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const dist = calculateAdaptiveSlDistance(candles, plannedOrder.entryPrice, symbol) * 2;
                          const newTP = Math.round((isBuy ? plannedOrder.entryPrice + dist : plannedOrder.entryPrice - dist) * 100) / 100;
                          onPlannedOrderChange?.({ entryPrice: plannedOrder.entryPrice, slPrice: plannedOrder.slPrice || 0, tpPrice: newTP });
                        }}
                        className="flex-1 min-h-[30px] py-1 px-2 border border-dashed border-[#059669] text-[#059669] font-bold text-[10px] rounded flex items-center justify-center gap-1 cursor-pointer hover:bg-green-50 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" /><span>+ TP</span>
                      </button>
                    )}
                  </div>

                  {/* Validation error */}
                  {plannedOrder.isValid === false && (
                    <div className="p-1.5 bg-[#FFF0F0] border border-[#DC2626] rounded text-[9px] text-[#DC2626] font-medium leading-tight">
                      {plannedOrder.validationError || 'Level harga tidak valid untuk tipe order ini.'}
                    </div>
                  )}

                  {/* Slimmer Action buttons */}
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onCancelVisualOrder?.(); }}
                      className="flex-1 min-h-[30px] py-1 border-2 border-[#121212] bg-white text-[#121212] font-bold text-[10px] uppercase tracking-wider rounded hover:bg-slate-50 active:translate-y-[1px] transition-transform cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={plannedOrder.isValid === false}
                      onClick={(e) => { e.stopPropagation(); onConfirmVisualOrder?.(); }}
                      className={`flex-1 min-h-[30px] py-1 border-2 border-[#121212] font-black text-[10px] uppercase tracking-wider rounded shadow-[2px_2px_0px_0px_#717182] active:shadow-none active:translate-y-[1px] transition-all cursor-pointer ${
                        plannedOrder.isValid === false
                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed shadow-none'
                          : 'bg-[#121212] text-white hover:bg-[#2a2a2a]'
                      }`}
                    >
                      Konfirmasi
                    </button>
                  </div>
              </div>
            </div>
          </div>
        );
      })()}


      {error && (
        <div className="absolute top-4 left-4 right-4 bg-[#FEE2E2] border-2 border-[#991B1B] p-2 text-xs font-bold text-[#991B1B] shadow-[2px_2px_0px_0px_#991B1B] z-20">
          ⚠️ {error}
        </div>
      )}

      {appMode === 'selecting' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-[#FEF08A] border-2 border-[#121212] px-3 py-1 text-xs font-bold text-[#121212] shadow-[2px_2px_0px_0px_#121212] z-20 animate-pulse pointer-events-none">
          📍 Klik candle pada chart untuk memilih titik awal Replay
        </div>
      )}

      {/* Double Click / Double Tap Replay Start Confirmation Dialog */}
      <AnimatePresence>
        {dblConfirm && (
          <div
            className="absolute inset-0 z-[60] flex items-center justify-center p-4"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
              onClick={() => setDblConfirm(null)}
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 bg-white border-2 border-[#121212] shadow-[4px_4px_0px_0px_#121212] rounded-lg p-4 max-w-[280px] w-[90%] space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="font-black text-[#121212] text-sm uppercase tracking-wide">
                Mulai Replay di Titik Ini?
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between border border-[#121212] bg-slate-50 rounded px-2.5 py-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#717182]">Waktu</span>
                  <span className="text-xs font-mono font-bold text-[#121212]">{format(dblConfirm.time, 'yyyy-MM-dd HH:mm')}</span>
                </div>
                <div className="flex items-center justify-between border border-[#121212] bg-slate-50 rounded px-2.5 py-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#717182]">Harga</span>
                  <span className="text-xs font-mono font-bold text-[#121212]">{formatPriceDisplay(dblConfirm.price, symbol)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDblConfirm(null);
                  }}
                  className="flex-1 border-2 border-[#121212] bg-white text-[#121212] font-bold text-xs px-3 py-1.5 rounded hover:bg-slate-50 active:translate-y-[1px] transition-transform cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    const chosenTime = new Date(dblConfirm.time.getTime());
                    setDblConfirm(null);
                    onReplaySelectionClickRef.current?.(chosenTime);
                  }}
                  className="flex-1 border-2 border-[#121212] bg-[#121212] text-white font-bold text-xs px-3 py-1.5 rounded hover:bg-[#2a2a2a] active:translate-y-[1px] shadow-[2px_2px_0px_0px_#717182] active:shadow-none transition-all cursor-pointer"
                >
                  Set Replay Start
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
});
