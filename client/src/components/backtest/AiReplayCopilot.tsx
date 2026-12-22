import React, { useState } from 'react';
import {
  Sparkles,
  Brain,
  RefreshCw,
  Zap,
  Check,
  ArrowUpRight,
  ArrowDownRight,
  AlertTriangle,
  ShieldCheck,
  Play,
  SlidersHorizontal,
  Send,
  Copy,
  Plug,
  Volume2,
  VolumeX,
  Bell,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Card, CardBody } from '../ui/Card';
import { apiUrl, defaultHeaders } from '../../utils/api';
import { parseCustomAiCommand } from '../../utils/aiChartAgent';
import {
  isTradeSoundEnabled,
  setTradeSoundEnabled,
  playTradeSound,
  requestBrowserNotifPermission,
  isBrowserNotifEnabled,
} from '../../utils/tradeSounds';

export interface AiCopilotSignal {
  action: 'BUY' | 'SELL' | 'WAIT';
  orderType?: 'MARKET' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP' | null;
  confidence: number;
  setupName: string;
  reasoning: string;
  technicalEvaluation?: string;
  entryPrice: number | null;
  slPrice: number | null;
  tpPrice: number | null;
  plannedRR: number | null;
  riskPercent: number | null;
  slDistancePips: number | null;
}

interface AiReplayCopilotProps {
  symbol: string;
  timeframe: string;
  currentPrice: number;
  candles: Array<{ time: any; open: number; high: number; low: number; close: number; volume?: number }>;
  balance: number;
  recentTrades?: any[];
  onApplySignal: (signal: AiCopilotSignal) => void;
  onExecuteMarket?: (params: { side: 'LONG' | 'SHORT'; entryPrice: number; slPrice?: number | null; tpPrice?: number | null; riskPercent?: number | null }) => void;
  onPlacePending?: (params: { side: 'LONG' | 'SHORT'; orderType: string; price: number; slPrice?: number | null; tpPrice?: number | null; riskPercent?: number | null }) => void;
  onClose?: () => void;
  className?: string;

  // Native Charting + MCP Bridge Props
  onAddDrawings?: (drawings: any[]) => void;
  onClearDrawings?: () => void;
  isLiveRealMode?: boolean;
  mcpEnabled?: boolean;
  onToggleMcp?: (on: boolean) => void;
  mcpStatus?: {
    chartConnected: boolean;
    mcpActiveRecently: boolean;
    pendingCount: number;
    mcpScriptPath?: string;
    recentCommands?: Array<{ id: string; type: string; status: string; source: string }>;
  } | null;

  // Auto-Pilot Props
  isAutoPilotActive?: boolean;
  onToggleAutoPilot?: (active: boolean) => void;
  autoPilotSpeed?: number;
  onChangeAutoPilotSpeed?: (speed: number) => void;
  autoPilotStatusLog?: string;
  initialStrategyBias?: 'ALL' | 'SMC_FVG' | 'TREND_PULLBACK' | 'BREAKOUT' | 'POLA_N';
}

export function AiReplayCopilot({
  symbol,
  timeframe,
  currentPrice,
  candles,
  balance,
  recentTrades = [],
  onApplySignal,
  onExecuteMarket,
  onPlacePending,
  onClose,
  className = '',
  onAddDrawings,
  onClearDrawings,
  isLiveRealMode = false,
  mcpEnabled = false,
  onToggleMcp,
  mcpStatus = null,
  isAutoPilotActive = false,
  onToggleAutoPilot,
  autoPilotSpeed = 1000,
  onChangeAutoPilotSpeed,
  autoPilotStatusLog = '',
  initialStrategyBias,
}: AiReplayCopilotProps) {
  const [copilotTab, setCopilotTab] = useState<'agent' | 'mcp'>('agent');
  const [customCmd, setCustomCmd] = useState<string>('');
  const [cmdLoading, setCmdLoading] = useState<boolean>(false);
  const [cmdEngineLabel, setCmdEngineLabel] = useState<string>('AGY AI');
  const [cmdLog, setCmdLog] = useState<Array<{ cmd: string; reply: string; engine: string; isError?: boolean }>>([]);
  const [autoExecCmd, setAutoExecCmd] = useState<boolean>(!isLiveRealMode);
  const [copiedMcp, setCopiedMcp] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(isTradeSoundEnabled);
  const [notifEnabled, setNotifEnabled] = useState<boolean>(isBrowserNotifEnabled);
  const [loading, setLoading] = useState(false);
  const [signal, setSignal] = useState<AiCopilotSignal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appliedToast, setAppliedToast] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [autoRecalibrate, setAutoRecalibrate] = useState<boolean>(true);

  // Trader Preferences State
  const [minRR, setMinRR] = useState<number>(1.5);
  const [riskPercent, setRiskPercent] = useState<number>(1.0);
  const [strategyBias, setStrategyBias] = useState<'ALL' | 'SMC_FVG' | 'TREND_PULLBACK' | 'BREAKOUT' | 'POLA_N'>(initialStrategyBias ?? 'ALL');

  React.useEffect(() => {
    if (initialStrategyBias) {
      setStrategyBias(initialStrategyBias);
      if (initialStrategyBias === 'POLA_N') setMinRR(1.5);
    }
  }, [initialStrategyBias]);

  // Compute Live Market R:R if signal active
  const liveMarketRR = React.useMemo(() => {
    if (!signal || signal.action === 'WAIT' || !signal.slPrice || !signal.tpPrice) return null;
    const side = signal.action === 'BUY' ? 'LONG' : 'SHORT';
    const liveRisk = side === 'LONG' ? currentPrice - signal.slPrice : signal.slPrice - currentPrice;
    const liveReward = side === 'LONG' ? signal.tpPrice - currentPrice : currentPrice - signal.tpPrice;
    if (liveRisk <= 0 || liveReward <= 0) return { isValid: false, rr: 0, liveRisk, liveReward };
    const rr = liveReward / liveRisk;
    return { isValid: rr >= 1.0, rr, liveRisk, liveReward };
  }, [signal, currentPrice]);

  const isPullbackLimitSetup = React.useMemo(() => {
    if (!signal || signal.action === 'WAIT' || !signal.entryPrice) return false;
    const isPendingType =
      signal.orderType === 'BUY_LIMIT' ||
      signal.orderType === 'SELL_LIMIT' ||
      signal.orderType === 'BUY_STOP' ||
      signal.orderType === 'SELL_STOP';
    const priceDiff = Math.abs(signal.entryPrice - currentPrice);
    return isPendingType || priceDiff > (currentPrice * 0.0005);
  }, [signal, currentPrice]);

  const runChartScan = async () => {
    setLoading(true);
    setError(null);
    setAppliedToast(null);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const recentCandles = candles.slice(-120);
      const endpointUrl = apiUrl('/ai/analyze-chart');
      console.log('[AI Copilot] Requesting:', endpointUrl);

      const formattedRecentTrades = (recentTrades || []).map((t: any) => ({
        side: t.side,
        entryPrice: t.entryPrice,
        exitPrice: t.exitPrice ?? undefined,
        pnl: t.pnl ?? t.netPnlUsd ?? undefined,
        status: t.status === 'CLOSED'
          ? ((t.pnl ?? 0) > 0 ? 'WIN' : (t.pnl ?? 0) < 0 ? 'LOSS' : 'BE')
          : (t.status || 'OPEN'),
        exitReason: t.exitReason ?? undefined,
        setupName: t.setupTag ?? t.setupName ?? undefined,
      }));

      const res = await fetch(endpointUrl, {
        method: 'POST',
        headers: defaultHeaders({ 'Content-Type': 'application/json' }),
        signal: controller.signal,
        body: JSON.stringify({
          symbol,
          timeframe,
          currentPrice,
          recentCandles,
          balance,
          language: 'id',
          minRR,
          riskPercent,
          strategyBias,
          recentTrades: formattedRecentTrades
        })
      });

      const text = await res.text();
      let json: any;
      try {
        json = JSON.parse(text);
      } catch (parseErr) {
        throw new Error('Gagal terhubung ke AGY AI Backend. Periksa koneksi server.');
      }

      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to generate AI Copilot signal');
      }

      setSignal(json.signal);
    } catch (err: any) {
      if (err.name === 'AbortError') {
        setError('Request AGY AI Copilot mengalami timeout (>30 detik). Silakan coba lagi.');
      } else {
        setError(err.message || 'Connection error with AI Copilot');
      }
    } finally {
      clearTimeout(timeoutId);
      setLoading(false);
    }
  };

  const handleApply = () => {
    if (!signal || signal.action === 'WAIT') return;
    onApplySignal({
      ...signal,
      riskPercent: signal.riskPercent ?? riskPercent,
      plannedRR: signal.plannedRR ?? minRR
    });
    setAppliedToast('✅ Sinyal AI Diterapkan! Parameter OrderPanel terisi otomatis.');
    setTimeout(() => setAppliedToast(null), 4000);
  };

  const mcpScriptPath =
    mcpStatus?.mcpScriptPath || '<PATH_TO_REPO>/server/integrations/mcp/replayfx-chart-mcp.mjs';

  const mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        'replayfx-chart': {
          command: 'node',
          args: [mcpScriptPath],
          env: {
            REPLAYFX_API_URL: 'http://127.0.0.1:5000',
            REPLAYFX_API_TOKEN: 'replayfx_secret_token_123',
          },
        },
      },
    },
    null,
    2,
  );

  const runCustomCommand = async (overrideText?: string, forceLocal = false) => {
    const text = (overrideText ?? customCmd).trim();
    if (!text || cmdLoading) return;

    if (forceLocal) {
      const res = parseCustomAiCommand(text, {
        symbol,
        timeframe,
        currentPrice,
        candles,
        minRR,
        riskPercent,
        allowAutoExecute: autoExecCmd,
      });
      if (res.clearDrawings && onClearDrawings) onClearDrawings();
      if (res.drawingsToAdd.length > 0 && onAddDrawings) onAddDrawings(res.drawingsToAdd);
      if (res.signal) {
        setSignal(res.signal);
        onApplySignal({
          ...res.signal,
          riskPercent: res.signal.riskPercent ?? riskPercent,
          plannedRR: res.signal.plannedRR ?? minRR,
        });
      }
      if (res.executeAction) {
        if (res.executeAction.kind === 'MARKET' && onExecuteMarket) {
          onExecuteMarket({
            side: res.executeAction.side,
            entryPrice: res.executeAction.entryPrice,
            slPrice: res.executeAction.slPrice,
            tpPrice: res.executeAction.tpPrice,
            riskPercent,
          });
        } else if (res.executeAction.kind === 'PENDING' && onPlacePending) {
          onPlacePending({
            side: res.executeAction.side,
            orderType: res.executeAction.orderType,
            price: res.executeAction.entryPrice,
            slPrice: res.executeAction.slPrice,
            tpPrice: res.executeAction.tpPrice,
            riskPercent,
          });
        }
      }
      playTradeSound('AI');
      setAppliedToast(res.summary);
      setCmdLog((prev) => [{ cmd: text, reply: res.summary, engine: 'Lokal Cepat' }, ...prev].slice(0, 6));
      if (!overrideText) setCustomCmd('');
      setTimeout(() => setAppliedToast(null), 5000);
      return;
    }

    setCmdLoading(true);
    setError(null);
    setAppliedToast(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 42000);
    try {
      const res = await fetch(apiUrl('/ai/command-chart'), {
        method: 'POST',
        headers: defaultHeaders({ 'Content-Type': 'application/json' }),
        signal: controller.signal,
        body: JSON.stringify({
          command: text,
          symbol,
          timeframe,
          currentPrice,
          recentCandles: candles.slice(-300),
          minRR,
          riskPercent,
          allowAutoExecute: autoExecCmd,
          language: 'id',
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `HTTP ${res.status} — gagal menghubungi backend AI.`);
      }

      const engine = json.meta?.modelUsed
        ? `${String(json.meta.provider || 'AI').toUpperCase()} • ${json.meta.modelUsed}`
        : 'AI';
      setCmdEngineLabel(engine);

      if (json.clearDrawings && onClearDrawings) onClearDrawings();
      if (Array.isArray(json.drawings) && json.drawings.length > 0 && onAddDrawings) {
        onAddDrawings(json.drawings);
      }
      if (json.signal) {
        setSignal(json.signal);
        if (json.signal.action !== 'WAIT') {
          onApplySignal({
            ...json.signal,
            riskPercent: json.signal.riskPercent ?? riskPercent,
            plannedRR: json.signal.plannedRR ?? minRR,
          });
        }
      }
      if (json.execute && autoExecCmd) {
        if (json.execute.kind === 'MARKET' && onExecuteMarket) {
          onExecuteMarket({
            side: json.execute.side,
            entryPrice: json.execute.entryPrice,
            slPrice: json.execute.slPrice,
            tpPrice: json.execute.tpPrice,
            riskPercent,
          });
        } else if (json.execute.kind === 'PENDING' && onPlacePending) {
          onPlacePending({
            side: json.execute.side,
            orderType: json.execute.orderType,
            price: json.execute.entryPrice,
            slPrice: json.execute.slPrice,
            tpPrice: json.execute.tpPrice,
            riskPercent,
          });
        }
      }

      const drawnInfo = Array.isArray(json.drawings) && json.drawings.length > 0 ? ` (${json.drawings.length} gambar)` : '';
      const replyText = `${json.reply || 'Selesai.'}${drawnInfo}`;
      playTradeSound('AI');
      setAppliedToast(replyText);
      setCmdLog((prev) => [{ cmd: text, reply: replyText, engine }, ...prev].slice(0, 6));
      if (!overrideText) setCustomCmd('');
      setTimeout(() => setAppliedToast(null), 6000);
    } catch (err: any) {
      const msg =
        err?.name === 'AbortError'
          ? 'Timeout >32 detik saat memanggil AI. Coba lagi atau pakai tombol Cepat Lokal.'
          : err?.message || 'Gagal memanggil AI backend.';
      setError(msg);
      setCmdLog((prev) => [{ cmd: text, reply: msg, engine: 'Error', isError: true }, ...prev].slice(0, 6));
    } finally {
      clearTimeout(timeoutId);
      setCmdLoading(false);
    }
  };

  const handleExecuteMarketDirect = () => {
    if (!signal || signal.action === 'WAIT') return;
    const side = signal.action === 'BUY' ? 'LONG' : 'SHORT';
    let targetTp = signal.tpPrice;

    // Auto-recalibrate TP if enabled and live R:R < 1.0 or setup is limit pullback
    if (autoRecalibrate && liveMarketRR && (!liveMarketRR.isValid || isPullbackLimitSetup)) {
      const slP = signal.slPrice ?? (side === 'LONG' ? currentPrice - 5 : currentPrice + 5);
      const riskDist = Math.abs(currentPrice - slP);
      const targetRR = signal.plannedRR && signal.plannedRR >= minRR ? signal.plannedRR : minRR;
      targetTp = side === 'LONG'
        ? Math.round((currentPrice + riskDist * targetRR) * 100) / 100
        : Math.round((currentPrice - riskDist * targetRR) * 100) / 100;
    }

    if (onExecuteMarket) {
      onExecuteMarket({
        side,
        entryPrice: currentPrice,
        slPrice: signal.slPrice,
        tpPrice: targetTp,
        riskPercent: signal.riskPercent ?? riskPercent,
      });
      setAppliedToast(`⚡ Market Order Executed @ ${currentPrice}${autoRecalibrate ? ' (TP Auto-Recalibrated)' : ''}`);
      setTimeout(() => setAppliedToast(null), 4000);
    } else {
      handleApply();
    }
  };

  const handlePlacePendingDirect = () => {
    if (!signal || signal.action === 'WAIT' || !signal.entryPrice) return;
    const side = signal.action === 'BUY' ? 'LONG' : 'SHORT';
    let orderType = signal.orderType && signal.orderType !== 'MARKET'
      ? signal.orderType
      : (side === 'LONG'
          ? (signal.entryPrice >= currentPrice ? 'BUY_STOP' : 'BUY_LIMIT')
          : (signal.entryPrice <= currentPrice ? 'SELL_STOP' : 'SELL_LIMIT'));

    if (onPlacePending) {
      onPlacePending({
        side,
        orderType,
        price: signal.entryPrice,
        slPrice: signal.slPrice,
        tpPrice: signal.tpPrice,
        riskPercent: signal.riskPercent ?? riskPercent,
      });
      setAppliedToast(`📌 Pending Order (${orderType}) Berhasil Ditempatkan!`);
      setTimeout(() => setAppliedToast(null), 4000);
    } else {
      handleApply();
    }
  };

  return (
    <Card className={`w-[340px] sm:w-[380px] border-2 border-[#121212] bg-white shadow-[6px_6px_0px_0px_#121212] rounded-lg overflow-hidden select-none ${className}`}>
      {/* Drag & Header Bar */}
      <div className="bg-[#121212] text-white px-3 py-2 flex items-center justify-between border-b-2 border-[#121212] cursor-grab active:cursor-grabbing">
        <div className="flex items-center gap-1.5 min-w-0">
          <Brain className="w-4 h-4 text-[#FFD000] shrink-0" />
          <span className="font-black text-xs uppercase tracking-wider font-display truncate">
            ⚡ MurplyFX AI Copilot
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            size="sm"
            variant="yellow"
            className="h-6 text-[10px] font-black uppercase px-2 py-0 shrink-0"
            onClick={runChartScan}
            disabled={loading}
          >
            {loading ? <RefreshCw className="w-3 h-3 animate-spin mr-1" /> : <Sparkles className="w-3 h-3 mr-1" />}
            {loading ? 'Scanning...' : 'Scan Candle'}
          </Button>
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            title={isExpanded ? 'Minimize' : 'Expand'}
            className="text-[#A0A0A0] hover:text-white text-xs font-mono px-1 py-0.5 rounded hover:bg-[#2A2A2A] transition-colors cursor-pointer"
          >
            {isExpanded ? '−' : '+'}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Tutup Copilot"
              className="text-[#A0A0A0] hover:text-[#FF4D4D] text-xs font-mono px-1 py-0.5 rounded hover:bg-[#2A2A2A] transition-colors cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {isExpanded && (
        <CardBody className="p-2.5 space-y-2.5 bg-[#F8F9FA]">
          {/* Mode Tabs: Native Agent Command vs MCP Bridge & Audio */}
          <div className="grid grid-cols-2 border-2 border-[#121212] bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setCopilotTab('agent')}
              className={`py-1.5 text-[10px] font-mono font-black uppercase border-r border-[#121212] cursor-pointer flex items-center justify-center gap-1 ${
                copilotTab === 'agent' ? 'bg-[#121212] text-[#FFD000]' : 'bg-white text-[#121212] hover:bg-[#F4F4F0]'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Agent &amp; Cmd</span>
            </button>
            <button
              type="button"
              onClick={() => setCopilotTab('mcp')}
              className={`py-1.5 text-[10px] font-mono font-black uppercase cursor-pointer flex items-center justify-center gap-1 ${
                copilotTab === 'mcp' ? 'bg-[#1040C0] text-white' : 'bg-white text-[#121212] hover:bg-[#EBF2FF]'
              }`}
            >
              <Plug className="w-3 h-3" />
              <span>MCP &amp; Audio</span>
            </button>
          </div>

          {copilotTab === 'mcp' ? (
            <div className="space-y-2.5">
              {/* MCP Bridge Status & Toggle */}
              <div className="p-2.5 bg-white border-2 border-[#121212] rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-black text-[10.5px] uppercase flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${mcpEnabled && mcpStatus?.chartConnected ? 'bg-[#059669] animate-pulse' : 'bg-slate-400'}`} />
                    <span>MCP Chart Bridge</span>
                  </span>
                  {onToggleMcp && (
                    <button
                      type="button"
                      onClick={() => onToggleMcp(!mcpEnabled)}
                      className={`px-2 py-0.5 text-[9.5px] font-mono font-black uppercase border border-[#121212] cursor-pointer ${
                        mcpEnabled ? 'bg-[#059669] text-white' : 'bg-[#F4F4F0] text-[#121212]'
                      }`}
                    >
                      {mcpEnabled ? 'ON' : 'OFF'}
                    </button>
                  )}
                </div>
                <div className="text-[10px] font-mono text-[#525252] leading-snug">
                  Status: <strong>{mcpEnabled ? (mcpStatus?.mcpActiveRecently ? 'AI/MCP Terhubung!' : 'Bridge Siap (menunggu MCP)') : 'Nonaktif'}</strong>
                  <br />
                  Hubungkan Antigravity / Claude / Cursor langsung ke chart ini untuk baca candle, gambar S/R/trendline/posisi, dan simulasi order.
                </div>

                {/* Copy MCP JSON Snippet */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[9.5px] font-mono font-black uppercase text-[#1040C0]">mcp_config.json</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(mcpConfigJson).catch(() => {});
                        setCopiedMcp(true);
                        setTimeout(() => setCopiedMcp(false), 1800);
                      }}
                      className="px-2 py-0.5 bg-[#FFD000] border border-[#121212] text-[9px] font-mono font-black uppercase inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedMcp ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedMcp ? 'Disalin!' : 'Salin JSON'}</span>
                    </button>
                  </div>
                  <pre className="p-2 bg-[#121212] text-[#E5E7EB] text-[8.5px] font-mono rounded overflow-x-auto leading-tight max-h-32">
                    {mcpConfigJson}
                  </pre>
                </div>

                {mcpStatus?.recentCommands && mcpStatus.recentCommands.length > 0 && (
                  <div className="pt-1 border-t border-[#121212]/10 space-y-0.5">
                    <div className="text-[9px] font-mono font-black uppercase text-[#525252]">Perintah MCP Terakhir</div>
                    {mcpStatus.recentCommands.slice(0, 4).map((c) => (
                      <div key={c.id} className="text-[9px] font-mono flex items-center justify-between">
                        <span className="font-bold">{c.type}</span>
                        <span className={c.status === 'acked' ? 'text-[#059669]' : c.status === 'failed' ? 'text-[#DC2626]' : 'text-[#D97706]'}>
                          {c.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sound & Browser Notification Controls */}
              <div className="p-2.5 bg-white border-2 border-[#121212] rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-black text-[10.5px] uppercase flex items-center gap-1.5">
                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#059669]" /> : <VolumeX className="w-3.5 h-3.5 text-[#DC2626]" />}
                    <span>Suara &amp; Notifikasi SL/TP</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !soundEnabled;
                      setSoundEnabled(next);
                      setTradeSoundEnabled(next);
                      if (next) playTradeSound('TP', true);
                    }}
                    className={`px-2 py-0.5 text-[9.5px] font-mono font-black uppercase border border-[#121212] cursor-pointer ${
                      soundEnabled ? 'bg-[#059669] text-white' : 'bg-[#FDECEC] text-[#DC2626]'
                    }`}
                  >
                    {soundEnabled ? 'ON' : 'MUTE'}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => playTradeSound('TP', true)}
                    className="py-1 bg-[#E7F9F0] border border-[#059669] text-[#065F46] font-mono text-[9.5px] font-black uppercase cursor-pointer"
                  >
                    Tes TP
                  </button>
                  <button
                    type="button"
                    onClick={() => playTradeSound('SL', true)}
                    className="py-1 bg-[#FDECEC] border border-[#DC2626] text-[#991B1B] font-mono text-[9.5px] font-black uppercase cursor-pointer"
                  >
                    Tes SL
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void requestBrowserNotifPermission().then((ok) => setNotifEnabled(ok));
                    }}
                    className={`py-1 border border-[#121212] font-mono text-[9.5px] font-black uppercase inline-flex items-center justify-center gap-0.5 cursor-pointer ${
                      notifEnabled ? 'bg-[#EBF2FF] text-[#1040C0]' : 'bg-white text-[#121212]'
                    }`}
                  >
                    <Bell className="w-2.5 h-2.5" />
                    <span>{notifEnabled ? 'Aktif' : 'Notif'}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Custom Command Input Box (REAL AGY AI / LLM Chart Agent) */}
              <div className="p-2 bg-white border-2 border-[#121212] rounded-lg shadow-[2px_2px_0px_0px_#121212] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="font-mono font-black text-[10px] uppercase text-[#121212] truncate">
                      Perintah AI Native
                    </span>
                    <span className="px-1 py-0.2 bg-[#E7F9F0] border border-[#059669] text-[#065F46] font-mono text-[8px] font-bold shrink-0">
                      {cmdEngineLabel}
                    </span>
                  </div>
                  <label className="flex items-center gap-1 text-[9px] font-mono font-bold text-[#525252] cursor-pointer shrink-0" title="Jika aktif, perintah seperti 'entry buy' langsung mengeksekusi simulasi order">
                    <input
                      type="checkbox"
                      checked={autoExecCmd}
                      onChange={(e) => setAutoExecCmd(e.target.checked)}
                      className="accent-[#059669]"
                    />
                    <span>Auto-Entry</span>
                  </label>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runCustomCommand();
                  }}
                  className="flex gap-1"
                >
                  <input
                    type="text"
                    value={customCmd}
                    disabled={cmdLoading}
                    onChange={(e) => setCustomCmd(e.target.value)}
                    placeholder="cth: analisa dulu apakah layak buy? atau gambar S/R..."
                    className="flex-1 min-w-0 h-8 px-2 text-[11px] font-mono bg-[#FAF9F5] border-2 border-[#121212] focus:outline-none focus:bg-[#FFFDEB] disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={!customCmd.trim() || cmdLoading}
                    className="h-8 px-2.5 bg-[#1040C0] hover:bg-[#0D3399] disabled:opacity-40 text-white border-2 border-[#121212] flex items-center justify-center cursor-pointer shrink-0"
                    title="Kirim perintah ke AGY AI backend"
                  >
                    {cmdLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  </button>
                </form>
                {cmdLoading && (
                  <div className="text-[9.5px] font-mono font-bold text-[#1040C0] flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    <span>AGY AI sedang membaca candle &amp; mengeksekusi perintah...</span>
                  </div>
                )}
                <div className="flex flex-wrap gap-1">
                  {[
                    ['Pola N', 'Evaluasi & gambar kotak Pola N Baku (h_b, l_c, span, zona %, order BUY_STOP/SELL_STOP/OCO sesuai polaNGuidance) lalu jelaskan konteks pasar lebih luas: tren makro, zona premium/discount, likuiditas di luar kotak, risiko whipsaw/expired rule, dan status jam rollover WIB.', false],
                    ['Market Structure', 'Petakan seluruh market structure HH, HL, LH, LL serta BOS dan CHoCH dari seluruh riwayat structureSwings & structureBreaks (bukan cuma 2 swing terakhir).', false],
                    ['Analisis Full', 'Analisis struktur market luas (300 bar), lalu gambar support resistance utama, trendline dari swing nyata, zona demand/supply, dan setup terbaik jika valid.', false],
                    ['S/R', 'Gambar garis horizontal support dan resistance utama dari rentang penuh data candle.', false],
                    ['Trendline', 'Gambar trendline sesuai arah tren dominan yang menempel tepat pada dua swing wick nyata dari structureSwings.', false],
                    ['Demand/Supply', 'Gambar zona rectangle demand dan supply terbaru.', false],
                    ['Fib', 'Gambar fibonacci retracement dari swing high ke swing low utama (default OTE 0, 0.618, 0.705, 1 tanpa background).', false],
                    ['Teks', 'Tulis catatan teks singkat di chart dekat harga saat ini yang merangkum bias tren dan level penting.', false],
                    ['Setup Buy', 'Evaluasi setup BUY terbaik dengan RR minimal sesuai preferensi dan gambar long_position jika valid; jika tidak valid jelaskan kenapa.', false],
                    ['Setup Sell', 'Evaluasi setup SELL terbaik dengan RR minimal sesuai preferensi dan gambar short_position jika valid; jika tidak valid jelaskan kenapa.', false],
                    ['Hapus', 'hapus semua gambar', true],
                  ].map(([label, cmdText, localInstant]) => (
                    <button
                      key={String(label)}
                      type="button"
                      disabled={cmdLoading}
                      onClick={() => void runCustomCommand(String(cmdText), Boolean(localInstant))}
                      className={`px-1.5 py-0.5 text-[9px] font-mono font-bold border border-[#121212] disabled:opacity-50 cursor-pointer ${
                        label === 'Hapus'
                          ? 'bg-[#FDECEC] text-[#DC2626] hover:bg-[#FECACA]'
                          : 'bg-[#F4F4F0] text-[#121212] hover:bg-[#FFD000]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {cmdLog.length > 0 && (
                  <div
                    className={`text-[9.5px] font-mono px-2 py-1.5 border leading-snug max-h-28 overflow-y-auto space-y-1 ${
                      cmdLog[0].isError
                        ? 'bg-[#FDECEC] border-[#DC2626] text-[#991B1B]'
                        : 'bg-[#E7F9F0] border-[#059669] text-[#065F46]'
                    }`}
                  >
                    <div className="font-black text-[8.5px] uppercase flex items-center justify-between gap-2">
                      <span className="truncate">&gt; {cmdLog[0].cmd}</span>
                      <span className="shrink-0 opacity-80">{cmdLog[0].engine}</span>
                    </div>
                    <div className="break-words">{cmdLog[0].reply}</div>
                    {cmdLog[0].isError && (
                      <button
                        type="button"
                        onClick={() => void runCustomCommand(cmdLog[0].cmd, true)}
                        className="underline font-bold cursor-pointer"
                      >
                        Jalankan via Mode Lokal Cepat
                      </button>
                    )}
                  </div>
                )}
              </div>

          {/* TRADER PREFERENCES & RISK/RR PARAMETERS */}
          <div className="p-2.5 bg-white border-2 border-[#121212] rounded-lg shadow-[2px_2px_0px_0px_#121212] space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-mono font-black text-[11px] uppercase tracking-wider text-[#121212]">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#1040C0]" />
                <span>Trader Preferences</span>
              </div>
              <Badge variant="neutral" className="text-[9px] font-mono font-bold px-1.5 py-0 bg-[#E2E8F0] text-[#121212]">
                CUSTOM RISK & RR
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#121212]/15">
              {/* Target Min R:R Pills */}
              <div className="space-y-1">
                <div className="text-[9px] font-mono font-bold text-[#717182] uppercase">Target Min R:R</div>
                <div className="flex items-center gap-1">
                  {[1.5, 2.0, 3.0].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setMinRR(val)}
                      className={`flex-1 py-1 text-[10px] font-mono font-black rounded border border-[#121212] transition-all cursor-pointer ${
                        minRR === val
                          ? 'bg-[#1040C0] text-white shadow-[1px_1px_0px_0px_#121212]'
                          : 'bg-white text-[#121212] hover:bg-[#F0F0F0]'
                      }`}
                    >
                      1:{val.toFixed(1)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Risk % Pills */}
              <div className="space-y-1">
                <div className="text-[9px] font-mono font-bold text-[#717182] uppercase">Risk %</div>
                <div className="flex items-center gap-1">
                  {[0.5, 1.0, 2.0].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRiskPercent(val)}
                      className={`flex-1 py-1 text-[10px] font-mono font-black rounded border border-[#121212] transition-all cursor-pointer ${
                        riskPercent === val
                          ? 'bg-[#FFD000] text-[#121212] shadow-[1px_1px_0px_0px_#121212]'
                          : 'bg-white text-[#121212] hover:bg-[#F0F0F0]'
                      }`}
                    >
                      {val.toFixed(1)}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Strategy Bias Selector */}
            <div className="space-y-1">
              <div className="text-[9px] font-mono font-bold text-[#717182] uppercase">Strategy Bias</div>
              <div className="flex flex-wrap gap-1">
                {[
                  { id: 'ALL', label: 'All' },
                  { id: 'SMC_FVG', label: 'SMC FVG' },
                  { id: 'TREND_PULLBACK', label: 'Pullback' },
                  { id: 'BREAKOUT', label: 'Breakout' },
                  { id: 'POLA_N', label: 'Pola N' },
                ].map((bias) => (
                  <button
                    key={bias.id}
                    type="button"
                    onClick={() => {
                      setStrategyBias(bias.id as any);
                      if (bias.id === 'POLA_N') setMinRR(1.5);
                    }}
                    className={`flex-1 min-w-[54px] py-1 text-[9px] font-mono font-black truncate rounded border border-[#121212] transition-all cursor-pointer px-1 text-center ${
                      strategyBias === bias.id
                        ? (bias.id === 'POLA_N' ? 'bg-[#1040C0] text-white shadow-[1px_1px_0px_0px_#121212]' : 'bg-[#121212] text-white shadow-[1px_1px_0px_0px_#121212]')
                        : 'bg-white text-[#121212] hover:bg-[#F0F0F0]'
                    }`}
                  >
                    {bias.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* AUTO-PILOT BACKTEST MODE BANNER */}
          {onToggleAutoPilot && (
            <div className="p-2.5 bg-[#FFFDEB] border-2 border-[#121212] rounded-lg shadow-[2px_2px_0px_0px_#121212] space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${isAutoPilotActive ? 'bg-[#10B981] animate-pulse' : 'bg-slate-400'}`} />
                  <span className="font-mono font-black text-[11px] uppercase tracking-wider text-[#121212] truncate">
                    🤖 AUTO-PILOT MODE
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleAutoPilot(!isAutoPilotActive)}
                  className={`px-2.5 py-1 font-mono font-black text-[10px] uppercase tracking-wider rounded border border-[#121212] shadow-[1px_1px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer whitespace-nowrap ${
                    isAutoPilotActive ? 'bg-[#DC2626] text-white' : 'bg-[#1040C0] text-white'
                  }`}
                >
                  {isAutoPilotActive ? '⏹ Stop' : '▶ Auto-Trade'}
                </button>
              </div>

              {isAutoPilotActive && (
                <div className="space-y-1.5 pt-1.5 border-t border-[#121212]/15">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#717182]">
                    <span className="font-bold">Kecepatan:</span>
                    <div className="flex items-center gap-1">
                      {[{ label: '1x (1s)', val: 1000 }, { label: '2x (0.5s)', val: 500 }, { label: '5x (0.2s)', val: 200 }].map((item) => (
                        <button
                          key={item.val}
                          type="button"
                          onClick={() => onChangeAutoPilotSpeed?.(item.val)}
                          className={`px-1.5 py-0.5 rounded border border-[#121212] text-[9px] font-mono font-bold transition-all cursor-pointer ${
                            autoPilotSpeed === item.val ? 'bg-[#1040C0] text-white' : 'bg-white text-[#121212]'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {autoPilotStatusLog && (
                    <div className="p-1.5 bg-white border border-[#121212] rounded font-mono text-[10px] text-[#121212] leading-tight break-words">
                      {autoPilotStatusLog}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {appliedToast && (
            <div className="bg-[#10B981] text-white p-2 text-xs font-bold border border-[#121212] flex items-center gap-1.5 animate-fade-in break-words">
              <Check className="w-4 h-4 shrink-0" />
              <span>{appliedToast}</span>
            </div>
          )}

          {!signal && !loading && !error && (
            <div className="text-center py-2 space-y-1">
              <p className="text-xs text-[#717182] font-semibold break-words leading-relaxed">
                Klik <b>Scan Candle</b> untuk mendeteksi setup SMC / Price Action pada chart.
              </p>
            </div>
          )}

          {loading && (
            <div className="flex items-center justify-center gap-2 py-3 text-xs font-bold text-[#121212] break-words">
              <RefreshCw className="w-4 h-4 text-[#1040C0] animate-spin shrink-0" />
              Menganalisis pergerakan harga & liquidity pool...
            </div>
          )}

          {error && (
            <div className="bg-[#FFF0F0] border-2 border-[#D02020] p-2 text-xs font-bold text-[#D02020] flex items-center justify-between gap-2 break-words">
              <span className="break-words">{error}</span>
              <button onClick={runChartScan} className="underline text-[10px] font-mono shrink-0">Retry</button>
            </div>
          )}

          {signal && !loading && (
            <div className="space-y-2.5 animate-fade-in">
              {/* Signal Badge Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white border-2 border-[#121212] p-2">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  {signal.action === 'BUY' && (
                    <Badge variant="profit" className="text-[11px] font-black uppercase px-2 py-0.5 shrink-0">
                      <ArrowUpRight className="w-3.5 h-3.5 inline mr-0.5" /> 🟢 BUY SIGNAL
                    </Badge>
                  )}
                  {signal.action === 'SELL' && (
                    <Badge variant="loss" className="text-[11px] font-black uppercase px-2 py-0.5 shrink-0">
                      <ArrowDownRight className="w-3.5 h-3.5 inline mr-0.5" /> 🔴 SELL SIGNAL
                    </Badge>
                  )}
                  {signal.action === 'WAIT' && (
                    <Badge variant="neutral" className="text-[11px] font-black uppercase px-2 py-0.5 bg-[#E2E8F0] text-[#121212] shrink-0">
                      ⚪ WAIT / NO SETUP
                    </Badge>
                  )}
                  <span className="text-xs font-extrabold text-[#121212] break-words">{signal.setupName}</span>
                </div>
                <div className="text-[10px] font-mono font-bold text-[#717182] shrink-0">
                  Confidence: <b className="text-[#121212]">{signal.confidence}%</b>
                </div>
              </div>

              {/* Reasoning */}
              <div className="bg-white border-2 border-[#121212] p-2.5 text-xs text-[#121212] font-medium leading-relaxed break-words">
                💡 <b>Reasoning:</b> <span className="break-words">{signal.reasoning}</span>
              </div>

              {/* Technical Evaluation Badge / Card */}
              {signal.technicalEvaluation && (
                <div className="bg-[#EFF6FF] border-2 border-[#1040C0] p-2.5 text-xs text-[#121212] font-medium leading-relaxed break-words">
                  <div className="font-mono font-black text-[10px] uppercase text-[#1040C0] mb-0.5 flex items-center gap-1">
                    <Brain className="w-3.5 h-3.5" /> Adaptive Technical Evaluation
                  </div>
                  <span className="break-words">{signal.technicalEvaluation}</span>
                </div>
              )}

              {/* R:R Protection Warning Box if Live Market R:R < 1.0 or Pullback Limit recommended */}
              {signal.action !== 'WAIT' && liveMarketRR && (!liveMarketRR.isValid || isPullbackLimitSetup) && (
                <div className="bg-[#FFFBEB] border-2 border-[#D97706] p-2 text-xs font-bold text-[#B45309] space-y-1">
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
                    <span className="uppercase font-black text-[11px]">
                      {!liveMarketRR.isValid
                        ? `⚠️ R:R Hancur (${liveMarketRR.rr.toFixed(2)}R) - Harga Sudah Lari!`
                        : '📌 Setup Pullback Limit (Disarankan Limit)'}
                    </span>
                  </div>
                  <p className="text-[11px] font-medium leading-snug text-[#92400E]">
                    {!liveMarketRR.isValid
                      ? 'Eksekusi Market di harga saat ini merusak rasio R:R. Disarankan pasang Pending Limit.'
                      : 'Harga berada di luar level ideal pullback. Gunakan Pending Limit agar entry presisi.'}
                  </p>
                </div>
              )}

              {/* Levels Grid (If Action !== WAIT) */}
              {signal.action !== 'WAIT' && signal.entryPrice && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center font-mono text-[11px]">
                  <div className="bg-white border border-[#121212] p-1.5 min-w-0">
                    <div className="text-[9px] text-[#717182] font-bold uppercase truncate">Entry</div>
                    <div className="font-black text-[#121212] truncate">{signal.entryPrice}</div>
                  </div>
                  <div className="bg-[#FFF0F0] border border-[#121212] p-1.5 min-w-0">
                    <div className="text-[9px] text-[#D02020] font-bold uppercase truncate">SL</div>
                    <div className="font-black text-[#D02020] truncate">{signal.slPrice ?? '-'}</div>
                  </div>
                  <div className="bg-[#F0FDF4] border border-[#121212] p-1.5 min-w-0">
                    <div className="text-[9px] text-[#16A34A] font-bold uppercase truncate">TP</div>
                    <div className="font-black text-[#16A34A] truncate">{signal.tpPrice ?? '-'}</div>
                  </div>
                  <div className="bg-[#FFFBEB] border border-[#121212] p-1.5 min-w-0">
                    <div className="text-[9px] text-[#D97706] font-bold uppercase truncate">RR Target</div>
                    <div className="font-black text-[#D97706] truncate">{signal.plannedRR ?? 0}R ({signal.riskPercent ?? riskPercent}%)</div>
                  </div>
                </div>
              )}

              {/* Auto-Recalibrate TP Toggle */}
              {signal.action !== 'WAIT' && (
                <div className="flex items-center justify-between bg-white border border-[#121212] px-2.5 py-1.5 text-[11px] font-bold text-[#121212]">
                  <label htmlFor="auto-recalibrate" className="flex items-center gap-1.5 cursor-pointer">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#1040C0]" />
                    <span>Auto-Recalibrate TP jika Market Execution</span>
                  </label>
                  <input
                    id="auto-recalibrate"
                    type="checkbox"
                    checked={autoRecalibrate}
                    onChange={(e) => setAutoRecalibrate(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#1040C0] cursor-pointer"
                  />
                </div>
              )}

              {/* 1-Click Execution Action Buttons */}
              {signal.action !== 'WAIT' && (
                <div className="flex flex-col gap-2 pt-1">
                  {/* Primary Button: Highlight Pending Limit if pullback limit setup */}
                  {isPullbackLimitSetup ? (
                    <>
                      <Button
                        variant="yellow"
                        fullWidth
                        className="font-black text-xs uppercase tracking-wider shadow-[2px_2px_0px_0px_#121212] justify-center py-2.5 h-auto"
                        onClick={handlePlacePendingDirect}
                      >
                        <Play className="w-4 h-4 mr-1.5 shrink-0 text-[#121212]" />
                        <span>📌 Pasang Pending Limit/Stop (REKOMENDASI AI)</span>
                      </Button>

                      <Button
                        variant="secondary"
                        fullWidth
                        className="font-black text-xs uppercase tracking-wider bg-white hover:bg-[#F0F0F0] text-[#121212] border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] justify-center py-2 h-auto"
                        onClick={handleExecuteMarketDirect}
                      >
                        <Zap className="w-3.5 h-3.5 mr-1.5 shrink-0 text-[#D97706]" />
                        <span>⚡ Eksekusi Market Sekarang (Harga Lari)</span>
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="yellow"
                        fullWidth
                        className="font-black text-xs uppercase tracking-wider shadow-[2px_2px_0px_0px_#121212] justify-center py-2 h-auto"
                        onClick={handleExecuteMarketDirect}
                      >
                        <Zap className="w-4 h-4 mr-1.5 shrink-0" />
                        <span>⚡ Eksekusi Market Sekarang</span>
                      </Button>

                      <Button
                        variant="secondary"
                        fullWidth
                        className="font-black text-xs uppercase tracking-wider bg-white hover:bg-[#F0F0F0] text-[#121212] border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] justify-center py-2 h-auto"
                        onClick={handlePlacePendingDirect}
                      >
                        <Play className="w-3.5 h-3.5 mr-1.5 shrink-0 text-[#1040C0]" />
                        <span>📌 Pasang Pending Limit/Stop</span>
                      </Button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={handleApply}
                    className="text-[11px] font-bold text-[#717182] hover:text-[#121212] underline text-center cursor-pointer mt-0.5"
                  >
                    Atau autofill ke Form OrderPanel saja
                  </button>
                </div>
              )}
            </div>
          )}
            </>
          )}
        </CardBody>
      )}
    </Card>
  );
}
