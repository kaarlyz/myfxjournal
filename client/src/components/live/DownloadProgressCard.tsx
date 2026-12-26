import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Loader2, RefreshCw, X, AlertTriangle } from 'lucide-react';

export interface HistoryProgressSnapshot {
  symbol?: string;
  timeframe: string;
  state: 'idle' | 'queued' | 'downloading' | 'complete';
  loadedBars: number;
  targetBars: number;
  brokerTotalBars?: number | null;
  oldestTime?: number | null;
  newestTime?: number | null;
  startedAt?: number | null;
  startBars?: number;
  lastChunkBars?: number;
  chunksReceived?: number;
  barsPerSec?: number;
  etaSeconds?: number | null;
  updatedAt?: number;
}

export function fmtDurationSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}d`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem > 0 ? `${m}m ${rem}d` : `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}j ${m % 60}m`;
}

export function fmtShortDate(unixSec: number | null | undefined): string {
  if (!unixSec || !Number.isFinite(unixSec) || unixSec <= 0) return '—';
  const d = new Date(unixSec * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function fmtBarsRate(rate: number | undefined): string {
  if (!rate || !Number.isFinite(rate) || rate <= 0) return '—';
  if (rate >= 1000) return `${(rate / 1000).toFixed(1)}k/dtk`;
  return `${Math.round(rate)}/dtk`;
}

interface DownloadProgressCardProps {
  symbol: string;
  active: HistoryProgressSnapshot;
  allTimeframes?: HistoryProgressSnapshot[];
  variant?: 'modal' | 'floating';
  onRetry?: () => void;
  onDismiss?: () => void;
}

function pctLabel(isComplete: boolean, isUnlimitedTarget: boolean, pct: number): string {
  if (isComplete) return '100%';
  if (isUnlimitedTarget) return 'MAX';
  return `${pct}%`;
}

export const DownloadProgressCard: React.FC<DownloadProgressCardProps> = ({
  symbol,
  active,
  allTimeframes = [],
  variant = 'modal',
  onRetry,
  onDismiss,
}) => {
  const [now, setNow] = useState<number>(() => Date.now());
  // If multiple TFs are queued/downloading, focus the header on the active or next pending TF instead of staying green on an already-finished TF
  const visibleQueue = allTimeframes.filter(
    (p) => p.state === 'queued' || p.state === 'downloading' || p.state === 'complete',
  );
  const doneCount = visibleQueue.filter((p) => p.state === 'complete').length;
  const focus =
    visibleQueue.find((p) => p.state === 'downloading') ||
    visibleQueue.find((p) => p.state === 'queued') ||
    active;

  const isActive = focus.state === 'queued' || focus.state === 'downloading';

  useEffect(() => {
    if (!isActive) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [isActive]);

  const hasKnownBrokerTotal = Boolean(focus.brokerTotalBars && focus.brokerTotalBars > 0);
  const isUnlimitedTarget = !hasKnownBrokerTotal && focus.targetBars >= 1_000_000;
  const effectiveTarget =
    hasKnownBrokerTotal && focus.brokerTotalBars! < focus.targetBars
      ? focus.brokerTotalBars!
      : Math.max(focus.loadedBars, focus.targetBars || 1);

  const pct =
    focus.state === 'complete'
      ? 100
      : isUnlimitedTarget
        ? 0
        : Math.max(0, Math.min(99, Math.round((focus.loadedBars / Math.max(1, effectiveTarget)) * 100)));

  const barWidth =
    focus.state === 'complete'
      ? 100
      : isUnlimitedTarget
        ? focus.state === 'downloading' ? 65 : 20
        : Math.max(focus.state === 'queued' ? 6 : 4, pct);
  const elapsedSec = focus.startedAt ? Math.max(0, (now - focus.startedAt) / 1000) : 0;
  const idleSinceUpdateSec = focus.updatedAt ? Math.max(0, (now - focus.updatedAt) / 1000) : elapsedSec;
  const gained = focus.startBars !== undefined ? Math.max(0, focus.loadedBars - focus.startBars) : 0;

  const isStalledQueued = focus.state === 'queued' && elapsedSec >= 8;
  const isStalledChunk = focus.state === 'downloading' && idleSinceUpdateSec >= 12;
  const isEaCapped =
    focus.state === 'complete' &&
    Boolean(focus.brokerTotalBars && focus.brokerTotalBars > focus.loadedBars + 50);

  const isFloating = variant === 'floating';
  const isComplete = focus.state === 'complete';

  return (
    <div
      className={`${
        isFloating
          ? isComplete
            ? 'bg-[#064E3B]/95 text-white border-2 border-[#34D399] shadow-[3px_3px_0px_0px_#121212] w-[min(360px,calc(100vw-24px))]'
            : 'bg-[#121212]/95 text-white border-2 border-[#FFD000] shadow-[3px_3px_0px_0px_#121212] w-[min(360px,calc(100vw-24px))]'
          : isComplete
            ? 'bg-[#E7F9F0] text-[#065F46] border-2 border-[#059669]'
            : 'bg-[#EBF2FF] text-[#1E3A8A] border-2 border-[#1040C0]'
      } p-2.5 font-mono text-[10px] space-y-1.5`}
    >
      {/* Top Row: Status + % + Dismiss */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 font-black">
          {isComplete ? (
            <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${isFloating ? 'text-[#34D399]' : 'text-[#059669]'}`} />
          ) : (
            <Loader2 className={`w-3.5 h-3.5 shrink-0 animate-spin ${isFloating ? 'text-[#FFD000]' : 'text-[#1040C0]'}`} />
          )}
          <span className="truncate uppercase">
            {isComplete
              ? `Selesai • ${symbol} ${focus.timeframe}${visibleQueue.length > 1 ? ` (${doneCount}/${visibleQueue.length} TF)` : ''}`
              : focus.state === 'downloading'
                ? `Mengunduh ${symbol} ${focus.timeframe}${visibleQueue.length > 1 ? ` (${doneCount}/${visibleQueue.length} TF)` : ''}`
                : `Antre • ${symbol} ${focus.timeframe}${visibleQueue.length > 1 ? ` (${doneCount}/${visibleQueue.length} TF)` : ''}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`px-1.5 py-0.5 text-[9.5px] font-black tabular-nums ${
              isFloating
                ? isComplete
                  ? 'bg-[#34D399] text-[#064E3B]'
                  : 'bg-[#FFD000] text-[#121212]'
                : isComplete
                  ? 'bg-[#059669] text-white'
                  : 'bg-[#1040C0] text-white'
            }`}
          >
            {pctLabel(isComplete, isUnlimitedTarget, pct)}
          </span>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Tutup status unduhan"
              className={`p-0.5 cursor-pointer ${
                isFloating ? 'hover:bg-white/15 text-white/80' : 'hover:bg-black/10 text-current'
              }`}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div
        className={`w-full h-2 overflow-hidden border ${
          isFloating
            ? isComplete
              ? 'bg-white/15 border-[#34D399]'
              : 'bg-white/15 border-[#FFD000]'
            : isComplete
              ? 'bg-white border-[#059669]'
              : 'bg-white border-[#1040C0]'
        }`}
      >
        <div
          className={`h-full transition-all duration-300 ${
            isFloating
              ? isComplete
                ? 'bg-[#34D399]'
                : 'bg-[#FFD000]'
              : isComplete
                ? 'bg-[#059669]'
                : 'bg-[#1040C0]'
          } ${focus.state === 'queued' || (isUnlimitedTarget && !isComplete) ? 'animate-pulse' : ''}`}
          style={{ width: `${barWidth}%` }}
        />
      </div>

      {/* Bar Count + Speed / ETA / Elapsed */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[9.5px] tabular-nums">
        <span className="font-bold">
          {focus.loadedBars.toLocaleString()}
          {!isComplete && !isUnlimitedTarget ? ` / ${effectiveTarget.toLocaleString()}` : ''} bar
          {!isComplete && isUnlimitedTarget && <span className="opacity-75"> (tarik maks broker)</span>}
          {gained > 0 && (
            <span className={isFloating ? 'text-[#6EE7B7]' : 'text-[#059669]'}> (+{gained.toLocaleString()})</span>
          )}
        </span>
        <span className={`flex items-center gap-1.5 ${isFloating ? 'text-white/80' : 'opacity-85'}`}>
          {(focus.barsPerSec ?? 0) > 0 && !isComplete && (
            <span>{fmtBarsRate(focus.barsPerSec)}</span>
          )}
          {(focus.etaSeconds ?? 0) > 0 && !isComplete && !isUnlimitedTarget && (
            <span>ETA ~{fmtDurationSec(focus.etaSeconds!)}</span>
          )}
          {elapsedSec >= 1 && !isComplete && (
            <span className="inline-flex items-center gap-0.5">
              <Clock className="w-2.5 h-2.5" />
              {fmtDurationSec(elapsedSec)}
            </span>
          )}
        </span>
      </div>

      {/* Detailed Metadata Row: Oldest date, Broker Total, Chunks */}
      <div className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[9px] tabular-nums ${isFloating ? 'text-white/75' : 'opacity-80'}`}>
        <span>
          Sampai: <strong>{fmtShortDate(focus.oldestTime)}</strong>
          {(focus.brokerTotalBars ?? 0) > 0 && (
            <> • Broker MT5: <strong>{focus.brokerTotalBars!.toLocaleString()}</strong></>
          )}
        </span>
        {(focus.chunksReceived ?? 0) > 0 && (
          <span>
            Chunk #{focus.chunksReceived}
            {(focus.lastChunkBars ?? 0) > 0 ? ` (+${(focus.lastChunkBars ?? 0).toLocaleString()})` : ''}
          </span>
        )}
      </div>

      {isEaCapped && (
        <div className={`text-[9px] leading-snug ${isFloating ? 'text-[#FDE68A]' : 'text-[#92400E]'}`}>
          Tersisa <strong>{((focus.brokerTotalBars || 0) - focus.loadedBars).toLocaleString()}</strong> bar di broker MT5 — timpa file <code>ReplayFX_RealTradeHub.mq5</code> (atau <code>ReplayFX_LiveQuoteFeed.mq5</code>) terbaru di <code>MQL5/Experts/</code>, compile (<strong>F7</strong>), lalu <strong>pasang ulang EA</strong> &amp; klik Reset di Inputs agar <code>InpDeep*Bars = 0</code> (tanpa batas).
        </div>
      )}

      {/* Multi-TF Queue Chips (when Unduh Semua TF runs) */}
      {visibleQueue.length > 1 && (
        <div className="pt-1 flex flex-wrap gap-1">
          {visibleQueue.map((item) => {
            const itHasBroker = Boolean(item.brokerTotalBars && item.brokerTotalBars > 0);
            const itUnlimited = !itHasBroker && item.targetBars >= 1_000_000;
            const itTarget =
              itHasBroker && item.brokerTotalBars! < item.targetBars
                ? item.brokerTotalBars!
                : Math.max(item.loadedBars, item.targetBars || 1);
            const itPct =
              item.state === 'complete'
                ? 100
                : Math.min(99, Math.round((item.loadedBars / Math.max(1, itTarget)) * 100));
            return (
              <span
                key={item.timeframe}
                className={`px-1.5 py-0.5 text-[8.5px] font-bold border tabular-nums ${
                  item.state === 'complete'
                    ? isFloating
                      ? 'bg-[#065F46] border-[#34D399] text-[#D1FAE5]'
                      : 'bg-[#E7F9F0] border-[#059669] text-[#065F46]'
                    : item.state === 'downloading'
                      ? isFloating
                        ? 'bg-[#FFD000] border-[#FFD000] text-[#121212]'
                        : 'bg-[#1040C0] border-[#1040C0] text-white'
                      : isFloating
                        ? 'bg-white/10 border-white/25 text-white/80'
                        : 'bg-white border-[#93C5FD] text-[#1E3A8A]'
                }`}
              >
                {item.timeframe} {item.state === 'complete' ? '✓' : item.state === 'downloading' ? (itUnlimited ? 'MAX…' : `${itPct}%`) : 'antri'}
              </span>
            );
          })}
        </div>
      )}

      {/* Stall / Compile Reminder */}
      {(isStalledQueued || isStalledChunk) && (
        <div
          className={`pt-1 flex items-start justify-between gap-2 text-[9px] leading-snug ${
            isFloating ? 'text-[#FDE68A]' : 'text-[#92400E]'
          }`}
        >
          <span className="flex items-start gap-1">
            <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
            <span>
              {isStalledQueued
                ? 'Belum ada respons chunk dari MT5 EA. Compile ulang EA terbaru (F7) di MetaEditor lalu pastikan EA aktif & AutoTrading / WebRequest diizinkan.'
                : `Tidak ada chunk baru selama ${Math.round(idleSinceUpdateSec)}d — MT5 mungkin sedang sinkronisasi history broker.`}
            </span>
          </span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-1.5 py-0.5 border border-current font-black uppercase inline-flex items-center gap-0.5 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-2.5 h-2.5" />
              <span>Ulangi</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
