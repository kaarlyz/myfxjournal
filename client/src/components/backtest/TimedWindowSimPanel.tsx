import React, { useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Clock,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  ArrowDownRight,
  X,
} from 'lucide-react';
import {
  MartingaleConfig,
  formatAccountNumber,
  getAccountSpec,
} from './martingaleEngine';
import {
  TimedDirectionMode,
  TimedEmaMode,
  TimedWindowConfig,
  TimedWindowMetrics,
  TimedWindowState,
  formatTimeHm,
  formatTzLabel,
  getEffectiveDirectionMode,
} from './timedWindowEngine';

export interface TimedWindowSimPanelProps {
  symbol: string;
  digits?: number;
  config: TimedWindowConfig;
  acctConfig: MartingaleConfig;
  state: TimedWindowState;
  metrics: TimedWindowMetrics;
  /** Shows safe paper-only badge when user switched terminal header to REAL_MT5 */
  isRealMode?: boolean;
  onConfigChange: (patch: Partial<TimedWindowConfig>) => void;
  onToggleBot: () => void;
  onManualEntry: () => void;
  onManualClose: () => void;
  onReset: () => void;
  defaultExpanded?: boolean;
}

type TimedTab = 'rules' | 'position' | 'history';

export const TimedWindowSimPanel: React.FC<TimedWindowSimPanelProps> = ({
  symbol,
  digits = 2,
  config,
  acctConfig,
  state,
  metrics,
  isRealMode = false,
  onConfigChange,
  onToggleBot,
  onManualEntry,
  onManualClose,
  onReset,
  defaultExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [tab, setTab] = useState<TimedTab>('rules');
  const spec = getAccountSpec(acctConfig);
  const unit = spec.unit;
  const decimals = unit === 'USD' ? 2 : 0;

  const entryStr = formatTimeHm(config.entryHour, config.entryMinute);
  const exitStr = formatTimeHm(config.exitHour, config.exitMinute);
  const dirMode: TimedDirectionMode = getEffectiveDirectionMode(config);
  const emaMode: TimedEmaMode = config.emaMode === 'EMA_CROSS' ? 'EMA_CROSS' : 'PRICE_VS_EMA';
  const emaSlowP = Math.max(2, Math.min(500, Math.round(config.emaPeriod || 50)));
  const emaFastP = Math.max(2, Math.min(emaSlowP - 1, Math.round(config.emaFastPeriod || 20)));

  const parseTimeInput = (val: string, kind: 'entry' | 'exit') => {
    const [hRaw, mRaw] = val.split(':');
    const h = Math.max(0, Math.min(23, Number(hRaw)));
    const m = Math.max(0, Math.min(59, Number(mRaw)));
    if (!Number.isFinite(h) || !Number.isFinite(m)) return;
    if (kind === 'entry') onConfigChange({ entryHour: h, entryMinute: m });
    else onConfigChange({ exitHour: h, exitMinute: m });
  };

  return (
    <div className="flex flex-col bg-[#F4F4F0] text-[#121212] text-xs select-none border-b-2 border-[#121212]">
      {/* Compact Header matching MartingaleSimPanel & PolaNSimPanel */}
      <div className="bg-[#ECFDF5]">
        <div className="px-2 py-1.5 flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${state.isRunning ? 'bg-[#059669] animate-pulse' : 'bg-[#737373]'}`} />
            <Clock className="w-3.5 h-3.5 text-[#065F46] shrink-0" />
            <span className="font-mono font-black text-[10.5px] uppercase tracking-wider truncate">
              {entryStr}→{exitStr}
            </span>
            <span
              className={`px-1 py-0.5 text-[8.5px] font-mono font-black border border-[#121212] shrink-0 ${
                dirMode === 'EMA_TREND'
                  ? 'bg-[#1040C0] text-white'
                  : config.side === 'BUY'
                    ? 'bg-[#059669] text-white'
                    : 'bg-[#DC2626] text-white'
              }`}
            >
              {dirMode === 'EMA_TREND'
                ? `EMA${metrics.resolvedSide === 'BUY' ? '▲' : metrics.resolvedSide === 'SELL' ? '▼' : ''}`
                : config.side}
            </span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleBot}
              className={`h-6 px-2 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] active:translate-y-[1px] active:shadow-none font-mono font-black text-[9.5px] uppercase inline-flex items-center gap-1 cursor-pointer ${
                state.isRunning ? 'bg-[#F59E0B] text-[#121212]' : 'bg-[#059669] text-white'
              }`}
            >
              {state.isRunning ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
              <span>{state.isRunning ? 'Pause' : 'Start'}</span>
            </button>
            <button
              type="button"
              onClick={onReset}
              title="Reset statistik strategi"
              className="h-6 w-6 flex items-center justify-center bg-white hover:bg-[#FFFDEB] border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] active:translate-y-[1px] active:shadow-none cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="px-2 pb-1.5 flex items-center justify-between gap-2 text-[9.5px] font-mono tabular-nums text-[#065F46]">
          <span className="truncate">
            {config.lotMode === 'FIXED' ? `${config.fixedLot.toFixed(2)}L Fix` : `${config.percentValue}% ≈ ${metrics.previewLot.toFixed(2)}L`}
            {' · '}
            {formatTzLabel(config.timezoneOffsetHours).split(' ')[0]} {metrics.localClockLabel}
          </span>
          <span className={`font-black shrink-0 ${metrics.netPnlAccount > 0.01 ? 'text-[#059669]' : metrics.netPnlAccount < -0.01 ? 'text-[#DC2626]' : 'text-[#525252]'}`}>
            {metrics.netPnlAccount > 0 ? '+' : ''}{formatAccountNumber(metrics.netPnlAccount, decimals)} {unit}
          </span>
        </div>
      </div>

      {isRealMode && (
        <div className="px-2 py-1 bg-[#FEF3C7] border-t border-[#121212] text-[9px] font-mono font-bold text-[#92400E]">
          Mode aman: strategi {entryStr}→{exitStr} berjalan di Paper / Backtest terisolasi (tidak mengirim order REAL MT5).
        </div>
      )}

      {expanded && (
        <>
          <div className="grid grid-cols-3 border-t-2 border-b-2 border-[#121212] bg-white font-mono text-[9.5px] font-black uppercase">
            {([
              { id: 'rules', label: 'Aturan' },
              { id: 'position', label: `Posisi (${state.position ? 1 : 0})` },
              { id: 'history', label: `Riwayat (${state.history.length})` },
            ] as const).map((t, idx) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`py-1.5 cursor-pointer transition-colors ${idx > 0 ? 'border-l border-[#121212]' : ''} ${
                  tab === t.id ? 'bg-[#121212] text-[#FFD000]' : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="p-2 space-y-2 max-h-[340px] overflow-y-auto">
            {tab === 'rules' && (
              <>
                {/* Arah Entry: Fixed BUY, Fixed SELL, or Dinamis EMA Trend */}
                <div className="space-y-1">
                  <div className="text-[9.5px] font-black uppercase text-[#525252]">Arah Order</div>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      { id: 'FIXED_BUY' as const, label: 'BUY', activeCls: 'bg-[#059669] text-white shadow-[1px_1px_0px_0px_#121212]' },
                      { id: 'FIXED_SELL' as const, label: 'SELL', activeCls: 'bg-[#DC2626] text-white shadow-[1px_1px_0px_0px_#121212]' },
                      { id: 'EMA_TREND' as const, label: 'EMA', activeCls: 'bg-[#1040C0] text-white shadow-[1px_1px_0px_0px_#121212]' },
                    ]).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onConfigChange({
                            directionMode: opt.id,
                            ...(opt.id === 'FIXED_BUY' ? { side: 'BUY' } : opt.id === 'FIXED_SELL' ? { side: 'SELL' } : {}),
                          })
                        }
                        className={`h-7 border-2 border-[#121212] font-mono font-black text-[10px] uppercase flex items-center justify-center gap-0.5 cursor-pointer ${
                          dirMode === opt.id ? opt.activeCls : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
                        }`}
                      >
                        {opt.id === 'FIXED_BUY' && <ArrowUpRight className="w-3 h-3" />}
                        {opt.id === 'FIXED_SELL' && <ArrowDownRight className="w-3 h-3" />}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>

                  {dirMode === 'EMA_TREND' && (
                    <div className="bg-[#EEF2FF] border-2 border-[#121212] p-1.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-1 font-mono text-[9.5px]">
                        <span className="font-black uppercase text-[#1040C0]">Filter Trend EMA</span>
                        <span
                          className={`px-1 py-0.5 text-[8.5px] font-black border border-[#121212] ${
                            metrics.resolvedSide === 'BUY'
                              ? 'bg-[#D1FAE5] text-[#065F46]'
                              : metrics.resolvedSide === 'SELL'
                                ? 'bg-[#FEE2E2] text-[#991B1B]'
                                : 'bg-[#FEF3C7] text-[#92400E]'
                          }`}
                        >
                          {metrics.resolvedSide === 'BUY' ? '▲ BULL → BUY' : metrics.resolvedSide === 'SELL' ? '▼ BEAR → SELL' : metrics.biasLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1">
                        {([
                          { id: 'PRICE_VS_EMA' as const, label: 'Harga vs EMA' },
                          { id: 'EMA_CROSS' as const, label: 'EMA Cross' },
                        ]).map((em) => (
                          <button
                            key={em.id}
                            type="button"
                            onClick={() => onConfigChange({ emaMode: em.id })}
                            className={`h-6 border border-[#121212] font-mono font-black text-[9px] uppercase cursor-pointer ${
                              emaMode === em.id ? 'bg-[#121212] text-[#FFD000]' : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
                            }`}
                          >
                            {em.label}
                          </button>
                        ))}
                      </div>

                      <div className={`grid ${emaMode === 'EMA_CROSS' ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
                        {emaMode === 'EMA_CROSS' && (
                          <label className="flex flex-col gap-0.5 text-[9px] font-bold uppercase text-[#121212]">
                            <span>EMA Cepat</span>
                            <input
                              type="number"
                              min="2"
                              max={Math.max(2, emaSlowP - 1)}
                              step="1"
                              value={emaFastP}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (Number.isFinite(v) && v >= 2) onConfigChange({ emaFastPeriod: Math.min(emaSlowP - 1, Math.round(v)) });
                              }}
                              className="h-6 px-1.5 font-mono text-[11px] font-bold bg-white border border-[#121212]"
                            />
                          </label>
                        )}
                        <label className="flex flex-col gap-0.5 text-[9px] font-bold uppercase text-[#121212]">
                          <span>{emaMode === 'EMA_CROSS' ? 'EMA Lambat' : 'Periode EMA'}</span>
                          <input
                            type="number"
                            min="3"
                            max="500"
                            step="1"
                            value={emaSlowP}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (Number.isFinite(v) && v >= 3) onConfigChange({ emaPeriod: Math.min(500, Math.round(v)) });
                            }}
                            className="h-6 px-1.5 font-mono text-[11px] font-bold bg-white border border-[#121212]"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        {[20, 50, 100, 200].map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => onConfigChange({ emaPeriod: p, ...(emaFastP >= p ? { emaFastPeriod: Math.max(2, Math.floor(p / 2)) } : {}) })}
                            className={`py-0.5 border border-[#121212] font-mono text-[9px] font-black cursor-pointer ${
                              emaSlowP === p ? 'bg-[#1040C0] text-white' : 'bg-white text-[#121212]'
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                      </div>

                      <div className="font-mono text-[9px] text-[#334155] flex items-center justify-between gap-1 tabular-nums">
                        <span>
                          {emaMode === 'EMA_CROSS'
                            ? `EMA${emaFastP}: ${metrics.emaFast !== null ? metrics.emaFast.toFixed(digits) : '--'}`
                            : 'Candle close terkonfirmasi'}
                        </span>
                        <strong className="text-[#1040C0]">
                          EMA{emaSlowP}: {metrics.emaSlow !== null ? metrics.emaSlow.toFixed(digits) : '--'}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                {/* Jam Entry & Jam Close */}
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex flex-col gap-0.5 text-[9.5px] font-black uppercase text-[#121212]">
                    <span>Jam Entry</span>
                    <input
                      type="time"
                      value={entryStr}
                      onChange={(e) => parseTimeInput(e.target.value, 'entry')}
                      className="h-7 px-1.5 font-mono text-xs font-bold bg-white border-2 border-[#121212] focus:outline-none focus:bg-[#FFFDEB]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-[9.5px] font-black uppercase text-[#121212]">
                    <span>Jam Close</span>
                    <input
                      type="time"
                      value={exitStr}
                      onChange={(e) => parseTimeInput(e.target.value, 'exit')}
                      className="h-7 px-1.5 font-mono text-xs font-bold bg-white border-2 border-[#121212] focus:outline-none focus:bg-[#FFFDEB]"
                    />
                  </label>
                </div>

                {/* Timezone Selector */}
                <label className="flex flex-col gap-0.5 text-[9.5px] font-black uppercase text-[#121212]">
                  <span className="flex items-center justify-between">
                    <span>Zona Waktu</span>
                    <span className="font-mono text-[#059669] normal-case">
                      {metrics.inWindow ? '● DALAM JADWAL' : `○ Jam ${metrics.localClockLabel}`}
                    </span>
                  </span>
                  <select
                    value={config.timezoneOffsetHours}
                    onChange={(e) => onConfigChange({ timezoneOffsetHours: Number(e.target.value) })}
                    className="h-7 px-1.5 font-mono text-[10.5px] font-bold bg-white border-2 border-[#121212] focus:outline-none focus:bg-[#FFFDEB] cursor-pointer"
                  >
                    <option value={7}>WIB (UTC+7) — Jakarta</option>
                    <option value={8}>WITA (UTC+8) — Bali/Makassar</option>
                    <option value={9}>WIT (UTC+9) — Jayapura</option>
                    <option value={0}>UTC (UTC+0)</option>
                    <option value={2}>Broker EET (UTC+2)</option>
                    <option value={3}>Broker EEST (UTC+3)</option>
                  </select>
                </label>

                {/* Lot Sizing Mode: FIXED vs PERCENT */}
                <div className="space-y-1 bg-white border-2 border-[#121212] p-1.5">
                  <div className="flex items-center justify-between text-[9.5px] font-black uppercase">
                    <span>Ukuran Lot</span>
                    <span className="font-mono text-[#1040C0] normal-case">
                      ≈ {metrics.previewLot.toFixed(2)}L ({metrics.previewSizingLabel})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {([
                      { id: 'FIXED', label: 'Lot Fixed' },
                      { id: 'PERCENT', label: 'Persentase (%)' },
                    ] as const).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onConfigChange({ lotMode: m.id })}
                        className={`h-6 border border-[#121212] font-mono font-black text-[9.5px] uppercase cursor-pointer ${
                          config.lotMode === m.id ? 'bg-[#121212] text-[#FFD000]' : 'bg-[#FAF9F5] text-[#121212] hover:bg-[#FFFDEB]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {config.lotMode === 'FIXED' ? (
                    <label className="flex flex-col gap-0.5 text-[9.5px] font-bold uppercase text-[#525252]">
                      <span>Fixed Lot</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={Number.isFinite(config.fixedLot) ? config.fixedLot : 0.01}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v >= 0.01) onConfigChange({ fixedLot: v });
                        }}
                        className="h-7 px-2 font-mono text-xs font-bold bg-[#FAF9F5] border-2 border-[#121212] text-[#121212] focus:outline-none focus:bg-[#FFFDEB]"
                      />
                    </label>
                  ) : (
                    <div className="space-y-1">
                      <label className="flex flex-col gap-0.5 text-[9.5px] font-bold uppercase text-[#525252]">
                        <span>{config.slPoints > 0 ? 'Risk % dari Balance (pakai SL)' : 'Margin % dari Balance (tanpa SL)'}</span>
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          max="100"
                          value={Number.isFinite(config.percentValue) ? config.percentValue : 1}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v) && v >= 0.01) onConfigChange({ percentValue: Math.min(100, v) });
                          }}
                          className="h-7 px-2 font-mono text-xs font-bold bg-[#FAF9F5] border-2 border-[#121212] text-[#121212] focus:outline-none focus:bg-[#FFFDEB]"
                        />
                      </label>
                      <div className="grid grid-cols-4 gap-1">
                        {[0.5, 1, 2, 5].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => onConfigChange({ percentValue: pct })}
                            className={`py-0.5 border border-[#121212] font-mono text-[9px] font-black cursor-pointer ${
                              config.percentValue === pct ? 'bg-[#1040C0] text-white' : 'bg-white text-[#121212]'
                            }`}
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Optional SL / TP */}
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex flex-col gap-0.5 text-[9.5px] font-black uppercase text-[#121212]">
                    <span>SL (pt, 0=OFF)</span>
                    <input
                      type="number"
                      min="0"
                      step="10"
                      value={Number.isFinite(config.slPoints) ? config.slPoints : 0}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 0) onConfigChange({ slPoints: Math.round(v) });
                      }}
                      className="h-7 px-2 font-mono text-xs font-bold bg-white border-2 border-[#121212] focus:outline-none focus:bg-[#FFFDEB]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-[9.5px] font-black uppercase text-[#121212]">
                    <span>TP (pt, 0=OFF)</span>
                    <input
                      type="number"
                      min="0"
                      step="10"
                      value={Number.isFinite(config.tpPoints) ? config.tpPoints : 0}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 0) onConfigChange({ tpPoints: Math.round(v) });
                      }}
                      className="h-7 px-2 font-mono text-xs font-bold bg-white border-2 border-[#121212] focus:outline-none focus:bg-[#FFFDEB]"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 text-[9.5px] font-bold">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.skipWeekends}
                      onChange={(e) => onConfigChange({ skipWeekends: e.target.checked })}
                      className="accent-[#121212]"
                    />
                    <span>Lewati akhir pekan</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.showLinesOnChart}
                      onChange={(e) => onConfigChange({ showLinesOnChart: e.target.checked })}
                      className="accent-[#121212]"
                    />
                    <span>Garis chart</span>
                  </label>
                </div>

                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={Boolean(state.position)}
                    onClick={onManualEntry}
                    className="flex-1 h-7 border-2 border-[#121212] bg-[#1040C0] disabled:opacity-40 text-white font-mono font-black text-[9.5px] uppercase shadow-[1px_1px_0px_0px_#121212] cursor-pointer"
                  >
                    Entry Sekarang
                  </button>
                  <button
                    type="button"
                    disabled={!state.position}
                    onClick={onManualClose}
                    className="flex-1 h-7 border-2 border-[#121212] bg-[#DC2626] disabled:opacity-40 text-white font-mono font-black text-[9.5px] uppercase shadow-[1px_1px_0px_0px_#121212] cursor-pointer"
                  >
                    Tutup Posisi
                  </button>
                </div>
              </>
            )}

            {tab === 'position' && (
              state.position ? (
                <div className="bg-white border-2 border-[#121212] p-2 space-y-1.5 font-mono text-[10.5px]">
                  <div className="flex items-center justify-between">
                    <span className={`px-1.5 py-0.5 text-[9px] font-black border border-[#121212] ${state.position.side === 'BUY' ? 'bg-[#059669] text-white' : 'bg-[#DC2626] text-white'}`}>
                      {state.position.side} {state.position.lot.toFixed(2)}L
                    </span>
                    <button
                      type="button"
                      onClick={onManualClose}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-[#FDECEC] text-[#DC2626] border border-[#DC2626] font-black text-[9px] uppercase cursor-pointer"
                    >
                      <X className="w-3 h-3" /> Close
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[10px]">
                    <div><span className="text-[#64748B]">Symbol:</span> <strong>{symbol}</strong></div>
                    <div><span className="text-[#64748B]">Entry:</span> <strong>{state.position.entryPrice.toFixed(digits)}</strong></div>
                    <div><span className="text-[#64748B]">SL:</span> <strong>{state.position.slPrice ? state.position.slPrice.toFixed(digits) : 'OFF'}</strong></div>
                    <div><span className="text-[#64748B]">TP:</span> <strong>{state.position.tpPrice ? state.position.tpPrice.toFixed(digits) : 'OFF'}</strong></div>
                  </div>
                  <div className="pt-1 border-t border-[#121212]/15 flex items-center justify-between">
                    <span className="text-[9.5px] text-[#64748B]">Floating PnL</span>
                    <strong className={metrics.floatingPnlAccount >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
                      {metrics.floatingPnlAccount >= 0 ? '+' : ''}{formatAccountNumber(metrics.floatingPnlAccount, decimals)} {unit}
                    </strong>
                  </div>
                </div>
              ) : (
                <div className="bg-white border-2 border-dashed border-[#121212]/40 p-3 text-center font-mono text-[10px] text-[#525252]">
                  Belum ada posisi terbuka.<br />
                  <span className="text-[#121212] font-bold">{state.statusNote}</span>
                </div>
              )
            )}

            {tab === 'history' && (
              state.history.length === 0 ? (
                <div className="bg-white border-2 border-dashed border-[#121212]/40 p-3 text-center font-mono text-[10px] text-[#525252]">
                  Belum ada trade selesai ({entryStr}→{exitStr}).
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="px-1.5 py-1 bg-white border border-[#121212] flex items-center justify-between font-mono text-[9.5px]">
                    <span>W/L: <strong>{metrics.wins}/{metrics.losses}</strong> ({metrics.winRatePct.toFixed(0)}%)</span>
                    <strong className={state.realizedPnlAccount >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
                      {state.realizedPnlAccount >= 0 ? '+' : ''}{formatAccountNumber(state.realizedPnlAccount, decimals)} {unit}
                    </strong>
                  </div>
                  {state.history.slice(0, 30).map((t) => (
                    <div key={t.id} className="bg-white border border-[#121212] px-2 py-1 font-mono text-[9.5px] flex items-center justify-between gap-1">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className={`font-black ${t.side === 'BUY' ? 'text-[#059669]' : 'text-[#DC2626]'}`}>{t.side} {t.lot.toFixed(2)}L</span>
                          <span className="text-[8.5px] px-1 bg-[#F4F4F0] border border-[#121212]/30">{t.reason}</span>
                        </div>
                        <div className="text-[8.5px] text-[#64748B] truncate">
                          {t.entryPrice.toFixed(digits)} → {t.exitPrice.toFixed(digits)}
                          {t.signalNote ? ` · ${t.signalNote}` : ''}
                        </div>
                      </div>
                      <strong className={`shrink-0 ${t.pnlAccount >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}`}>
                        {t.pnlAccount >= 0 ? '+' : ''}{formatAccountNumber(t.pnlAccount, decimals)}
                      </strong>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        </>
      )}
    </div>
  );
};
