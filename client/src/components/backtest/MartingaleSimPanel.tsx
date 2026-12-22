import React, { useMemo, useState } from 'react';
import { Play, Pause, RotateCcw, StepForward, X, CheckCircle2, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import {
  MartingaleConfig,
  MartingaleMetrics,
  MartingaleSide,
  MartingaleState,
  accountToIdr,
  buildMartingalePreviewLayers,
  calcPositionPnl,
  computeSpreadPrice,
  formatAccountNumber,
  formatIdr,
  getAccountSpec,
} from './martingaleEngine';

export interface LiveTelemetryInfo {
  pingMs: number | null;
  eaPushMs: number | null;
  pendingExecCount: number;
  useBrokerSpread: boolean;
  source: 'mt5' | 'simulator' | null;
  dbSynced?: boolean;
  accountName?: string | null;
}

export interface MartingaleSimPanelProps {
  symbol: string;
  config: MartingaleConfig;
  state: MartingaleState;
  metrics: MartingaleMetrics;
  mode?: 'replay' | 'live';
  digits?: number;
  liveTelemetry?: LiveTelemetryInfo;
  isReplayMode: boolean;
  isChartPlaying: boolean;
  onConfigChange: (patch: Partial<MartingaleConfig>) => void;
  onToggleBot: () => void;
  onToggleChartPlay: () => void;
  onStepForward: () => void;
  onActivateReplay: () => void;
  onManualEntry: (side: MartingaleSide) => void;
  onManualCloseAll: () => void;
  onManualCloseSide: (side: MartingaleSide) => void;
  onClosePosition: (id: string) => void;
  onReset: () => void;
  /** Compact unified Bot panel mode (no duplicate Balance/BUY/SELL/Play headers — sits cleanly inside Order sidebar) */
  compactBot?: boolean;
  defaultExpanded?: boolean;
}

type PanelTab = 'bot' | 'account' | 'layers' | 'history';

export const MartingaleSimPanel: React.FC<MartingaleSimPanelProps> = ({
  symbol,
  config,
  state,
  metrics,
  mode = 'replay',
  digits = 2,
  liveTelemetry,
  isReplayMode,
  isChartPlaying,
  onConfigChange,
  onToggleBot,
  onToggleChartPlay,
  onStepForward,
  onActivateReplay,
  onManualEntry,
  onManualCloseAll,
  onManualCloseSide,
  onClosePosition,
  onReset,
  compactBot = false,
  defaultExpanded = false,
}) => {
  const [tab, setTab] = useState<PanelTab>('bot');
  const [showFloatingList, setShowFloatingList] = useState<boolean>(true);
  const [botExpanded, setBotExpanded] = useState<boolean>(defaultExpanded);
  const spec = getAccountSpec(config);
  const spreadPrice = computeSpreadPrice(config);

  const previewLayers = useMemo(
    () => (tab === 'bot' ? buildMartingalePreviewLayers(config) : []),
    [tab, config],
  );

  // Exact Exness MT5 screenshot reference check (only computed when Account tab shows calibration box)
  const screenshotCheck = useMemo(() => {
    if (tab !== 'account' || config.brokerSpec) return { tp: 0, sl: 0 };
    const tp = calcPositionPnl('BUY', 46594.83, 46647.44, 0.01, config);
    const sl = calcPositionPnl('BUY', 46594.83, 46541.25, 0.01, config);
    return { tp: tp.pnlAccount, sl: sl.pnlAccount };
  }, [tab, config]);

  const floatingPositive = metrics.floatingPnlAccount >= 0;
  const openPosRows = useMemo(() => {
    if (state.positions.length === 0) return { rows: [], winCount: 0, lossCount: 0 };
    let winCount = 0;
    let lossCount = 0;
    const rows = state.positions.map((pos) => {
      const refClose = pos.side === 'BUY' ? metrics.bid : metrics.ask;
      const pnl = calcPositionPnl(pos.side, pos.openPrice, refClose, pos.lot, config);
      if (pnl.pnlAccount >= 0) winCount++;
      else lossCount++;
      return { pos, refClose, pnl };
    });
    return { rows, winCount, lossCount };
  }, [state.positions, metrics.bid, metrics.ask, config]);
  const displaySymbol = config.accountMode === 'EXNESS_IDC' || config.accountMode === 'EXNESS_USC'
    ? (symbol.endsWith('c') ? symbol : `${symbol}c`)
    : symbol;

  const numInput = (
    label: string,
    value: number,
    onChange: (val: number) => void,
    opts?: { step?: string; min?: number; hint?: string; disabled?: boolean; title?: string },
  ) => (
    <label
      className={`flex flex-col gap-0.5 text-[10px] font-bold uppercase tracking-wider text-[#121212] ${opts?.disabled ? 'opacity-65' : ''}`}
      title={opts?.title}
    >
      <span className="flex items-center justify-between gap-1">
        <span>{label}</span>
        {opts?.hint && <span className="font-mono normal-case text-[#525252]">{opts.hint}</span>}
      </span>
      <input
        type="number"
        step={opts?.step ?? 'any'}
        min={opts?.min}
        disabled={opts?.disabled}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        className="w-full h-7 px-2 font-mono text-xs font-bold bg-white border-2 border-[#121212] text-[#121212] focus:outline-none focus:bg-[#FFFDEB] disabled:bg-[#E5E5E5] disabled:cursor-not-allowed"
      />
    </label>
  );

  return (
    <div className={compactBot ? 'flex flex-col bg-[#F4F4F0] text-[#121212] text-xs select-none border-b-2 border-[#121212]' : 'flex flex-col h-full bg-[#F4F4F0] text-[#121212] text-xs select-none'}>
      {compactBot ? (
        <div className="bg-[#FFFDEB]">
          <div className="px-2 py-1.5 flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => setBotExpanded((v) => !v)}
              className="flex items-center gap-1.5 min-w-0 cursor-pointer text-left"
              title="Buka / tutup pengaturan Bot Grid Martingale"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  state.isRunning ? 'bg-[#059669] animate-pulse' : 'bg-[#737373]'
                }`}
              />
              <span className="font-black text-[10.5px] uppercase tracking-wider truncate">
                Bot Grid
              </span>
              <span className="px-1 py-0.2 bg-white border border-[#121212] font-mono text-[8.5px] font-black uppercase shrink-0">
                {config.direction}
              </span>
              {state.positions.length > 0 && (
                <span className="px-1 py-0.2 bg-[#121212] text-[#FDE047] font-mono text-[8.5px] font-black shrink-0">
                  P{state.positions.length}
                </span>
              )}
              {botExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0 text-[#121212]" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#121212]" />
              )}
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleBot}
                className={`h-6 px-2 flex items-center gap-1 border border-[#121212] shadow-[1px_1px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-[9.5px] font-black uppercase cursor-pointer ${
                  state.isRunning ? 'bg-[#F59E0B] text-[#121212]' : 'bg-[#089981] text-white'
                }`}
                title={state.isRunning ? 'Pause Bot Grid' : 'Mulai Bot Grid'}
              >
                {state.isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{state.isRunning ? 'Pause' : 'Start'}</span>
              </button>
              <button
                type="button"
                onClick={onManualCloseAll}
                disabled={state.positions.length === 0}
                className="h-6 px-1.5 flex items-center gap-0.5 border border-[#121212] bg-[#1040C0] hover:bg-[#0D3399] text-white disabled:opacity-35 text-[9.5px] font-black uppercase cursor-pointer"
                title="Take Profit / Tutup Semua Posisi"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>TP</span>
              </button>
              <button
                type="button"
                onClick={onReset}
                className="h-6 w-6 flex items-center justify-center border border-[#121212] bg-white hover:bg-[#FDECEC] text-[#DC2626] cursor-pointer"
                title="Reset Bot & Simulasi"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* 1-line compact floating & grid summary */}
          <div className="px-2 pb-1.5 flex items-center justify-between gap-2 font-mono text-[9.5px] tabular-nums">
            <span className="text-[#525252] truncate">
              Lot <strong>{config.baseLot}</strong> • {config.gridStepPoints}pt{config.enablePyramidStop ? ' • StopON' : ''}
            </span>
            <span className={`font-black shrink-0 ${floatingPositive ? 'text-[#059669]' : 'text-[#DC2626]'}`}>
              {state.positions.length > 0
                ? `${floatingPositive ? '+' : ''}${formatAccountNumber(metrics.floatingPnlAccount, 0)} ${spec.unit}`
                : 'Flat'}
            </span>
          </div>

          {/* Quick expandable position rows even when Bot settings are collapsed */}
          {state.positions.length > 0 && !botExpanded && (
            <div className="border-t border-[#121212]/20 bg-white">
              <button
                type="button"
                onClick={() => setShowFloatingList((v) => !v)}
                className="w-full px-2 py-1 flex items-center justify-between text-[9px] font-mono cursor-pointer"
              >
                <span className="flex items-center gap-1 font-bold uppercase text-[#121212]">
                  <span>Posisi ({state.positions.length})</span>
                  <span className="px-1 bg-[#059669] text-white rounded-sm">{openPosRows.winCount}P</span>
                  <span className="px-1 bg-[#DC2626] text-white rounded-sm">{openPosRows.lossCount}L</span>
                </span>
                <span className="flex items-center gap-1 font-bold">
                  <span className={floatingPositive ? 'text-[#065F46]' : 'text-[#991B1B]'}>
                    {metrics.floatingPnlIdr >= 0 ? '+' : ''}{formatIdr(metrics.floatingPnlIdr)}
                  </span>
                  {showFloatingList ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </span>
              </button>
              {showFloatingList && (
                <div className="border-t border-[#E5E5E5] divide-y divide-[#E5E5E5] max-h-28 overflow-y-auto">
                  {openPosRows.rows.map(({ pos, refClose, pnl }) => {
                    const isPosProfit = pnl.pnlAccount >= 0;
                    return (
                      <div key={pos.id} className="px-2 py-0.5 flex items-center justify-between gap-2 font-mono text-[9px]">
                        <span className="truncate">
                          <strong className={pos.side === 'BUY' ? 'text-[#1D4ED8]' : 'text-[#DC2626]'}>{pos.side}</strong>{' '}
                          {pos.lot.toFixed(2)}L #{pos.layer} @ {pos.openPrice.toFixed(digits)} → {refClose > 0 ? refClose.toFixed(digits) : '--'}
                        </span>
                        <span className="flex items-center gap-1 shrink-0">
                          <strong className={isPosProfit ? 'text-[#059669]' : 'text-[#DC2626]'}>
                            {isPosProfit ? '+' : ''}{formatAccountNumber(pnl.pnlAccount, 0)}
                          </strong>
                          <button
                            type="button"
                            onClick={() => onClosePosition(pos.id)}
                            className="p-0.5 hover:bg-[#FDECEC] text-[#DC2626] cursor-pointer rounded"
                            title="Tutup posisi ini"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {mode === 'replay' && !isReplayMode && botExpanded && (
            <div className="px-2 pb-1.5">
              <button
                type="button"
                onClick={onActivateReplay}
                className="w-full h-6 bg-[#FFD000] hover:bg-[#F59E0B] border border-[#121212] text-[9.5px] font-black uppercase cursor-pointer"
              >
                Aktifkan Chart Replay Untuk Simulasi Bot
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* MT5-Style Live Quote Header */}
          <div className="p-2.5 bg-[#121212] text-white border-b-2 border-[#121212]">
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-[#F59E0B]" />
            <span className="font-mono font-black text-xs tracking-wide">{displaySymbol}</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 bg-[#262626] text-[#FDE047] rounded">
              {spec.unit}
            </span>
          </div>
          <span className="font-mono text-[10px] text-[#A3A3A3]">
            Spread: <strong className="text-white">{config.spreadPoints}</strong> pts (${spreadPrice.toFixed(2)})
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onManualEntry('SELL')}
            disabled={metrics.bid <= 0}
            className="flex flex-col items-start px-2 py-1 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 border border-white/20 cursor-pointer transition-colors"
            title="Entry Manual SELL di harga Bid"
          >
            <span className="text-[9px] font-bold uppercase opacity-90">SELL (Bid)</span>
            <span className="font-mono text-sm font-black leading-tight">
              {metrics.bid > 0 ? metrics.bid.toFixed(digits) : '--'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onManualEntry('BUY')}
            disabled={metrics.ask <= 0}
            className="flex flex-col items-end px-2 py-1 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 border border-white/20 cursor-pointer transition-colors"
            title="Entry Manual BUY di harga Ask"
          >
            <span className="text-[9px] font-bold uppercase opacity-90">BUY (Ask)</span>
            <span className="font-mono text-sm font-black leading-tight">
              {metrics.ask > 0 ? metrics.ask.toFixed(digits) : '--'}
            </span>
          </button>
        </div>
      </div>

      {/* Account Balance / Equity / MT5-Style Floating PnL (Zero Truncation) */}
      <div className="p-2 bg-white border-b-2 border-[#121212] space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <div className="p-1.5 border border-[#121212] bg-[#FAF9F5] min-w-0">
            <div className="text-[9px] font-bold uppercase text-[#525252]">Balance</div>
            <div className="font-mono text-[10px] font-black leading-tight tabular-nums break-words">
              {formatAccountNumber(metrics.balance)} {spec.unit}
            </div>
            <div className="font-mono text-[9px] text-[#525252] leading-tight tabular-nums">
              {formatIdr(accountToIdr(metrics.balance, config))}
            </div>
          </div>
          <div className="p-1.5 border border-[#121212] bg-[#FAF9F5] min-w-0">
            <div className="text-[9px] font-bold uppercase text-[#525252]">Equity</div>
            <div className="font-mono text-[10px] font-black leading-tight tabular-nums break-words">
              {formatAccountNumber(metrics.equity)} {spec.unit}
            </div>
            <div className="font-mono text-[9px] text-[#525252] leading-tight tabular-nums">
              {formatIdr(accountToIdr(metrics.equity, config))}
            </div>
          </div>
        </div>

        {/* Full-Width MT5-Style Floating PnL Banner + Expandable Profit/Loss List */}
        <div
          className={`border ${
            state.positions.length === 0
              ? 'border-[#121212] bg-[#FAF9F5]'
              : floatingPositive
                ? 'border-[#059669] bg-[#E7F9F0]'
                : 'border-[#DC2626] bg-[#FDECEC]'
          }`}
        >
          <button
            type="button"
            onClick={() => setShowFloatingList((v) => !v)}
            className="w-full px-2 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
            title="Tampilkan / sembunyikan detail floating per posisi"
          >
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[9px] font-black uppercase text-[#121212]">Floating PnL</span>
                {state.positions.length > 0 && (
                  <span className="flex items-center gap-1 font-mono text-[8.5px] font-black">
                    <span className="px-1 bg-[#059669] text-white rounded-sm">{openPosRows.winCount}P</span>
                    <span className="px-1 bg-[#DC2626] text-white rounded-sm">{openPosRows.lossCount}L</span>
                  </span>
                )}
              </div>
              <div className={`font-mono text-[11px] font-black leading-tight tabular-nums break-words ${floatingPositive ? 'text-[#059669]' : 'text-[#DC2626]'}`}>
                {floatingPositive ? '+' : ''}{formatAccountNumber(metrics.floatingPnlAccount)} {spec.unit}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <span className={`font-mono text-[9.5px] font-bold tabular-nums whitespace-nowrap ${floatingPositive ? 'text-[#065F46]' : 'text-[#991B1B]'}`}>
                {metrics.floatingPnlIdr >= 0 ? '+' : ''}{formatIdr(metrics.floatingPnlIdr)}
              </span>
              {state.positions.length > 0 && (
                showFloatingList ? <ChevronUp className="w-3.5 h-3.5 text-[#121212]" /> : <ChevronDown className="w-3.5 h-3.5 text-[#121212]" />
              )}
            </div>
          </button>

          {showFloatingList && openPosRows.rows.length > 0 && (
            <div className="border-t border-[#121212]/15 bg-white divide-y divide-[#E5E5E5] max-h-36 overflow-y-auto">
              {openPosRows.rows.map(({ pos, refClose, pnl }) => {
                const isPosProfit = pnl.pnlAccount >= 0;
                return (
                  <div key={pos.id} className="px-2 py-1 flex items-center justify-between gap-2 font-mono text-[9px]">
                    <div className="min-w-0 flex flex-col">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className={`font-black uppercase ${pos.side === 'BUY' ? 'text-[#1D4ED8]' : 'text-[#DC2626]'}`}>
                          {pos.side}
                        </span>
                        <span className="font-bold text-[#121212]">{pos.lot.toFixed(2)}L</span>
                        <span className="text-[#737373]">#{pos.layer}</span>
                        {pos.entryKind === 'STOP' && (
                          <span className="px-1 bg-[#E0F2FE] text-[#0369A1] text-[7.5px] font-black rounded-sm">STOP</span>
                        )}
                      </div>
                      <div className="text-[8.5px] text-[#525252] tabular-nums">
                        {pos.openPrice.toFixed(digits)} → {refClose > 0 ? refClose.toFixed(digits) : '--'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <div className="text-right tabular-nums leading-tight">
                        <div className={`font-black ${isPosProfit ? 'text-[#059669]' : 'text-[#DC2626]'}`}>
                          {isPosProfit ? '+' : ''}{formatAccountNumber(pnl.pnlAccount)} {spec.unit}
                        </div>
                        <div className={`text-[8.5px] font-bold ${isPosProfit ? 'text-[#065F46]' : 'text-[#991B1B]'}`}>
                          {pnl.pnlIdr >= 0 ? '+' : ''}{formatIdr(pnl.pnlIdr)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onClosePosition(pos.id)}
                        className="p-0.5 hover:bg-[#FDECEC] text-[#DC2626] cursor-pointer rounded"
                        title="Tutup posisi ini"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-2 py-1 border border-[#121212] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[9px] font-mono tabular-nums">
          <span>
            Margin: <strong>{formatAccountNumber(metrics.marginUsed, 0)}</strong>
          </span>
          <span>
            ML: <strong>{metrics.marginLevelPct !== null ? `${metrics.marginLevelPct.toFixed(0)}%` : '∞'}</strong>
          </span>
          <span className="text-[#DC2626]">
            PeakDD: <strong>{state.maxDrawdownPct.toFixed(2)}%</strong>
          </span>
          <span className="text-[#059669]">
            W/L: <strong>{metrics.winCycles}/{metrics.lossCycles}</strong>
          </span>
        </div>
      </div>

      {/* Bot & Replay Playback Controls */}
      <div className="p-2 bg-[#FFFDEB] border-b-2 border-[#121212] flex flex-col gap-1.5">
        {mode === 'replay' && !isReplayMode && (
          <button
            type="button"
            onClick={onActivateReplay}
            className="w-full h-7 bg-[#FFD000] hover:bg-[#F59E0B] border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] text-[10px] font-black uppercase tracking-wider cursor-pointer"
          >
            Aktifkan Chart Replay Dulu Untuk Simulasi
          </button>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleBot}
            className={`h-8 flex items-center justify-center gap-1 border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-[10px] font-black uppercase cursor-pointer ${
              state.isRunning
                ? 'bg-[#F59E0B] text-[#121212]'
                : 'bg-[#089981] text-white'
            }`}
          >
            {state.isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {state.isRunning ? 'Pause Bot' : 'Start Bot'}
          </button>

          <button
            type="button"
            onClick={onManualCloseAll}
            disabled={state.positions.length === 0}
            className="h-8 flex items-center justify-center gap-1 border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] bg-[#1040C0] hover:bg-[#0D3399] text-white disabled:opacity-40 text-[10px] font-black uppercase cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            TP Manual
          </button>
        </div>

        {mode === 'replay' ? (
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={onToggleChartPlay}
              disabled={!isReplayMode}
              className="h-7 flex items-center justify-center gap-1 border-2 border-[#121212] bg-white hover:bg-[#EBF2FF] disabled:opacity-40 text-[10px] font-bold uppercase cursor-pointer"
            >
              {isChartPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              {isChartPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={onStepForward}
              disabled={!isReplayMode}
              className="h-7 flex items-center justify-center gap-1 border-2 border-[#121212] bg-white hover:bg-[#EBF2FF] disabled:opacity-40 text-[10px] font-bold uppercase cursor-pointer"
            >
              <StepForward className="w-3 h-3" />
              +1 Bar
            </button>
            <button
              type="button"
              onClick={onReset}
              className="h-7 flex items-center justify-center gap-1 border-2 border-[#121212] bg-white hover:bg-[#FDECEC] text-[#DC2626] text-[10px] font-bold uppercase cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-1 bg-[#E7F9F0] text-[#059669] border border-[#059669] truncate">
              {liveTelemetry?.dbSynced ? 'DB Synced • Live Journal' : 'Read-Only Feed • Forward'}
            </span>
            <button
              type="button"
              onClick={onReset}
              className="h-7 px-2.5 flex items-center justify-center gap-1 border-2 border-[#121212] bg-white hover:bg-[#FDECEC] text-[#DC2626] text-[10px] font-bold uppercase cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        )}

        {(liveTelemetry?.pendingExecCount ?? 0) > 0 && (
          <div className="px-2 py-1 bg-[#FEF3C7] border border-[#B45309] text-[#92400E] font-mono text-[9px] font-black uppercase flex items-center justify-between">
            <span>PENDING EXEC ({liveTelemetry?.pendingExecCount})...</span>
            <span>Simulasi Delay</span>
          </div>
        )}

        <div className="font-mono text-[9px] text-[#404040] truncate" title={state.statusNote}>
          {state.statusNote}
        </div>
      </div>
        </>
      )}

      {(!compactBot || botExpanded) && (
        <>
      {/* Sub-Tabs */}
      <div className="grid grid-cols-4 border-y-2 border-[#121212] bg-white">
        {([
          ['bot', 'Grid'],
          ['account', 'Akun'],
          ['layers', `Pos (${state.positions.length})`],
          ['history', `Log (${state.history.length})`],
        ] as Array<[PanelTab, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`py-1.5 text-[10px] font-black uppercase border-r last:border-r-0 border-[#121212] cursor-pointer ${
              tab === id ? 'bg-[#121212] text-white' : 'bg-white text-[#121212] hover:bg-[#F4F4F0]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className={compactBot ? 'max-h-[420px] overflow-y-auto p-2.5 space-y-2.5' : 'flex-1 overflow-y-auto p-2.5 space-y-2.5'}>
        {tab === 'bot' && (
          <>
            <div className="flex gap-1">
              {(['BUY', 'SELL', 'BOTH'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => onConfigChange({ direction: dir })}
                  className={`flex-1 py-1 text-[10px] font-black border-2 border-[#121212] cursor-pointer ${
                    config.direction === dir
                      ? dir === 'BUY'
                        ? 'bg-[#089981] text-white'
                        : dir === 'SELL'
                          ? 'bg-[#DC2626] text-white'
                          : 'bg-[#1040C0] text-white'
                      : 'bg-white text-[#121212]'
                  }`}
                >
                  {dir}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {numInput(
                'Base Lot',
                config.baseLot,
                (v) => onConfigChange({ baseLot: Math.max(config.brokerSpec?.minLot ?? 0.01, v) }),
                { step: String(config.brokerSpec?.lotStep ?? 0.01), min: config.brokerSpec?.minLot ?? 0.01 },
              )}
              {numInput('Lot Mult', config.lotMultiplier, (v) => onConfigChange({ lotMultiplier: Math.max(1, v) }), { step: '0.1', min: 1 })}
              {numInput('Max Lot', config.maxLot, (v) => onConfigChange({ maxLot: Math.max(0.01, v) }), { step: '0.1', min: 0.01 })}
              {numInput('Max Layers', config.maxLayers, (v) => onConfigChange({ maxLayers: Math.max(1, Math.min(25, Math.round(v))) }), { step: '1', min: 1 })}
              {numInput(
                'Grid Step (pts)',
                config.gridStepPoints,
                (v) => onConfigChange({ gridStepPoints: Math.max(1, Math.round(v)) }),
                { step: '100', min: 1, hint: `$${(config.gridStepPoints * config.pointSize).toFixed(2)}` },
              )}
              {numInput('Step Mult', config.gridStepMultiplier, (v) => onConfigChange({ gridStepMultiplier: Math.max(1, v) }), { step: '0.1', min: 1 })}
            </div>

            {/* Continuation Pyramid Grid (Buy Stop / Sell Stop searah) */}
            <div className="p-2 border-2 border-[#121212] bg-[#F0F9FF] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[10px] font-black uppercase text-[#0369A1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(config.enablePyramidStop)}
                    onChange={(e) => onConfigChange({ enablePyramidStop: e.target.checked })}
                  />
                  <span>Grid Buy/Sell Stop (Searah)</span>
                </label>
                <span className="font-mono text-[8.5px] font-bold uppercase px-1 py-0.5 bg-white border border-[#0284C7] text-[#0369A1]">
                  {config.enablePyramidStop ? 'ON' : 'OFF'}
                </span>
              </div>

              {config.enablePyramidStop && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {numInput(
                      'Step Stop (pts)',
                      config.pyramidStepPoints ?? 3000,
                      (v) => onConfigChange({ pyramidStepPoints: Math.max(1, Math.round(v)) }),
                      { step: '100', min: 1, hint: `$${((config.pyramidStepPoints ?? 3000) * config.pointSize).toFixed(2)}` },
                    )}
                    {numInput(
                      'Max Stop Layer',
                      config.pyramidMaxLayers ?? 5,
                      (v) => onConfigChange({ pyramidMaxLayers: Math.max(1, Math.min(25, Math.round(v))) }),
                      { step: '1', min: 1 },
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9.5px] font-black uppercase text-[#0369A1]">Lot Stop</span>
                    <div className="flex gap-1">
                      {([
                        ['base', 'Base'],
                        ['last', 'Last'],
                        ['mult', 'Mult'],
                      ] as const).map(([m, label]) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => onConfigChange({ pyramidLotMode: m })}
                          className={`px-2 py-0.5 text-[9px] font-bold uppercase border border-[#121212] cursor-pointer ${
                            (config.pyramidLotMode ?? 'base') === m ? 'bg-[#0284C7] text-white' : 'bg-white text-[#121212]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(config.pyramidLotMode ?? 'base') === 'mult' &&
                    numInput(
                      'Stop Lot Mult',
                      config.pyramidLotMultiplier ?? 1.0,
                      (v) => onConfigChange({ pyramidLotMultiplier: Math.max(0.1, v) }),
                      { step: '0.1', min: 0.1 },
                    )}

                  <div className="text-[8.5px] font-mono text-[#0C4A6E] leading-snug">
                    Tambah layer searah saat harga lanjut profit (<strong>BUY STOP</strong> di atas layer tertinggi / <strong>SELL STOP</strong> di bawah layer terendah).
                  </div>
                </>
              )}
            </div>

            <div className="p-2 border-2 border-[#121212] bg-white space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase">Basket TP Mode</span>
                <div className="flex gap-1">
                  {(['points', 'currency'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onConfigChange({ tpMode: m })}
                      className={`px-2 py-0.5 text-[9px] font-bold uppercase border border-[#121212] cursor-pointer ${
                        config.tpMode === m ? 'bg-[#121212] text-white' : 'bg-white'
                      }`}
                    >
                      {m === 'points' ? 'Points' : spec.unit}
                    </button>
                  ))}
                </div>
              </div>
              {config.tpMode === 'points' ? (
                numInput(
                  'TP Basket (pts)',
                  config.tpPoints,
                  (v) => onConfigChange({ tpPoints: Math.max(1, Math.round(v)) }),
                  { step: '100', min: 1, hint: `$${(config.tpPoints * config.pointSize).toFixed(2)}` },
                )
              ) : (
                numInput(
                  `TP Target (${spec.unit})`,
                  config.tpTargetAmount,
                  (v) => onConfigChange({ tpTargetAmount: Math.max(1, v) }),
                  { step: '1000', min: 1, hint: formatIdr(accountToIdr(config.tpTargetAmount, config)) },
                )
              )}

              <label className="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.useBasketSl}
                  onChange={(e) => onConfigChange({ useBasketSl: e.target.checked })}
                />
                <span>Aktifkan Basket SL</span>
              </label>
              {config.useBasketSl &&
                numInput(
                  'SL Basket (pts)',
                  config.slPoints,
                  (v) => onConfigChange({ slPoints: Math.max(1, Math.round(v)) }),
                  { step: '100', min: 1, hint: `$${(config.slPoints * config.pointSize).toFixed(2)}` },
                )}

              {numInput(
                'DD Stop (%)',
                config.maxDrawdownStopPct,
                (v) => onConfigChange({ maxDrawdownStopPct: Math.max(0, Math.min(100, v)) }),
                { step: '5', min: 0, hint: '0 = off' },
              )}
            </div>

            <div className="space-y-1 text-[10px] font-bold">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoRestartAfterTp}
                  onChange={(e) => onConfigChange({ autoRestartAfterTp: e.target.checked })}
                />
                <span>Auto-restart cycle setelah TP</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.useIntrabarRange}
                  onChange={(e) => onConfigChange({ useIntrabarRange: e.target.checked })}
                />
                <span>Cek High/Low intrabar (SL prioritas)</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showBidAskLines}
                  onChange={(e) => onConfigChange({ showBidAskLines: e.target.checked })}
                />
                <span>Tampilkan garis Bid / Ask di chart</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showGridLines}
                  onChange={(e) => onConfigChange({ showGridLines: e.target.checked })}
                />
                <span>Tampilkan garis Layer / BE / TP / SL</span>
              </label>
            </div>

            {/* Grid Layer Preview */}
            <div className="border-2 border-[#121212] bg-white">
              <div className="px-2 py-1 bg-[#121212] text-white text-[9px] font-black uppercase">
                Preview Layer Grid ({config.maxLayers})
              </div>
              <div className="max-h-36 overflow-y-auto">
                <table className="w-full text-[9px] font-mono">
                  <thead className="bg-[#F4F4F0] border-b border-[#121212]">
                    <tr>
                      <th className="py-1 px-1.5 text-left">L#</th>
                      <th className="py-1 px-1 text-right">Lot</th>
                      <th className="py-1 px-1 text-right">Cum</th>
                      <th className="py-1 px-1.5 text-right">Dist ($)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewLayers.map((row) => (
                      <tr key={row.layer} className="border-b last:border-b-0 border-[#E5E5E5]">
                        <td className="py-0.5 px-1.5 font-bold">#{row.layer}</td>
                        <td className="py-0.5 px-1 text-right">{row.lot.toFixed(2)}</td>
                        <td className="py-0.5 px-1 text-right">{row.cumulativeLot.toFixed(2)}</td>
                        <td className="py-0.5 px-1.5 text-right">-${(row.distanceFromEntryPts * config.pointSize).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === 'account' && (
          <>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-black uppercase">Tipe Akun Exness</span>
              <select
                value={config.accountMode}
                onChange={(e) => onConfigChange({ accountMode: e.target.value as MartingaleConfig['accountMode'] })}
                className="h-8 px-2 font-mono text-xs font-bold bg-white border-2 border-[#121212]"
              >
                <option value="EXNESS_IDC">Exness Standard Cent (IDC, 0.01 BTC/lot)</option>
                <option value="EXNESS_USC">Exness Standard Cent (USC, 0.01 BTC/lot)</option>
                <option value="STANDARD_USD">Standard Account (USD, 1 BTC/lot)</option>
              </select>
            </div>

            {config.accountMode === 'EXNESS_IDC' ? (
              <div className="p-2 border-2 border-[#121212] bg-[#EBF2FF] space-y-2">
                {numInput(
                  'Saldo Awal (Rupiah / IDR)',
                  config.initialBalanceIdr,
                  (v) => onConfigChange({ initialBalanceIdr: Math.max(0, v) }),
                  { step: '10000', min: 0 },
                )}
                <div className="font-mono text-[10px] bg-white border border-[#121212] p-1.5 space-y-0.5">
                  <div>
                    = <strong>{formatAccountNumber(config.initialBalanceIdr * config.idcPerIdr)} IDC</strong>
                  </div>
                  <div className="text-[9px] text-[#525252]">
                    Rasio resmi Exness: <strong>1 IDR = 100 IDC</strong> (bukan 1.000). Contoh: Rp 100.000 = 10.000.000 IDC.
                  </div>
                </div>
                {numInput('IDC per 1 IDR', config.idcPerIdr, (v) => onConfigChange({ idcPerIdr: Math.max(1, v) }), { step: '10', min: 1 })}
              </div>
            ) : (
              numInput(
                'Saldo Awal (USD)',
                config.initialBalanceUsd,
                (v) => onConfigChange({ initialBalanceUsd: Math.max(0, v) }),
                { step: '10', min: 0, hint: config.accountMode === 'EXNESS_USC' ? `${formatAccountNumber(config.initialBalanceUsd * 100, 0)} USC` : '' },
              )
            )}

            <div className="grid grid-cols-2 gap-2">
              {numInput(
                'Spread (points)',
                config.spreadPoints,
                (v) => onConfigChange({ spreadPoints: Math.max(0, Math.round(v)) }),
                {
                  step: '10',
                  min: 0,
                  hint: mode === 'live' && liveTelemetry?.useBrokerSpread ? 'LIVE' : `$${spreadPrice.toFixed(2)}`,
                  disabled: mode === 'live' && Boolean(liveTelemetry?.useBrokerSpread),
                  title: mode === 'live' && liveTelemetry?.useBrokerSpread ? 'Matikan Spread: LIVE di toolbar untuk edit manual' : undefined,
                },
              )}
              {numInput(
                'Point Size',
                config.pointSize,
                (v) => onConfigChange({ pointSize: Math.max(0.00001, v) }),
                { step: '0.01', min: 0.00001 },
              )}
              {numInput('USD/IDR Bid (TP)', config.usdIdrBid, (v) => onConfigChange({ usdIdrBid: Math.max(1, v) }), { step: '10', min: 1 })}
              {numInput('USD/IDR Ask (SL)', config.usdIdrAsk, (v) => onConfigChange({ usdIdrAsk: Math.max(1, v) }), { step: '10', min: 1 })}
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-black uppercase">Leverage</span>
              <select
                value={config.leverage}
                onChange={(e) => onConfigChange({ leverage: Number(e.target.value) })}
                className="h-8 px-2 font-mono text-xs font-bold bg-white border-2 border-[#121212]"
              >
                {[100, 200, 500, 1000, 2000].map((lv) => (
                  <option key={lv} value={lv}>1:{lv}</option>
                ))}
              </select>
            </div>

            {mode === 'live' && (
              <div className="p-2 border-2 border-[#121212] bg-[#FFFBEB] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase text-[#92400E]">Exec Realism (Simulasi)</span>
                  <span className="font-mono text-[9px] text-[#78350F]">
                    {liveTelemetry?.source === 'mt5' && liveTelemetry.pingMs !== null
                      ? `Ping Exness: ${liveTelemetry.pingMs.toFixed(1)} ms`
                      : 'Ping: belum ada'}
                  </span>
                </div>
                <label className="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(config.useRealisticDelay)}
                    onChange={(e) => onConfigChange({ useRealisticDelay: e.target.checked })}
                  />
                  <span>Delay klik manual (Real Ping + Est. Matching)</span>
                </label>
                <div className="grid grid-cols-2 gap-2 items-end">
                  {numInput(
                    'Matching (ms)',
                    config.extraMatchingMs ?? 60,
                    (v) => onConfigChange({ extraMatchingMs: Math.max(0, Math.min(2000, Math.round(v))) }),
                    { step: '10', min: 0, hint: 'sim' },
                  )}
                  {numInput(
                    'Slippage (pts)',
                    config.slippagePoints ?? 0,
                    (v) => onConfigChange({ slippagePoints: Math.max(0, Math.min(5000, Math.round(v))) }),
                    { step: '10', min: 0, hint: `$${((config.slippagePoints ?? 0) * config.pointSize).toFixed(2)}` },
                  )}
                </div>
                <div className="font-mono text-[9px] text-[#78350F] leading-snug">
                  Ping server real dari MT5 (<code>TERMINAL_PING_LAST</code>). Matching delay &amp; slippage adverse (Market/SL) adalah estimasi simulasi — <strong>tidak ada OrderSend</strong>.
                  {liveTelemetry?.eaPushMs !== null && liveTelemetry?.eaPushMs !== undefined && (
                    <> Push lokal EA→Web: <strong>{liveTelemetry.eaPushMs.toFixed(0)} ms</strong>.</>
                  )}
                </div>
              </div>
            )}

            <div className="p-2 border-2 border-[#121212] bg-[#E7F9F0] text-[9px] font-mono space-y-1">
              <div className="font-black uppercase text-[#059669]">
                {config.brokerSpec ? 'Live Broker Spec (1:1 dari MT5)' : 'Kalibrasi Screenshot MT5 Exness'}
              </div>
              {config.brokerSpec ? (
                <>
                  <div>TickSize: <strong>{config.brokerSpec.tickSize}</strong> | Contract: <strong>{config.brokerSpec.contractSize}</strong></div>
                  <div>TickVal Profit: <strong>{config.brokerSpec.tickValueProfit.toFixed(4)} {spec.unit}</strong></div>
                  <div>TickVal Loss: <strong>{config.brokerSpec.tickValueLoss.toFixed(4)} {spec.unit}</strong></div>
                  <div>Margin/0.01L: <strong>{formatAccountNumber(config.brokerSpec.marginPerLot * 0.01)} {spec.unit}</strong></div>
                  <div>Swap L/S: <strong>{config.brokerSpec.swapLong} / {config.brokerSpec.swapShort}</strong> | SO: <strong>{config.brokerSpec.stopOutLevelPct}%</strong></div>
                  <div>Lot Min/Step/Max: <strong>{config.brokerSpec.minLot} / {config.brokerSpec.lotStep} / {config.brokerSpec.maxBrokerLot}</strong></div>
                  <div>Implied USD/IDR: <strong>Bid {config.usdIdrBid.toFixed(0)} / Ask {config.usdIdrAsk.toFixed(0)}</strong></div>
                </>
              ) : (
                <>
                  <div>Ref: BUY LIMIT 0.01 @ 46594.83</div>
                  <div>TP 46647.44 (5261 pts): <strong>+{formatAccountNumber(screenshotCheck.tp)} {spec.unit}</strong></div>
                  <div>SL 46541.25 (5358 pts): <strong>{formatAccountNumber(screenshotCheck.sl)} {spec.unit}</strong></div>
                </>
              )}
              <div className="text-[#525252]">(Klik Reset agar saldo baru berlaku.)</div>
            </div>
          </>
        )}

        {tab === 'layers' && (
          <>
            {(['BUY', 'SELL'] as MartingaleSide[]).map((side) => {
              const basket = side === 'BUY' ? metrics.buyBasket : metrics.sellBasket;
              if (!basket) return null;
              return (
                <div key={side} className="border-2 border-[#121212] bg-white">
                  <div className={`px-2 py-1 flex items-center justify-between text-white text-[10px] font-black ${side === 'BUY' ? 'bg-[#089981]' : 'bg-[#DC2626]'}`}>
                    <span>{side} Basket ({basket.layers}L • {basket.totalLot.toFixed(2)}L)</span>
                    <button
                      type="button"
                      onClick={() => onManualCloseSide(side)}
                      className="px-1.5 py-0.5 bg-white text-[#121212] text-[9px] font-black uppercase cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="px-2 py-1 bg-[#FAF9F5] border-b border-[#121212] text-[9px] font-mono space-y-0.5">
                    <div>BE/Avg: <strong>{basket.avgEntry.toFixed(digits)}</strong> | Float: <strong className={basket.floatingPnlAccount >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>{basket.floatingPnlAccount >= 0 ? '+' : ''}{formatAccountNumber(basket.floatingPnlAccount)} {spec.unit}</strong></div>
                    {basket.tpPrice !== null && (
                      <div className="text-[#059669]">
                        TP: {basket.tpPrice.toFixed(digits)} (+{formatAccountNumber(basket.tpEstimatedPnlAccount ?? 0)} {spec.unit}, {basket.tpDistancePoints} pts)
                      </div>
                    )}
                    {basket.slPrice !== null && (
                      <div className="text-[#EA580C]">
                        SL: {basket.slPrice.toFixed(digits)} ({formatAccountNumber(basket.slEstimatedPnlAccount ?? 0)} {spec.unit}, {basket.slDistancePoints} pts)
                      </div>
                    )}
                    {basket.nextGridPrice !== null && (
                      <div className="text-[#7C3AED]">
                        Next Grid #{basket.gridLayers + 1}: {basket.nextGridPrice.toFixed(digits)} ({basket.nextGridLot?.toFixed(2)}L)
                      </div>
                    )}
                    {basket.nextStopPrice !== null && (
                      <div className="text-[#0284C7]">
                        Next {side === 'BUY' ? 'BUY STOP' : 'SELL STOP'} #{basket.stopLayers + 1}: {basket.nextStopPrice.toFixed(digits)} ({basket.nextStopLot?.toFixed(2)}L)
                      </div>
                    )}
                  </div>
                  <div className="divide-y divide-[#E5E5E5]">
                    {basket.positions.map((pos) => {
                      const refClose = side === 'BUY' ? metrics.bid : metrics.ask;
                      const pnl = calcPositionPnl(side, pos.openPrice, refClose, pos.lot, config);
                      return (
                        <div key={pos.id} className="px-2 py-1 flex items-center justify-between text-[9px] font-mono">
                          <span className="flex items-center gap-1">
                            <span>#{pos.layer} {pos.lot.toFixed(2)}L @ {pos.openPrice.toFixed(digits)}</span>
                            {pos.entryKind === 'STOP' && (
                              <span className="px-1 bg-[#E0F2FE] text-[#0369A1] text-[7.5px] font-black rounded-sm">STOP</span>
                            )}
                          </span>
                          <span className="flex items-center gap-1">
                            <strong className={pnl.pnlAccount >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
                              {pnl.pnlAccount >= 0 ? '+' : ''}{formatAccountNumber(pnl.pnlAccount, 0)}
                            </strong>
                            <button
                              type="button"
                              onClick={() => onClosePosition(pos.id)}
                              className="p-0.5 hover:bg-[#FDECEC] text-[#DC2626] cursor-pointer"
                              title="Close layer ini"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {state.positions.length === 0 && (
              <div className="p-4 text-center text-[10px] font-mono text-[#525252] border-2 border-dashed border-[#A3A3A3]">
                Belum ada layer terbuka. Klik <strong>Start Bot</strong> atau <strong>BUY / SELL</strong> di atas.
              </div>
            )}
          </>
        )}

        {tab === 'history' && (
          <div className="space-y-1.5">
            <div className="p-1.5 border border-[#121212] bg-white font-mono text-[10px] flex items-center justify-between">
              <span>Realized:</span>
              <strong className={metrics.realizedPnlAccount >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
                {metrics.realizedPnlAccount >= 0 ? '+' : ''}{formatAccountNumber(metrics.realizedPnlAccount)} {spec.unit} ({formatIdr(metrics.realizedPnlIdr)})
              </strong>
            </div>
            {state.history.length === 0 ? (
              <div className="p-4 text-center text-[10px] font-mono text-[#525252] border-2 border-dashed border-[#A3A3A3]">
                Belum ada cycle selesai.
              </div>
            ) : (
              state.history.map((h) => (
                <div key={h.id} className="p-1.5 border border-[#121212] bg-white font-mono text-[9px] space-y-0.5">
                  <div className="flex items-center justify-between font-bold">
                    <span className={h.side === 'BUY' ? 'text-[#059669]' : 'text-[#DC2626]'}>
                      {h.side} {h.layers}L ({h.totalLot.toFixed(2)}L) • {h.reason}
                    </span>
                    <span className={h.pnlAccount >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
                      {h.pnlAccount >= 0 ? '+' : ''}{formatAccountNumber(h.pnlAccount)} {spec.unit}
                    </span>
                  </div>
                  <div className="text-[#525252] flex items-center justify-between">
                    <span>{h.avgEntry.toFixed(2)} → {h.exitPrice.toFixed(2)}</span>
                    <span>{formatIdr(h.pnlIdr)}</span>
                  </div>
                  <div className="text-[#737373] flex items-center justify-between">
                    <span>{h.closeTime.slice(5, 16).replace('T', ' ')}</span>
                    <span className="flex items-center gap-0.5">
                      {h.reason === 'STOP_OUT' || h.reason === 'DD_STOP' ? <AlertTriangle className="w-2.5 h-2.5 text-[#DC2626]" /> : null}
                      MaxDD: {formatAccountNumber(h.maxDrawdownAccount, 0)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
};
