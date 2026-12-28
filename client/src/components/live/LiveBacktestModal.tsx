import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  History,
  Play,
  Database,
  Radio,
  ShieldCheck,
  RefreshCw,
  ArrowRight,
  Clock,
  Activity,
  Download,
  SlidersHorizontal,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch, apiUrl } from '../../utils/api';
import { BACKDROP_VARIANTS, MODAL_VARIANTS } from '../../utils/motionPresets';
import { DownloadProgressCard, HistoryProgressSnapshot } from './DownloadProgressCard';

export type LiveReplayTimeframe = 'M1' | 'M5' | 'M15' | 'M30' | 'H1' | 'H4' | 'D1';
export type LiveReplayMode = 'bar' | 'tick';

export interface LiveReplayBar {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface LiveReplayTick {
  timeMs: number;
  bid: number;
  ask: number;
  spreadPoints: number;
}

export interface LiveHistorySummary {
  symbol: string;
  source: 'mt5' | 'simulator';
  connected: boolean;
  digits: number;
  pointSize: number;
  contractSize: number;
  spreadPoints: number;
  barCount: number;
  firstBarTime: number | null;
  lastBarTime: number | null;
  barsByTf: Record<LiveReplayTimeframe, { count: number; firstTime: number | null; lastTime: number | null }>;
  tickCount: number;
  firstTickMs: number | null;
  lastTickMs: number | null;
}

export type LiveSessionAccountMode = 'EXNESS_IDC' | 'EXNESS_USC' | 'STANDARD_USD';
export type LiveSessionStrategyType = 'MANUAL' | 'GRID' | 'POLA_N' | 'TIMED';

export interface LiveBacktestSessionSetup {
  createSession: boolean;
  name: string;
  accountMode: LiveSessionAccountMode;
  initialBalanceIdr: number;
  initialBalanceUsd: number;
  strategyType: LiveSessionStrategyType;
}

export interface StartLiveBacktestPayload {
  symbol: string;
  timeframe: LiveReplayTimeframe;
  mode: LiveReplayMode;
  source: 'mt5' | 'simulator';
  digits: number;
  pointSize: number;
  contractSize: number;
  spreadPoints: number;
  bars: LiveReplayBar[];
  ticks: LiveReplayTick[];
  startIndex: number;
  sessionSetup?: LiveBacktestSessionSetup;
}

interface LiveBacktestModalProps {
  open: boolean;
  defaultSymbol: string;
  defaultTimeframe: LiveReplayTimeframe;
  defaultAccountMode?: LiveSessionAccountMode;
  defaultBalanceIdr?: number;
  defaultBalanceUsd?: number;
  defaultIdcPerIdr?: number;
  defaultStrategyType?: LiveSessionStrategyType;
  onClose: () => void;
  onStartBacktest: (payload: StartLiveBacktestPayload) => void;
  onStartSimulator: () => void;
  onOpenParquetReplay: () => void;
}

const TIMEFRAMES: LiveReplayTimeframe[] = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'];

function fmtTs(ms: number | null | undefined, withSeconds = true): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const time = withSeconds
    ? `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${date} ${time}`;
}

export const LiveBacktestModal: React.FC<LiveBacktestModalProps> = ({
  open,
  defaultSymbol,
  defaultTimeframe,
  defaultAccountMode = 'EXNESS_IDC',
  defaultBalanceIdr = 100_000,
  defaultBalanceUsd = 100,
  defaultIdcPerIdr = 100,
  defaultStrategyType = 'POLA_N',
  onClose,
  onStartBacktest,
  onStartSimulator,
  onOpenParquetReplay,
}) => {
  const [loadingList, setLoadingList] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [items, setItems] = useState<LiveHistorySummary[]>([]);
  const [selectedSym, setSelectedSym] = useState<string>('');
  const [tf, setTf] = useState<LiveReplayTimeframe>(defaultTimeframe);
  const [mode, setMode] = useState<LiveReplayMode>('bar');
  const [bars, setBars] = useState<LiveReplayBar[]>([]);
  const [ticks, setTicks] = useState<LiveReplayTick[]>([]);
  const [summary, setSummary] = useState<LiveHistorySummary | null>(null);
  const [startIdx, setStartIdx] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [pullProgress, setPullProgress] = useState<HistoryProgressSnapshot | null>(null);
  const [allPullProgress, setAllPullProgress] = useState<HistoryProgressSnapshot[]>([]);
  const [pulling, setPulling] = useState(false);
  const [tickDays, setTickDays] = useState<number>(0);
  const [tickPulling, setTickPulling] = useState(false);
  const [tickProgress, setTickProgress] = useState<{
    state: 'idle' | 'queued' | 'downloading' | 'complete';
    loadedTicks: number;
    targetDays: number;
    oldestTimeMs?: number | null;
    newestTimeMs?: number | null;
    ticksPerSec?: number;
    startedAt?: number | null;
  } | null>(null);
  const [createSession, setCreateSession] = useState(true);
  const [sessionName, setSessionName] = useState('');
  const [sessionNameEdited, setSessionNameEdited] = useState(false);
  const [accountMode, setAccountMode] = useState<LiveSessionAccountMode>(defaultAccountMode);
  const [balanceIdr, setBalanceIdr] = useState<number>(Math.max(10_000, Math.round(defaultBalanceIdr)));
  const [balanceUsd, setBalanceUsd] = useState<number>(Math.max(1, defaultBalanceUsd));
  const [strategyType, setStrategyType] = useState<LiveSessionStrategyType>(defaultStrategyType);

  const strategyLabel = (s: LiveSessionStrategyType) =>
    s === 'POLA_N' ? 'Pola N Baku' : s === 'GRID' ? 'Grid/Marti' : s === 'TIMED' ? 'Jam 04→16' : 'Manual';

  const loadList = async () => {
    setLoadingList(true);
    setError(null);
    try {
      const res = await apiFetch(apiUrl('/live-quotes/history/list'));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const rows: LiveHistorySummary[] = Array.isArray(json.items) ? json.items : [];
      setItems(rows);
      if (rows.length > 0) {
        const matchDefault = rows.find((r) => r.symbol.toLowerCase() === defaultSymbol.toLowerCase());
        setSelectedSym((cur) => {
          if (cur && rows.some((r) => r.symbol === cur)) return cur;
          return matchDefault ? matchDefault.symbol : rows[0].symbol;
        });
      } else {
        setSelectedSym('');
        setBars([]);
        setTicks([]);
        setSummary(null);
      }
    } catch (e: any) {
      setError(e?.message || 'Gagal membaca data tick tersimpan.');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setTf(defaultTimeframe);
    setAccountMode(defaultAccountMode);
    setBalanceIdr(Math.max(10_000, Math.round(defaultBalanceIdr)));
    setBalanceUsd(Math.max(1, defaultBalanceUsd));
    setStrategyType(defaultStrategyType);
    setSessionNameEdited(false);
    setCreateSession(true);
    void loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || sessionNameEdited) return;
    const sym = selectedSym || defaultSymbol || 'BTCUSDc';
    setSessionName(`${strategyLabel(strategyType)} • ${sym} ${tf}`);
  }, [open, sessionNameEdited, selectedSym, defaultSymbol, tf, strategyType]);

  const reloadReplayData = async (sym: string, targetTf: LiveReplayTimeframe, preserveStart = false) => {
    setLoadingData(true);
    setError(null);
    try {
      const r = await apiFetch(
        apiUrl(`/live-quotes/history/replay?symbol=${encodeURIComponent(sym)}&timeframe=${targetTf}`),
      );
      const json = await r.json();
      if (!json?.ok || !json.found) {
        setBars([]);
        setTicks([]);
        setSummary(null);
        return;
      }
      const nextBars: LiveReplayBar[] = Array.isArray(json.bars) ? json.bars : [];
      const nextTicks: LiveReplayTick[] = Array.isArray(json.ticks) ? json.ticks : [];
      const nextSum: LiveHistorySummary | null = json.summary || null;
      setBars(nextBars);
      setTicks(nextTicks);
      setSummary(nextSum);
      const preferredMode: LiveReplayMode = nextTicks.length >= 20 ? 'tick' : 'bar';
      setMode((prev) => {
        if (prev === 'tick' && nextTicks.length < 2) return 'bar';
        if (prev === 'bar' && nextBars.length < 2 && nextTicks.length >= 2) return 'tick';
        return prev === 'tick' || prev === 'bar' ? prev : preferredMode;
      });
      if (!preserveStart) {
        const totalLen = preferredMode === 'tick' ? nextTicks.length : nextBars.length;
        setStartIdx(Math.max(0, totalLen > 100 ? totalLen - 100 : Math.floor(totalLen * 0.5)));
      }
    } catch (e: any) {
      setError(e?.message || 'Gagal memuat riwayat replay.');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (!open || !selectedSym) return;
    setPullProgress(null);
    setAllPullProgress([]);
    void reloadReplayData(selectedSym, tf, false);
    // Check if a download is already running in background for this symbol
    void apiFetch(apiUrl(`/live-quotes/history/status?symbol=${encodeURIComponent(selectedSym)}&timeframe=${tf}&all=1`))
      .then((r) => r.json())
      .then((json) => {
        if (Array.isArray(json?.allProgress)) setAllPullProgress(json.allProgress);
        if (json?.progress && (json.progress.state === 'queued' || json.progress.state === 'downloading')) {
          setPullProgress(json.progress);
        }
      })
      .catch(() => {});
    setTickProgress(null);
    void apiFetch(apiUrl(`/live-quotes/ticks/status?symbol=${encodeURIComponent(selectedSym)}`))
      .then((r) => r.json())
      .then((json) => {
        if (json?.progress && (json.progress.state === 'queued' || json.progress.state === 'downloading')) {
          setTickProgress(json.progress);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedSym, tf]);

  // Poll deep download progress when user triggers broker history download
  useEffect(() => {
    if (!open || !selectedSym || !pullProgress) return;
    const anyActive =
      pullProgress.state === 'queued' ||
      pullProgress.state === 'downloading' ||
      allPullProgress.some((p) => p.state === 'queued' || p.state === 'downloading');
    if (!anyActive) return;
    let lastCount = pullProgress.loadedBars;
    const timer = setInterval(() => {
      void apiFetch(
        apiUrl(`/live-quotes/history/status?symbol=${encodeURIComponent(selectedSym)}&timeframe=${tf}&all=1`),
      )
        .then((r) => r.json())
        .then((json) => {
          const allList: HistoryProgressSnapshot[] = Array.isArray(json?.allProgress) ? json.allProgress : [];
          if (allList.length > 0) setAllPullProgress(allList);
          const p: HistoryProgressSnapshot | undefined =
            allList.find((x) => x.state === 'downloading') ||
            json?.progress ||
            allList.find((x) => x.state === 'queued');
          if (!p) return;
          setPullProgress(p);
          if (p.state === 'complete' || Number(p.loadedBars || 0) >= lastCount + 500) {
            lastCount = Number(p.loadedBars || 0);
            void reloadReplayData(selectedSym, tf, true);
          }
        })
        .catch(() => {});
    }, 900);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedSym, tf, pullProgress?.state, allPullProgress.length]);

  // Poll real historical tick download progress (CopyTicksRange)
  useEffect(() => {
    if (!open || !selectedSym || !tickProgress) return;
    if (tickProgress.state !== 'queued' && tickProgress.state !== 'downloading') return;
    let lastCount = tickProgress.loadedTicks;
    const timer = setInterval(() => {
      void apiFetch(apiUrl(`/live-quotes/ticks/status?symbol=${encodeURIComponent(selectedSym)}`))
        .then((r) => r.json())
        .then((json) => {
          const p = json?.progress;
          if (!p) return;
          setTickProgress(p);
          if (p.state === 'complete' || Number(p.loadedTicks || 0) >= lastCount + 1500) {
            lastCount = Number(p.loadedTicks || 0);
            void reloadReplayData(selectedSym, tf, true);
          }
        })
        .catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedSym, tf, tickProgress?.state]);

  const handlePullTicks = async () => {
    if (!selectedSym) return;
    setTickPulling(true);
    setError(null);
    try {
      const res = await apiFetch(apiUrl('/live-quotes/ticks/pull'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: selectedSym, days: tickDays }),
      });
      const json = await res.json();
      if (json?.progress) setTickProgress(json.progress);
    } catch (e: any) {
      setError(e?.message || 'Gagal meminta download tick historis MT5.');
    } finally {
      setTickPulling(false);
    }
  };

  const handlePullHistory = async (allTimeframes: boolean) => {
    if (!selectedSym) return;
    setPulling(true);
    setError(null);
    try {
      const res = await apiFetch(apiUrl('/live-quotes/history/pull'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: selectedSym, timeframe: tf, allTimeframes }),
      });
      const json = await res.json();
      const progList: HistoryProgressSnapshot[] = Array.isArray(json?.progress) ? json.progress : [];
      if (allTimeframes && progList.length > 0) {
        setAllPullProgress(progList);
      } else if (progList.length > 0) {
        setAllPullProgress(progList);
      }
      const first = progList.find((p) => p.timeframe === tf) || progList[0] || null;
      setPullProgress(
        first || {
          symbol: selectedSym,
          timeframe: tf,
          state: 'queued',
          loadedBars: bars.length,
          targetBars: 10000000,
          startedAt: Date.now(),
          startBars: bars.length,
          updatedAt: Date.now(),
        },
      );
    } catch (e: any) {
      setError(e?.message || 'Gagal meminta download riwayat broker.');
    } finally {
      setPulling(false);
    }
  };

  const totalCount = mode === 'tick' ? ticks.length : bars.length;
  const clampedStart = Math.max(0, Math.min(Math.max(0, totalCount - 2), startIdx));

  const startInfo = useMemo(() => {
    if (mode === 'tick' && ticks[clampedStart]) {
      const t = ticks[clampedStart];
      return {
        label: fmtTs(t.timeMs, true),
        price: `Bid ${t.bid.toFixed(summary?.digits ?? 2)} / Ask ${t.ask.toFixed(summary?.digits ?? 2)}`,
      };
    }
    if (mode === 'bar' && bars[clampedStart]) {
      const b = bars[clampedStart];
      return {
        label: fmtTs(b.time * 1000, false),
        price: `Close ${b.close.toFixed(summary?.digits ?? 2)}`,
      };
    }
    return { label: '—', price: '—' };
  }, [mode, ticks, bars, clampedStart, summary?.digits]);

  const endInfo = useMemo(() => {
    if (mode === 'tick' && ticks.length > 0) {
      const t = ticks[ticks.length - 1];
      return fmtTs(t.timeMs, true);
    }
    if (mode === 'bar' && bars.length > 0) {
      const b = bars[bars.length - 1];
      return fmtTs(b.time * 1000, false);
    }
    return '—';
  }, [mode, ticks, bars]);

  const canStart =
    Boolean(summary) &&
    ((mode === 'tick' && ticks.length >= 2) || (mode === 'bar' && bars.length >= 2));

  const setPreset = (target: number) => {
    setStartIdx(Math.max(0, Math.min(Math.max(0, totalCount - 2), target)));
  };

  const isHitMt5MaxBars = bars.length >= 99_500 && summary?.source === 'mt5';

  const handleLaunch = () => {
    if (!canStart || !summary) return;
    const cleanIdr = Math.max(1_000, Number(balanceIdr) || 100_000);
    const cleanUsd = Math.max(1, Number(balanceUsd) || 100);
    const cleanName = sessionName.trim() || `${strategyLabel(strategyType)} • ${summary.symbol} ${tf}`;
    onStartBacktest({
      symbol: summary.symbol,
      timeframe: tf,
      mode,
      source: summary.source,
      digits: summary.digits,
      pointSize: summary.pointSize,
      contractSize: summary.contractSize,
      spreadPoints: summary.spreadPoints,
      bars,
      ticks,
      startIndex: clampedStart,
      sessionSetup: {
        createSession,
        name: cleanName,
        accountMode,
        initialBalanceIdr: cleanIdr,
        initialBalanceUsd: cleanUsd,
        strategyType,
      },
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="live-backtest-backdrop"
          variants={BACKDROP_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            key="live-backtest-dialog"
            variants={MODAL_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            role="dialog"
            aria-modal="true"
            aria-labelledby="live-backtest-title"
            className="w-full max-w-xl max-h-[92dvh] flex flex-col bg-white border-2 border-[#121212] shadow-[6px_6px_0px_0px_#121212] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
        {/* Header */}
        <div className="px-3.5 py-2.5 bg-[#121212] text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-[#FFD000] shrink-0" />
            <h2 id="live-backtest-title" className="font-mono text-xs font-black uppercase truncate">
              Simulasi MT5 Live (Grid / Pola N / Tick Real)
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadList()}
              disabled={loadingList}
              title="Refresh cakupan tick"
              className="p-1 bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal backtest live"
              className="p-1 bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 text-xs">
          {/* Isolation badge + Role clarity + 1-click link to unified Chart Replay */}
          <div className="p-2 bg-[#E7F9F0] border border-[#059669] text-[#065F46] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[10.5px] font-bold">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
              <span>
                Mode <strong>Simulasi MT5</strong> berjalan terisolasi (tidak mengubah saldo Live Journal). Untuk backtest histori panjang (2016–Live), pakai <strong>Chart Replay</strong>.
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={`/backtest?symbol=${encodeURIComponent(selectedSym || defaultSymbol || 'XAUUSDc')}&timeframe=${encodeURIComponent(tf)}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#1040C0] hover:bg-[#0D3399] text-white border border-[#121212] text-[9.5px] font-mono font-black uppercase whitespace-nowrap"
              >
                <span>Chart Replay</span>
                <ArrowRight className="w-3 h-3 shrink-0" />
              </a>
              <a
                href={`/market-data?symbol=${encodeURIComponent(selectedSym || defaultSymbol || 'XAUUSDc')}`}
                className="inline-flex items-center px-2 py-1 bg-white hover:bg-[#FFFDEB] text-[#121212] border border-[#121212] text-[9.5px] font-mono font-black uppercase whitespace-nowrap"
              >
                Arsip
              </a>
            </div>
          </div>

          {error && (
            <div className="p-2 bg-[#FDECEC] border border-[#DC2626] text-[#DC2626] text-[11px] font-bold">
              {error}
            </div>
          )}

          {loadingList && items.length === 0 ? (
            <div className="py-8 text-center font-mono text-[11px] text-[#525252]">
              Memeriksa riwayat tick &amp; bar tersimpan...
            </div>
          ) : items.length === 0 ? (
            <div className="p-4 bg-[#FAF9F5] border-2 border-[#121212] space-y-3">
              <div className="flex items-center gap-2 font-black text-xs uppercase">
                <Database className="w-4 h-4 text-[#D97706]" />
                <span>Belum Ada Tick / Bar Live Tersimpan</span>
              </div>
              <p className="text-[11px] text-[#404040] leading-relaxed">
                Sekarang perekaman otomatis aktif (tersimpan di disk &amp; tahan restart). Begitu <strong>MT5 EA</strong> atau <strong>Test Feed</strong> jalan, kamu langsung bisa melihat rentang tick persisnya dan mem-backtest dari titik mana pun.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartSimulator();
                  }}
                  className="py-2 px-3 bg-[#FFD000] hover:bg-[#F59E0B] text-[#121212] border-2 border-[#121212] font-black text-[11px] uppercase cursor-pointer"
                >
                  Mulai Test Feed &amp; Rekam
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenParquetReplay();
                  }}
                  className="py-2 px-3 bg-[#1040C0] hover:bg-[#0D3399] text-white border-2 border-[#121212] font-black text-[11px] uppercase flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span>Dukascopy 1 Thn</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Recorded Symbol Picker */}
              <div className="space-y-1">
                <div className="text-[10px] font-mono font-black uppercase text-[#525252]">
                  1. Pilih Pair Tersimpan ({items.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {items.map((item) => {
                    const active = item.symbol === selectedSym;
                    return (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => setSelectedSym(item.symbol)}
                        className={`px-2 py-1 border-2 border-[#121212] font-mono text-[10.5px] font-black flex items-center gap-1.5 cursor-pointer ${
                          active ? 'bg-[#121212] text-white' : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
                        }`}
                      >
                        <Radio className={`w-3 h-3 ${item.connected ? 'text-[#10B981]' : 'text-[#A3A3A3]'}`} />
                        <span>{item.symbol}</span>
                        <span
                          className={`text-[8.5px] px-1 border ${
                            item.source === 'mt5'
                              ? 'bg-[#E7F9F0] text-[#059669] border-[#059669]'
                              : 'bg-[#FEF3C7] text-[#B45309] border-[#B45309]'
                          }`}
                        >
                          {item.source === 'mt5' ? 'MT5' : 'SIM'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Exact Coverage Summary */}
              {summary && (
                <div className="bg-[#FAF9F5] border-2 border-[#121212] p-2.5 space-y-2 font-mono">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase text-[#525252] flex items-center gap-1">
                      <Activity className="w-3.5 h-3.5 text-[#1040C0]" />
                      <span>Cakupan Data Tercatat ({summary.symbol})</span>
                    </span>
                    <span className={`text-[9px] font-black px-1.5 py-0.5 border ${summary.connected ? 'bg-[#E7F9F0] text-[#059669] border-[#059669]' : 'bg-[#F3F4F6] text-[#525252] border-[#A3A3A3]'}`}>
                      {summary.connected ? 'LIVE STREAMING' : 'TERSISA DI DISK'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10.5px]">
                    <div className="bg-white border border-[#121212] p-2 space-y-0.5">
                      <div className="text-[9px] font-black uppercase text-[#1040C0]">Candle ({tf})</div>
                      <div className="font-black text-sm">{loadingData ? '...' : `${bars.length.toLocaleString()} bar`}</div>
                      <div className="text-[9.5px] text-[#525252]">
                        {bars.length > 0 ? `${fmtTs(bars[0].time * 1000, false)} → ${fmtTs(bars[bars.length - 1].time * 1000, false)}` : 'Belum ada bar'}
                      </div>
                    </div>
                    <div className="bg-white border border-[#121212] p-2 space-y-0.5">
                      <div className="text-[9px] font-black uppercase text-[#059669]">Tick Real (Bid / Ask)</div>
                      <div className="font-black text-sm">{loadingData ? '...' : `${ticks.length.toLocaleString()} tick`}</div>
                      <div className="text-[9.5px] text-[#525252]">
                        {ticks.length > 0 ? `${fmtTs(ticks[0].timeMs, true)} → ${fmtTs(ticks[ticks.length - 1].timeMs, true)}` : 'Belum ada tick terekam'}
                      </div>
                    </div>
                  </div>

                  {/* Pull Full Broker History Controls & Progress */}
                  <div className="pt-1 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={pulling || pullProgress?.state === 'queued' || pullProgress?.state === 'downloading'}
                      onClick={() => void handlePullHistory(false)}
                      className="px-2.5 py-1 bg-[#1040C0] hover:bg-[#0D3399] disabled:opacity-50 text-white border border-[#121212] text-[10px] font-black uppercase inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Unduh Semua {tf} (Broker)</span>
                    </button>
                    <button
                      type="button"
                      disabled={pulling || pullProgress?.state === 'queued' || pullProgress?.state === 'downloading'}
                      onClick={() => void handlePullHistory(true)}
                      className="px-2.5 py-1 bg-white hover:bg-[#FFFDEB] disabled:opacity-50 text-[#121212] border border-[#121212] text-[10px] font-black uppercase cursor-pointer"
                    >
                      Unduh Semua TF
                    </button>
                    <div className="inline-flex items-center gap-1 border border-[#059669] bg-[#E7F9F0] p-0.5">
                      <select
                        value={tickDays}
                        onChange={(e) => setTickDays(Number(e.target.value))}
                        aria-label="Rentang hari tick historis"
                        className="bg-white border border-[#059669]/50 text-[9.5px] font-black px-1 py-0.5 text-[#065F46] cursor-pointer"
                      >
                        <option value={0}>Maks (Semua)</option>
                        <option value={3}>3 Hari</option>
                        <option value={7}>7 Hari</option>
                        <option value={14}>14 Hari</option>
                        <option value={30}>30 Hari</option>
                        <option value={90}>90 Hari</option>
                        <option value={365}>365 Hari</option>
                      </select>
                      <button
                        type="button"
                        disabled={tickPulling || tickProgress?.state === 'queued' || tickProgress?.state === 'downloading'}
                        onClick={() => void handlePullTicks()}
                        className="px-2 py-0.5 bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white text-[9.5px] font-black uppercase inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>Unduh Tick Real</span>
                      </button>
                    </div>
                  </div>

                      {isHitMt5MaxBars && (
                        <div className="p-2 bg-[#FFFBEB] border border-[#D97706] text-[#92400E] text-[9.5px] font-bold flex items-start gap-1.5 leading-snug">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#D97706]" />
                          <span>
                            Tersimpan <strong>{bars.length.toLocaleString()} bar</strong> dari MT5 (mulai{' '}
                            <strong>{bars.length > 0 ? fmtTs(bars[0].time * 1000, false) : '—'}</strong>). Jika <em>Max bars in chart</em> di MT5 sudah <strong>Unlimited</strong>, berarti batasnya berasal dari cache/server akun MT5 ini — gunakan <strong>Parquet Archive</strong> di menu <strong>Market Data</strong> untuk histori bertahun-tahun penuh.
                          </span>
                        </div>
                      )}

                      {tickProgress && tickProgress.state !== 'idle' && (
                    <div
                      className={`p-2 border-2 text-[9.5px] font-mono space-y-0.5 ${
                        tickProgress.state === 'complete'
                          ? 'bg-[#E7F9F0] border-[#059669] text-[#065F46]'
                          : 'bg-[#FFFDEB] border-[#D97706] text-[#92400E]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-black uppercase">
                        <span>
                          Tick Real ({tickProgress.targetDays === 0 ? 'Maks' : `${tickProgress.targetDays}h`}) • {tickProgress.state === 'complete' ? 'Selesai' : tickProgress.state === 'downloading' ? 'Mengunduh...' : 'Antre EA v3.10'}
                        </span>
                        <span className="tabular-nums">{tickProgress.loadedTicks.toLocaleString()} tick</span>
                      </div>
                      <div className="text-[9px] flex flex-wrap items-center justify-between gap-1">
                        <span>
                          {tickProgress.oldestTimeMs ? `${fmtTs(tickProgress.oldestTimeMs, true)} → ${fmtTs(tickProgress.newestTimeMs, true)}` : 'Menunggu chunk CopyTicksRange...'}
                        </span>
                        {tickProgress.ticksPerSec ? <span>{tickProgress.ticksPerSec.toLocaleString()}/dtk</span> : null}
                      </div>
                      {tickProgress.state === 'queued' && tickProgress.startedAt && Date.now() - tickProgress.startedAt >= 8000 && (
                        <div className="text-[9px] text-[#B45309] font-bold">
                          Pastikan <code>ReplayFX_RealTradeHub.mq5 v3.10</code> (atau <code>LiveQuoteFeed v2.12</code>) sudah di-compile (F7) &amp; aktif di chart MT5.
                        </div>
                      )}
                    </div>
                  )}

                  {pullProgress && (pullProgress.state === 'queued' || pullProgress.state === 'downloading' || pullProgress.state === 'complete') && (
                    <DownloadProgressCard
                      symbol={selectedSym}
                      active={pullProgress}
                      allTimeframes={allPullProgress}
                      variant="modal"
                      onRetry={() => void handlePullHistory(allPullProgress.length > 1)}
                      onDismiss={() => {
                        setPullProgress(null);
                        setAllPullProgress([]);
                      }}
                    />
                  )}
                </div>
              )}

              {/* Timeframe + Replay Mode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <div className="text-[10px] font-mono font-black uppercase text-[#525252]">2. Timeframe Chart</div>
                  <div className="flex flex-wrap gap-0.5 bg-[#F0F0F0] p-0.5 border border-[#121212]">
                    {TIMEFRAMES.map((t) => {
                      const cnt = summary?.barsByTf?.[t]?.count ?? 0;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTf(t)}
                          className={`px-1.5 py-1 text-[10px] font-mono font-bold cursor-pointer ${
                            tf === t ? 'bg-[#121212] text-white' : cnt > 0 ? 'text-[#121212] hover:bg-white' : 'text-[#A3A3A3]'
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] font-mono font-black uppercase text-[#525252]">3. Mode Eksekusi Replay</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={bars.length < 2}
                      onClick={() => {
                        setMode('bar');
                        setStartIdx(Math.max(0, bars.length > 60 ? bars.length - 60 : Math.floor(bars.length * 0.5)));
                      }}
                      className={`py-1.5 px-2 border-2 border-[#121212] font-mono text-[10px] font-black uppercase disabled:opacity-40 cursor-pointer ${
                        mode === 'bar' ? 'bg-[#1040C0] text-white' : 'bg-white text-[#121212]'
                      }`}
                    >
                      Candle ({bars.length})
                    </button>
                    <button
                      type="button"
                      disabled={ticks.length < 2}
                      onClick={() => {
                        setMode('tick');
                        setStartIdx(Math.max(0, ticks.length > 200 ? ticks.length - 200 : 0));
                      }}
                      className={`py-1.5 px-2 border-2 border-[#121212] font-mono text-[10px] font-black uppercase disabled:opacity-40 cursor-pointer ${
                        mode === 'tick' ? 'bg-[#059669] text-white' : 'bg-white text-[#121212]'
                      }`}
                    >
                      Tick ({ticks.length})
                    </button>
                  </div>
                </div>
              </div>

              {/* Start Point Scrubber */}
              {totalCount >= 2 && (
                <div className="bg-white border-2 border-[#121212] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-black uppercase">
                    <span className="flex items-center gap-1 text-[#121212]">
                      <Clock className="w-3.5 h-3.5 text-[#1040C0]" />
                      <span>4. Pilih Titik Awal</span>
                    </span>
                    <span className="text-[#1040C0]">
                      #{clampedStart + 1} / {totalCount}
                    </span>
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, totalCount - 2)}
                    value={clampedStart}
                    onChange={(e) => setStartIdx(Number(e.target.value))}
                    className="w-full accent-[#1040C0] cursor-pointer"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono">
                    <span className="font-bold text-[#121212]">{startInfo.label}</span>
                    <span className="text-[#525252]">{startInfo.price}</span>
                  </div>
                  <div className="text-[9.5px] font-mono text-[#525252]">
                    Akan di-replay <strong>{(totalCount - 1 - clampedStart).toLocaleString()}</strong> {mode === 'tick' ? 'tick' : 'bar'} sampai ujung terbaru: <strong>{endInfo}</strong>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    <button type="button" onClick={() => setPreset(0)} className="px-2 py-0.5 border border-[#121212] bg-[#F4F4F0] hover:bg-[#FFFDEB] font-mono text-[9.5px] font-bold cursor-pointer">
                      Awal
                    </button>
                    <button type="button" onClick={() => setPreset(Math.floor(totalCount * 0.25))} className="px-2 py-0.5 border border-[#121212] bg-[#F4F4F0] hover:bg-[#FFFDEB] font-mono text-[9.5px] font-bold cursor-pointer">
                      25%
                    </button>
                    <button type="button" onClick={() => setPreset(Math.floor(totalCount * 0.5))} className="px-2 py-0.5 border border-[#121212] bg-[#F4F4F0] hover:bg-[#FFFDEB] font-mono text-[9.5px] font-bold cursor-pointer">
                      50%
                    </button>
                    <button type="button" onClick={() => setPreset(totalCount - 100)} className="px-2 py-0.5 border border-[#121212] bg-[#F4F4F0] hover:bg-[#FFFDEB] font-mono text-[9.5px] font-bold cursor-pointer">
                      100 Terakhir
                    </button>
                    <button type="button" onClick={() => setPreset(totalCount - 30)} className="px-2 py-0.5 border border-[#121212] bg-[#F4F4F0] hover:bg-[#FFFDEB] font-mono text-[9.5px] font-bold cursor-pointer">
                      30 Terakhir
                    </button>
                  </div>
                </div>
              )}

              {/* Session Setup (Isolated balance + Dashboard link) */}
              {summary && (
                <div className="bg-[#FAF9F5] border-2 border-[#121212] p-2.5 space-y-2.5 font-mono">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase text-[#121212] flex items-center gap-1">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#059669]" />
                      <span>5. Setup Sesi Backtest (Terisolasi)</span>
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-[9.5px] font-bold text-[#065F46] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={createSession}
                        onChange={(e) => setCreateSession(e.target.checked)}
                        className="accent-[#059669] w-3.5 h-3.5"
                      />
                      <span>Buat sesi di Dashboard</span>
                    </label>
                  </div>

                  {/* Session Name */}
                  <div className="space-y-1">
                    <label htmlFor="bt-session-name" className="block text-[9.5px] font-black uppercase text-[#525252]">
                      Nama Sesi
                    </label>
                    <input
                      id="bt-session-name"
                      type="text"
                      value={sessionName}
                      onChange={(e) => {
                        setSessionNameEdited(true);
                        setSessionName(e.target.value);
                      }}
                      placeholder={`${strategyLabel(strategyType)} • ${summary.symbol} ${tf}`}
                      className="w-full px-2 py-1.5 bg-white border-2 border-[#121212] text-[11px] font-bold text-[#121212] focus:outline-none focus:border-[#1040C0]"
                    />
                  </div>

                  {/* Account Mode + Strategy */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div className="text-[9.5px] font-black uppercase text-[#525252]">Tipe Akun Simulasi</div>
                      <div className="grid grid-cols-3 gap-1">
                        {([
                          { id: 'EXNESS_IDC', label: 'IDC' },
                          { id: 'EXNESS_USC', label: 'USC' },
                          { id: 'STANDARD_USD', label: 'USD' },
                        ] as const).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setAccountMode(opt.id);
                              if (opt.id === 'STANDARD_USD' && balanceUsd < 500) setBalanceUsd(1000);
                              if (opt.id === 'EXNESS_USC' && balanceUsd > 500) setBalanceUsd(100);
                            }}
                            className={`py-1 px-1.5 border border-[#121212] text-[10px] font-black cursor-pointer ${
                              accountMode === opt.id ? 'bg-[#121212] text-white' : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[9.5px] font-black uppercase text-[#525252]">Strategi Awal</div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                        {([
                          { id: 'MANUAL', label: 'Manual' },
                          { id: 'GRID', label: 'Grid' },
                          { id: 'POLA_N', label: 'Pola N' },
                          { id: 'TIMED', label: '04→16' },
                        ] as const).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setStrategyType(opt.id)}
                            className={`py-1 px-1.5 border border-[#121212] text-[10px] font-black cursor-pointer ${
                              strategyType === opt.id ? 'bg-[#1040C0] text-white' : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Starting Balance */}
                  {accountMode === 'EXNESS_IDC' ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="bt-session-bal-idr" className="text-[9.5px] font-black uppercase text-[#525252]">
                          Saldo Awal (Rupiah)
                        </label>
                        <span className="text-[10px] font-black text-[#059669]">
                          = {((Math.max(0, Number(balanceIdr) || 0)) * defaultIdcPerIdr).toLocaleString('id-ID')} IDC
                        </span>
                      </div>
                      <input
                        id="bt-session-bal-idr"
                        type="number"
                        min={1000}
                        step={10000}
                        value={balanceIdr}
                        onChange={(e) => setBalanceIdr(Number(e.target.value))}
                        className="w-full px-2 py-1.5 bg-white border-2 border-[#121212] text-[11px] font-black text-[#121212] focus:outline-none focus:border-[#059669]"
                      />
                      <div className="flex flex-wrap gap-1">
                        {[50_000, 100_000, 500_000, 1_000_000].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setBalanceIdr(v)}
                            className={`px-2 py-0.5 border border-[#121212] text-[9.5px] font-bold cursor-pointer ${
                              balanceIdr === v ? 'bg-[#FFD000] text-[#121212]' : 'bg-white hover:bg-[#FFFDEB]'
                            }`}
                          >
                            Rp {v >= 1_000_000 ? `${v / 1_000_000}jt` : `${v / 1000}rb`}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="bt-session-bal-usd" className="text-[9.5px] font-black uppercase text-[#525252]">
                          Saldo Awal (USD)
                        </label>
                        {accountMode === 'EXNESS_USC' ? (
                          <span className="text-[10px] font-black text-[#059669]">
                            = {((Math.max(0, Number(balanceUsd) || 0)) * 100).toLocaleString('en-US')} USC
                          </span>
                        ) : (
                          <span className="text-[10px] font-black text-[#1040C0]">
                            = ${(Math.max(0, Number(balanceUsd) || 0)).toLocaleString('en-US')} USD
                          </span>
                        )}
                      </div>
                      <input
                        id="bt-session-bal-usd"
                        type="number"
                        min={1}
                        step={accountMode === 'EXNESS_USC' ? 10 : 100}
                        value={balanceUsd}
                        onChange={(e) => setBalanceUsd(Number(e.target.value))}
                        className="w-full px-2 py-1.5 bg-white border-2 border-[#121212] text-[11px] font-black text-[#121212] focus:outline-none focus:border-[#059669]"
                      />
                      <div className="flex flex-wrap gap-1">
                        {(accountMode === 'EXNESS_USC' ? [10, 50, 100, 500] : [500, 1000, 5000, 10000]).map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setBalanceUsd(v)}
                            className={`px-2 py-0.5 border border-[#121212] text-[9.5px] font-bold cursor-pointer ${
                              balanceUsd === v ? 'bg-[#FFD000] text-[#121212]' : 'bg-white hover:bg-[#FFFDEB]'
                            }`}
                          >
                            ${v.toLocaleString('en-US')}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="text-[9.5px] text-[#525252] leading-snug">
                    {createSession
                      ? 'Sesi langsung terdaftar di Dashboard & halaman Sessions — bisa dilanjutkan kapan saja via "Lanjut Backtest".'
                      : 'Berjalan sementara tanpa membuat sesi baru (bisa disimpan manual lewat tombol "Simpan Dash").'}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-3.5 py-2.5 bg-[#FAF9F5] border-t-2 border-[#121212] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 bg-white border-2 border-[#121212] font-mono text-[11px] font-black uppercase cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!canStart || loadingData}
            onClick={handleLaunch}
            className="flex-1 sm:flex-none px-4 py-2 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-300 disabled:text-slate-500 text-white border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:shadow-none font-mono text-[11px] font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Mulai Backtest</span>
          </button>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
