import React, { useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Box,
  Sparkles,
  CheckCircle2,
  XCircle,
  X,
  ChevronDown,
  ChevronUp,
  Target,
  AlertTriangle,
} from 'lucide-react';
import {
  MartingaleConfig,
  formatAccountNumber,
  formatIdr,
  getAccountSpec,
} from './martingaleEngine';
import {
  PolaNBox,
  PolaNConfig,
  PolaNMetrics,
  PolaNState,
  getPolaNSymbolPreset,
} from './polaNEngine';

export interface PolaNSimPanelProps {
  symbol: string;
  timeframe: string;
  digits?: number;
  config: PolaNConfig;
  acctConfig: MartingaleConfig;
  state: PolaNState;
  box: PolaNBox | null;
  metrics: PolaNMetrics;
  onConfigChange: (patch: Partial<PolaNConfig>) => void;
  onToggleBot: () => void;
  onArmNow: () => void;
  onDrawBox: () => void;
  onAskAi: () => void;
  onCancelPending: (orderId: string) => void;
  onClosePosition: (posId: string) => void;
  onReset: () => void;
  defaultExpanded?: boolean;
}

type PolaNTab = 'box' | 'rules' | 'orders' | 'log';

export const PolaNSimPanel: React.FC<PolaNSimPanelProps> = ({
  symbol,
  timeframe,
  digits = 2,
  config,
  acctConfig,
  state,
  box,
  metrics,
  onConfigChange,
  onToggleBot,
  onArmNow,
  onDrawBox,
  onAskAi,
  onCancelPending,
  onClosePosition,
  onReset,
  defaultExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [tab, setTab] = useState<PolaNTab>('box');
  const spec = getAccountSpec(acctConfig);
  const preset = getPolaNSymbolPreset(symbol, timeframe, box?.lastClosedPrice || 0);
  const fmtPx = (v: number | null | undefined) =>
    v !== null && v !== undefined && Number.isFinite(v) ? v.toFixed(digits) : '--';

  const modeBadge = (m: PolaNBox['mode']) => {
    if (m === 'SINGLE_BUY_STOP') return { text: 'BUY STOP', cls: 'bg-[#059669] text-white' };
    if (m === 'SINGLE_SELL_STOP') return { text: 'SELL STOP', cls: 'bg-[#DC2626] text-white' };
    return { text: 'OCO STRADDLE', cls: 'bg-[#1040C0] text-white' };
  };

  const numInput = (
    label: string,
    value: number,
    onChange: (val: number) => void,
    opts?: { step?: string; min?: number; hint?: string },
  ) => (
    <label className="flex flex-col gap-0.5 text-[10px] font-bold uppercase tracking-wider text-[#121212]">
      <span className="flex items-center justify-between gap-1">
        <span>{label}</span>
        {opts?.hint && <span className="font-mono normal-case text-[#525252]">{opts.hint}</span>}
      </span>
      <input
        type="number"
        step={opts?.step ?? 'any'}
        min={opts?.min}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        className="w-full h-7 px-2 font-mono text-xs font-bold bg-white border-2 border-[#121212] text-[#121212] focus:outline-none focus:bg-[#FFFDEB]"
      />
    </label>
  );

  const pendingHead = state.pendingOrders[0] ?? null;
  const activeCount = state.pendingOrders.length + state.positions.length;
  const floatPos = metrics.floatingPnlAccount >= 0;

  return (
    <div className="flex flex-col bg-[#F4F4F0] text-[#121212] text-xs select-none border-b-2 border-[#121212]">
      {/* Compact Header matching MartingaleSimPanel */}
      <div className="bg-[#EEF2FF]">
        <div className="px-2 py-1.5 flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1.5 min-w-0 cursor-pointer text-left"
            title="Buka / tutup pengaturan Bot Pola N Baku"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                state.isRunning ? 'bg-[#059669] animate-pulse' : 'bg-[#737373]'
              }`}
            />
            <span className="font-black text-[10.5px] uppercase tracking-wider truncate">
              Pola N Baku
            </span>
            {box && (
              <span className={`px-1 py-0.2 border border-[#121212] font-mono text-[8.5px] font-black uppercase shrink-0 ${modeBadge(box.mode).cls}`}>
                {box.mode === 'STRADDLE_OCO' ? 'OCO' : box.mode === 'SINGLE_BUY_STOP' ? 'B-STP' : 'S-STP'}
              </span>
            )}
            {pendingHead && (
              <span className="px-1 py-0.2 bg-[#FEF3C7] border border-[#121212] text-[#92400E] font-mono text-[8.5px] font-black shrink-0">
                {pendingHead.barsWaited}/{pendingHead.maxBars}b
              </span>
            )}
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0 text-[#121212]" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#121212]" />
            )}
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!state.isRunning) setExpanded(true);
                onToggleBot();
              }}
              className={`h-6 px-2 flex items-center gap-1 border border-[#121212] shadow-[1px_1px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-[9.5px] font-black uppercase cursor-pointer ${
                state.isRunning ? 'bg-[#F59E0B] text-[#121212]' : 'bg-[#1040C0] text-white'
              }`}
              title={state.isRunning ? 'Pause Bot Pola N' : 'Mulai Auto Pola N Baku'}
            >
              {state.isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{state.isRunning ? 'Pause' : 'Start'}</span>
            </button>
            <button
              type="button"
              onClick={onDrawBox}
              className={`h-6 px-1.5 flex items-center gap-0.5 border border-[#121212] text-[9.5px] font-black uppercase cursor-pointer ${
                config.showLinesOnChart ? 'bg-[#FFD000] text-[#121212]' : 'bg-white text-[#525252] hover:bg-[#F4F4F0]'
              }`}
              title={config.showLinesOnChart ? 'Sembunyikan indikator live Pola N di chart' : 'Tampilkan indikator live Pola N di chart'}
            >
              <Box className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onReset}
              className="h-6 w-6 flex items-center justify-center border border-[#121212] bg-white hover:bg-[#FDECEC] text-[#DC2626] cursor-pointer"
              title="Reset State Pola N"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="px-2 pb-1.5 flex items-center justify-between gap-2 font-mono text-[9.5px] tabular-nums">
          <span className="text-[#525252] truncate">
            RR <strong>1:{config.rrRatio}</strong> • Exp <strong>{config.maxPendingBars}b</strong>
            {box ? ` • Pos ${Math.round(box.posRatioClamped * 100)}%` : ''}
          </span>
          <span className={`font-black shrink-0 ${state.positions.length > 0 ? (floatPos ? 'text-[#059669]' : 'text-[#DC2626]') : 'text-[#1040C0]'}`}>
            {state.positions.length > 0
              ? `${floatPos ? '+' : ''}${formatAccountNumber(metrics.floatingPnlAccount, 0)} ${spec.unit}`
              : `${metrics.netR >= 0 ? '+' : ''}${metrics.netR.toFixed(1)}R`}
          </span>
        </div>
        {(state.isRunning || state.pendingOrders.length > 0 || state.positions.length > 0) && !expanded && (
          <div className="px-2 pb-1.5 font-mono text-[8.5px] font-bold text-[#1040C0] truncate" title={state.statusNote}>
            ● {state.statusNote}
          </div>
        )}
      </div>

      {expanded && (
        <>
          <div className="grid grid-cols-4 border-y-2 border-[#121212] bg-white">
            {([
              ['box', 'Box'],
              ['rules', 'Aturan'],
              ['orders', `Ord (${activeCount})`],
              ['log', `Log (${state.logs.length})`],
            ] as Array<[PolaNTab, string]>).map(([id, label]) => (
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

          <div className="max-h-[420px] overflow-y-auto p-2.5 space-y-2.5">
            {tab === 'box' && (
              <>
                {box ? (
                  <div className="p-2 bg-white border-2 border-[#121212] space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[9.5px] font-black uppercase text-[#121212]">
                        Bounding Box ({timeframe})
                      </span>
                      <span className={`px-1.5 py-0.5 text-[9px] font-black uppercase border border-[#121212] ${modeBadge(box.mode).cls}`}>
                        {modeBadge(box.mode).text}
                      </span>
                    </div>

                    {/* Visual 0% — 35% — 65% — 100% bar */}
                    <div className="space-y-0.5">
                      <div className="relative h-4 border-2 border-[#121212] bg-gradient-to-r from-[#FEE2E2] via-[#E0E7FF] to-[#D1FAE5]">
                        <div className="absolute top-0 bottom-0 left-[35%] w-[1px] bg-[#121212]/60" />
                        <div className="absolute top-0 bottom-0 left-[65%] w-[1px] bg-[#121212]/60" />
                        <div
                          className="absolute top-0 bottom-0 w-1.5 -ml-0.5 bg-[#121212]"
                          style={{ left: `${box.posRatioClamped * 100}%` }}
                          title={`Posisi harga: ${(box.posRatio * 100).toFixed(1)}%`}
                        />
                      </div>
                      <div className="flex justify-between font-mono text-[8.5px] text-[#525252]">
                        <span>0% l_c</span>
                        <span>35%</span>
                        <strong className="text-[#121212]">{(box.posRatio * 100).toFixed(0)}%</strong>
                        <span>65%</span>
                        <span>h_b 100%</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1 font-mono text-[9.5px] text-center">
                      <div className="p-1 bg-[#E7F9F0] border border-[#121212]">
                        <div className="text-[8px] text-[#065F46] font-bold">ATAP h_b</div>
                        <div className="font-black">{fmtPx(box.hb)}</div>
                      </div>
                      <div className="p-1 bg-[#F4F4F0] border border-[#121212]">
                        <div className="text-[8px] text-[#525252] font-bold">SPAN</div>
                        <div className="font-black">{fmtPx(box.span)}</div>
                      </div>
                      <div className="p-1 bg-[#FDECEC] border border-[#121212]">
                        <div className="text-[8px] text-[#991B1B] font-bold">LANTAI l_c</div>
                        <div className="font-black">{fmtPx(box.lc)}</div>
                      </div>
                    </div>

                    {(box.mode === 'SINGLE_BUY_STOP' || box.mode === 'STRADDLE_OCO') && (
                      <div className="px-1.5 py-1 bg-[#F0FDF4] border border-[#059669] font-mono text-[9px] flex items-center justify-between">
                        <strong className="text-[#065F46]">BUY STOP</strong>
                        <span>{fmtPx(box.buyEntry)} | SL {fmtPx(box.buySl)} | TP {fmtPx(box.buyTp)}</span>
                      </div>
                    )}
                    {(box.mode === 'SINGLE_SELL_STOP' || box.mode === 'STRADDLE_OCO') && (
                      <div className="px-1.5 py-1 bg-[#FEF2F2] border border-[#DC2626] font-mono text-[9px] flex items-center justify-between">
                        <strong className="text-[#991B1B]">SELL STOP</strong>
                        <span>{fmtPx(box.sellEntry)} | SL {fmtPx(box.sellSl)} | TP {fmtPx(box.sellTp)}</span>
                      </div>
                    )}

                    {box.alreadyBroken && (
                      <div className="p-1.5 bg-[#FEF3C7] border border-[#D97706] font-mono text-[9px] text-[#92400E] flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>
                          Harga sudah tembus {box.posRatio > 1 ? 'atap h_b' : 'lantai l_c'} ({(box.posRatio * 100).toFixed(0)}%) — tunggu kotak baru (auto-arm ditahan).
                        </span>
                      </div>
                    )}

                    {box.isRolloverWib && (
                      <div className="p-1.5 bg-[#FEF3C7] border border-[#D97706] font-mono text-[9px] text-[#92400E] flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>Jam Rollover Bursa (04:00–06:00 WIB) — hindari entry baru.</span>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={onArmNow}
                        className="h-7 px-1 bg-[#089981] hover:bg-[#059669] text-white border-2 border-[#121212] font-mono text-[9.5px] font-black uppercase flex items-center justify-center gap-1 cursor-pointer"
                        title="Pasang pending Stop order Pola N sesuai kotak saat ini"
                      >
                        <Target className="w-3 h-3" />
                        <span>Pasang</span>
                      </button>
                      <button
                        type="button"
                        onClick={onDrawBox}
                        className={`h-7 px-1 border-2 border-[#121212] font-mono text-[9.5px] font-black uppercase flex items-center justify-center gap-1 cursor-pointer ${
                          config.showLinesOnChart ? 'bg-[#FFD000] text-[#121212]' : 'bg-white text-[#121212] hover:bg-[#F4F4F0]'
                        }`}
                        title="Toggle indikator live Pola N di chart"
                      >
                        <Box className="w-3 h-3" />
                        <span>{config.showLinesOnChart ? 'Indik ON' : 'Indik OFF'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={onAskAi}
                        className="h-7 px-1 bg-[#1040C0] hover:bg-[#0D3399] text-white border-2 border-[#121212] font-mono text-[9.5px] font-black uppercase flex items-center justify-center gap-1 cursor-pointer"
                        title="Minta AI menilai konteks makro Pola N Baku"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Tanya AI</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-white border-2 border-dashed border-[#A3A3A3] text-center font-mono text-[10px] text-[#525252]">
                    Belum cukup candle terkonfirmasi untuk membentuk kotak <strong>h_b / l_c</strong>.
                  </div>
                )}

                {/* Preset PDF Banner */}
                <div className="p-2 bg-[#FFFBEB] border-2 border-[#121212] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[9.5px] font-black uppercase text-[#92400E]">
                      {preset.label}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onConfigChange({
                          slBufferPrice: preset.slBufferPrice,
                          minSpanPrice: preset.minSpanPrice,
                          maxSpanPrice: preset.maxSpanPrice,
                          rrRatio: preset.rrRatio,
                          useSpanFilter: preset.minSpanPrice > 0,
                        })
                      }
                      className="px-1.5 py-0.5 bg-white border border-[#121212] font-mono text-[8.5px] font-black uppercase hover:bg-[#FFD000] cursor-pointer shrink-0"
                    >
                      Pakai Preset
                    </button>
                  </div>
                  <div className="font-mono text-[8.5px] text-[#78350F]">{preset.note}</div>
                </div>

                {/* 6-Item Blueprint Checklist */}
                {box && (
                  <div className="p-2 bg-white border-2 border-[#121212] space-y-1">
                    <div className="font-mono text-[9.5px] font-black uppercase text-[#121212]">
                      Checklist 6 Aturan Baku ({box.checklist.filter((c) => c.ok).length}/6)
                    </div>
                    {box.checklist.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-1 font-mono text-[9px]">
                        <span className="flex items-center gap-1 min-w-0 truncate">
                          {item.ok ? (
                            <CheckCircle2 className="w-3 h-3 text-[#059669] shrink-0" />
                          ) : (
                            <XCircle className="w-3 h-3 text-[#DC2626] shrink-0" />
                          )}
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="text-[#525252] shrink-0">{item.detail}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="font-mono text-[9px] text-[#404040] truncate" title={state.statusNote}>
                  {state.statusNote}
                </div>
              </>
            )}

            {tab === 'rules' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {numInput('Target RR (1:X)', config.rrRatio, (v) => onConfigChange({ rrRatio: Math.max(0.5, v) }), { step: '0.1', min: 0.5, hint: `BE ${(100 / (1 + Math.max(0.1, config.rrRatio))).toFixed(0)}%` })}
                  {numInput('SL Buffer', config.slBufferPrice, (v) => onConfigChange({ slBufferPrice: Math.max(0, v) }), { step: '0.1', min: 0 })}
                  {numInput('Pivot Radius', config.pivotRadius, (v) => onConfigChange({ pivotRadius: Math.max(1, Math.min(5, Math.round(v))) }), { step: '1', min: 1, hint: '1=baku' })}
                  {numInput('Expired (bars)', config.maxPendingBars, (v) => onConfigChange({ maxPendingBars: Math.max(1, Math.min(100, Math.round(v))) }), { step: '1', min: 1, hint: '12-15' })}
                </div>

                <div className="p-2 border-2 border-[#121212] bg-white space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase">Lot Mode</span>
                    <div className="flex gap-1">
                      {([
                        ['risk_pct', 'Risk %'],
                        ['fixed', 'Fixed Lot'],
                      ] as const).map(([m, label]) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => onConfigChange({ lotMode: m })}
                          className={`px-2 py-0.5 text-[9px] font-bold uppercase border border-[#121212] cursor-pointer ${
                            config.lotMode === m ? 'bg-[#121212] text-white' : 'bg-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {config.lotMode === 'risk_pct'
                    ? numInput('Risk per Trade (%)', config.riskPercent, (v) => onConfigChange({ riskPercent: Math.max(0.1, Math.min(10, v)) }), { step: '0.1', min: 0.1, hint: 'Prop: 0.5%' })
                    : numInput('Fixed Lot', config.fixedLot, (v) => onConfigChange({ fixedLot: Math.max(0.01, v) }), { step: '0.01', min: 0.01 })}
                </div>

                <div className="p-2 border-2 border-[#121212] bg-white space-y-2">
                  <label className="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.useSpanFilter}
                      onChange={(e) => onConfigChange({ useSpanFilter: e.target.checked })}
                    />
                    <span>Filter Rentang Kotak (Min / Max Span)</span>
                  </label>
                  {config.useSpanFilter && (
                    <div className="grid grid-cols-2 gap-2">
                      {numInput('Min Span', config.minSpanPrice, (v) => onConfigChange({ minSpanPrice: Math.max(0, v) }), { min: 0 })}
                      {numInput('Max Span', config.maxSpanPrice, (v) => onConfigChange({ maxSpanPrice: Math.max(0, v) }), { min: 0 })}
                    </div>
                  )}
                </div>

                <div className="space-y-1 text-[10px] font-bold">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={config.enableNarrowerInvalidation} onChange={(e) => onConfigChange({ enableNarrowerInvalidation: e.target.checked })} />
                    <span>Batal instan jika swing baru lebih sempit</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={config.enableStraddleOco} onChange={(e) => onConfigChange({ enableStraddleOco: e.target.checked })} />
                    <span>Straddle OCO di zona tengah (35%–65%)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={config.skipRolloverWib} onChange={(e) => onConfigChange({ skipRolloverWib: e.target.checked })} />
                    <span>Skip jam Rollover 04:00–06:00 WIB</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={config.autoRearm} onChange={(e) => onConfigChange({ autoRearm: e.target.checked })} />
                    <span>Auto-pasang kotak baru setelah selesai</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={config.showLinesOnChart} onChange={(e) => onConfigChange({ showLinesOnChart: e.target.checked })} />
                    <span>Tampilkan garis h_b / l_c / Stop / SL / TP</span>
                  </label>
                </div>
              </>
            )}

            {tab === 'orders' && (
              <div className="space-y-2">
                {state.positions.map((pos) => (
                  <div key={pos.id} className="p-2 bg-white border-2 border-[#121212] font-mono text-[9.5px] space-y-1">
                    <div className="flex items-center justify-between">
                      <strong className={pos.side === 'BUY' ? 'text-[#059669]' : 'text-[#DC2626]'}>
                        OPEN {pos.side} {pos.lot}L
                      </strong>
                      <button
                        type="button"
                        onClick={() => onClosePosition(pos.id)}
                        className="px-1.5 py-0.5 bg-[#FDECEC] border border-[#DC2626] text-[#991B1B] text-[9px] font-black cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div>Entry {fmtPx(pos.openPrice)} | SL {fmtPx(pos.slPrice)} | TP {fmtPx(pos.tpPrice)}</div>
                    <div className="text-[#525252]">
                      Float:{' '}
                      <strong className={floatPos ? 'text-[#059669]' : 'text-[#DC2626]'}>
                        {floatPos ? '+' : ''}{formatAccountNumber(metrics.floatingPnlAccount)} {spec.unit} ({formatIdr(metrics.floatingPnlIdr)})
                      </strong>
                    </div>
                  </div>
                ))}

                {state.pendingOrders.map((ord) => (
                  <div key={ord.id} className="p-2 bg-[#F0F9FF] border-2 border-[#121212] font-mono text-[9.5px] space-y-0.5">
                    <div className="flex items-center justify-between">
                      <strong className={ord.orderType === 'BUY_STOP' ? 'text-[#0369A1]' : 'text-[#B45309]'}>
                        {ord.orderType.replace('_', ' ')} {ord.lot}L
                      </strong>
                      <button
                        type="button"
                        onClick={() => onCancelPending(ord.id)}
                        className="p-0.5 hover:bg-[#FDECEC] text-[#DC2626] cursor-pointer"
                        title="Batalkan pending order"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <div>@ {fmtPx(ord.entryPrice)} | SL {fmtPx(ord.slPrice)} | TP {fmtPx(ord.tpPrice)}</div>
                    <div className="text-[#525252]">
                      Expired: <strong>{ord.barsWaited}/{ord.maxBars} bar</strong> • {ord.mode === 'STRADDLE_OCO' ? 'OCO Aktif' : 'Single'}
                    </div>
                  </div>
                ))}

                {activeCount === 0 && (
                  <div className="p-4 text-center text-[10px] font-mono text-[#525252] border-2 border-dashed border-[#A3A3A3]">
                    Belum ada pending / posisi Pola N aktif.
                  </div>
                )}
              </div>
            )}

            {tab === 'log' && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-3 gap-1 font-mono text-[9px] text-center">
                  <div className="p-1 bg-white border border-[#121212]">
                    <div className="text-[#525252]">WR / BE</div>
                    <strong className={metrics.alphaPct >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
                      {metrics.winRatePct.toFixed(1)}% / {metrics.breakEvenWinRatePct.toFixed(0)}%
                    </strong>
                  </div>
                  <div className="p-1 bg-white border border-[#121212]">
                    <div className="text-[#525252]">PF / EXP</div>
                    <strong>{metrics.profitFactor.toFixed(2)} / {metrics.expectancyR >= 0 ? '+' : ''}{metrics.expectancyR.toFixed(2)}R</strong>
                  </div>
                  <div className="p-1 bg-white border border-[#121212]">
                    <div className="text-[#525252]">MDD / EXP</div>
                    <strong>-{metrics.maxDrawdownR.toFixed(1)}R / {metrics.expiredCount}x</strong>
                  </div>
                </div>

                {state.logs.length === 0 ? (
                  <div className="p-4 text-center text-[10px] font-mono text-[#525252] border-2 border-dashed border-[#A3A3A3]">
                    Belum ada riwayat trade / expired rule.
                  </div>
                ) : (
                  state.logs.map((l) => (
                    <div key={l.id} className="p-1.5 bg-white border border-[#121212] font-mono text-[9px] space-y-0.5">
                      <div className="flex items-center justify-between font-bold">
                        <span className={l.kind === 'EXPIRED' ? 'text-[#B45309]' : (l.pnlAccount >= 0 ? 'text-[#059669]' : 'text-[#DC2626]')}>
                          {l.orderType.replace('_', ' ')} • {l.reason}
                        </span>
                        {l.kind === 'TRADE' ? (
                          <span className={l.pnlAccount >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
                            {l.rMultiple >= 0 ? '+' : ''}{l.rMultiple.toFixed(2)}R
                          </span>
                        ) : (
                          <span className="text-[#737373]">{l.barsHeld}b</span>
                        )}
                      </div>
                      <div className="text-[#525252] truncate">
                        {l.kind === 'TRADE'
                          ? `${fmtPx(l.entryPrice)} → ${fmtPx(l.exitPrice)} | ${l.pnlAccount >= 0 ? '+' : ''}${formatAccountNumber(l.pnlAccount, 0)} ${spec.unit}`
                          : l.note || `Dibatalkan pada ${fmtPx(l.entryPrice)}`}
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
