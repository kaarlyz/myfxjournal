import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Power,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, apiUrl } from '../../utils/api';
import { BACKDROP_VARIANTS, MICRO_SPRING, MODAL_VARIANTS } from '../../utils/motionPresets';

export interface Mt5AccountSnapshot {
  login: number;
  name: string;
  broker: string;
  server: string;
  currency: string;
  leverage: number;
  tradeMode: 'REAL' | 'DEMO' | 'CONTEST' | 'UNKNOWN';
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  marginLevel: number;
  profit: number;
  stopOutLevel: number;
  todayClosedPnl: number;
  todayClosedCount: number;
  eaVersion: string;
  tradingEnabled: boolean;
  allowRealAccount: boolean;
  terminalTradeAllowed: boolean;
  accountTradeAllowed: boolean;
  magicNumber: number;
  maxLotPerOrder: number;
  maxTotalLot: number;
  maxOpenPositions: number;
  maxDailyLossAccount: number;
  maxSpreadPoints: number;
  maxSlippagePoints: number;
  allowedSymbols: string;
}

export interface Mt5OpenPosition {
  ticket: number;
  symbol: string;
  side: 'BUY' | 'SELL';
  volume: number;
  openPrice: number;
  currentPrice: number;
  sl: number;
  tp: number;
  profit: number;
  swap: number;
  magic: number;
  openTimeMs: number;
  comment: string;
}

export interface Mt5PendingOrder {
  ticket: number;
  symbol: string;
  orderType: 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP' | 'OTHER';
  volume: number;
  openPrice: number;
  sl: number;
  tp: number;
  magic: number;
  setupTimeMs: number;
  comment: string;
}

export interface Mt5ClosedDeal {
  deal: number;
  positionId: number;
  symbol: string;
  side: 'BUY' | 'SELL';
  volume: number;
  price: number;
  profit: number;
  swap: number;
  commission: number;
  magic: number;
  timeMs: number;
  comment: string;
}

export interface Mt5TradeCommand {
  id: string;
  action: string;
  symbol?: string;
  side?: 'BUY' | 'SELL';
  orderType?: string;
  ticket?: number;
  volume?: number;
  price?: number;
  sl?: number;
  tp?: number;
  tag?: string;
  status: 'QUEUED' | 'DISPATCHED' | 'FILLED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED';
  retcode?: number;
  retcodeDesc?: string;
  resultTicket?: number;
  resultPrice?: number;
  error?: string;
  createdAtMs: number;
}

export interface Mt5WebGuardSettings {
  allowBotsReal: boolean;
  allowManualReal: boolean;
  maxLotPerOrder: number;
  maxTotalLot: number;
  maxOpenPositions: number;
  maxDailyLossAccount: number;
  maxSpreadPoints: number;
  maxSlippagePoints: number;
  onlyMagicForCloseAll: boolean;
}

export interface Mt5TradeStatus {
  connected: boolean;
  lastSeenAt: number | null;
  armed: boolean;
  armedAtMs: number | null;
  armedAccountLogin: number | null;
  account: Mt5AccountSnapshot | null;
  positions: Mt5OpenPosition[];
  orders: Mt5PendingOrder[];
  deals: Mt5ClosedDeal[];
  settings: Mt5WebGuardSettings;
  queueLength: number;
  recentCommands: Mt5TradeCommand[];
  weakTokenWarning: boolean;
}

interface RealMt5ControlModalProps {
  open: boolean;
  status: Mt5TradeStatus | null;
  onClose: () => void;
  onStatusUpdated: (next: Mt5TradeStatus) => void;
  onEnterRealMode: () => void;
  onKillSwitch: () => void;
}

export const RealMt5ControlModal: React.FC<RealMt5ControlModalProps> = ({
  open,
  status,
  onClose,
  onStatusUpdated,
  onEnterRealMode,
  onKillSwitch,
}) => {
  const [tab, setTab] = useState<'control' | 'commands' | 'setup'>('control');
  const [confirmText, setConfirmText] = useState('');
  const [allowManualReal, setAllowManualReal] = useState(true);
  const [allowBotsReal, setAllowBotsReal] = useState(false);
  const [maxLotPerOrder, setMaxLotPerOrder] = useState('0.05');
  const [maxTotalLot, setMaxTotalLot] = useState('0.50');
  const [maxOpenPositions, setMaxOpenPositions] = useState('10');
  const [maxDailyLossAccount, setMaxDailyLossAccount] = useState('0');
  const [maxSpreadPoints, setMaxSpreadPoints] = useState('0');
  const [maxSlippagePoints, setMaxSlippagePoints] = useState('30');
  const [onlyMagicForCloseAll, setOnlyMagicForCloseAll] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);

  useEffect(() => {
    if (!open || !status?.settings) return;
    if (settingsDirty) return;
    setAllowManualReal(status.settings.allowManualReal);
    setAllowBotsReal(status.settings.allowBotsReal);
    setMaxLotPerOrder(String(status.settings.maxLotPerOrder));
    setMaxTotalLot(String(status.settings.maxTotalLot ?? 0.5));
    setMaxOpenPositions(String(status.settings.maxOpenPositions));
    setMaxDailyLossAccount(String(status.settings.maxDailyLossAccount));
    setMaxSpreadPoints(String(status.settings.maxSpreadPoints ?? 0));
    setMaxSlippagePoints(String(status.settings.maxSlippagePoints ?? 30));
    setOnlyMagicForCloseAll(status.settings.onlyMagicForCloseAll);
  }, [open, status?.settings, settingsDirty]);

  useEffect(() => {
    if (!open) {
      setSettingsDirty(false);
      setErrMsg(null);
      setConfirmText('');
    }
  }, [open]);

  const acct = status?.account || null;
  const isReal = acct?.tradeMode === 'REAL';
  const requiredWord = isReal ? 'REAL' : 'DEMO';
  const isTunnel = typeof window !== 'undefined' && window.location.hostname.includes('trycloudflare.com');

  const checks = [
    { label: 'EA ReplayFX_RealTradeHub v3.10 terhubung', ok: Boolean(status?.connected && acct) },
    { label: 'Input InpEnableTrading = true di MT5 EA', ok: Boolean(acct?.tradingEnabled) },
    { label: 'Tombol Algo Trading di MT5 aktif (ON)', ok: Boolean(acct?.terminalTradeAllowed) },
    { label: 'Izin trading akun MT5 aktif', ok: Boolean(acct?.accountTradeAllowed) },
    ...(isReal
      ? [{ label: 'Input InpAllowRealAccount = true (Akun REAL)', ok: Boolean(acct?.allowRealAccount) }]
      : []),
  ];
  const allChecksOk = checks.every((c) => c.ok);

  const buildSettings = () => ({
    allowManualReal,
    allowBotsReal,
    maxLotPerOrder: Math.max(0, Number(maxLotPerOrder) || 0),
    maxTotalLot: Math.max(0, Number(maxTotalLot) || 0),
    maxOpenPositions: Math.max(0, Math.round(Number(maxOpenPositions) || 0)),
    maxDailyLossAccount: Math.max(0, Number(maxDailyLossAccount) || 0),
    maxSpreadPoints: Math.max(0, Math.round(Number(maxSpreadPoints) || 0)),
    maxSlippagePoints: Math.max(0, Math.round(Number(maxSlippagePoints) || 0)),
    onlyMagicForCloseAll,
  });

  const handleSaveSettings = async () => {
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await apiFetch(apiUrl('/mt5-trade/settings'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildSettings()),
      });
      const json = await res.json();
      if (!res.ok) setErrMsg(json?.error || 'Gagal menyimpan pengaturan.');
      else onStatusUpdated(json);
    } catch (e: any) {
      setErrMsg(e?.message || 'Gagal menghubungi server.');
    } finally {
      setBusy(false);
    }
  };

  const handleArm = async () => {
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await apiFetch(apiUrl('/mt5-trade/arm'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmText: confirmText.trim().toUpperCase(),
          ...buildSettings(),
          settings: buildSettings(),
        }),
      });
      const json = await res.json();
      onStatusUpdated(json);
      if (!res.ok) {
        setErrMsg(json?.error || 'Gagal mengaktifkan eksekusi MT5.');
      } else {
        setConfirmText('');
        onEnterRealMode();
        onClose();
      }
    } catch (e: any) {
      setErrMsg(e?.message || 'Gagal menghubungi server.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisarm = async () => {
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await apiFetch(apiUrl('/mt5-trade/disarm'), { method: 'POST' });
      const json = await res.json();
      if (res.ok) onStatusUpdated(json);
    } catch {
      // ignore
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="mt5-modal-backdrop"
          variants={BACKDROP_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          onClick={onClose}
          className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
        >
          <motion.div
            key="mt5-modal-dialog"
            variants={MODAL_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[92dvh] flex flex-col bg-white border-2 border-[#121212] shadow-[6px_6px_0px_0px_#121212] font-mono text-xs overflow-hidden"
          >
        {/* Header */}
        <div
          className={`shrink-0 px-3 py-2 border-b-2 border-[#121212] flex items-center justify-between gap-2 ${
            status?.armed
              ? isReal
                ? 'bg-[#DC2626] text-white'
                : 'bg-[#059669] text-white'
              : 'bg-[#121212] text-white'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {status?.armed ? <ShieldAlert className="w-4 h-4 shrink-0" /> : <ShieldCheck className="w-4 h-4 shrink-0" />}
            <span className="font-black uppercase truncate">
              Eksekusi MT5 Real Hub {acct ? `• ${acct.tradeMode} ${acct.login}` : '• Belum Terhubung'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-white/20 cursor-pointer shrink-0"
            aria-label="Tutup modal MT5 Real"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="shrink-0 grid grid-cols-3 border-b-2 border-[#121212] bg-[#FAF9F5] text-[10px] font-black uppercase">
          {([
            ['control', 'Kontrol & Guard'],
            ['commands', `Order EA (${status?.recentCommands?.length || 0})`],
            ['setup', 'Setup v3.10'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`relative py-2 border-r last:border-r-0 border-[#121212] cursor-pointer transition-colors ${
                tab === key ? 'text-[#FFD000]' : 'hover:bg-white text-[#121212]'
              }`}
            >
              {tab === key && (
                <motion.span
                  layoutId="mt5-modal-tab-bg"
                  transition={MICRO_SPRING}
                  className="absolute inset-0 bg-[#121212]"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {tab === 'control' && (
            <>
              {(status?.weakTokenWarning || isTunnel) && (
                <div className="p-2 border-2 border-[#DC2626] bg-[#FEF2F2] text-[#991B1B] text-[10px] space-y-1">
                  {status?.weakTokenWarning && (
                    <div className="flex items-start gap-1.5 font-bold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        <strong>Token API default/lemah terdeteksi!</strong> Segera ganti <code>REPLAYFX_SECRET_TOKEN</code> / <code>SystemSetting secretToken</code> &amp; <code>InpApiKey</code> sebelum trading dana besar.
                      </span>
                    </div>
                  )}
                  {isTunnel && (
                    <div className="flex items-start gap-1.5 font-bold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>Kamu mengakses lewat tunnel publik Cloudflare — disarankan hanya ARM dari jaringan lokal (`localhost` / LAN).</span>
                    </div>
                  )}
                </div>
              )}

              {/* Account card */}
              {acct ? (
                <div className="p-2.5 border-2 border-[#121212] bg-[#FAF9F5] space-y-1.5 text-[10.5px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-black">
                      {acct.broker} • <span className="text-[#2563EB]">{acct.server}</span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 border border-[#121212] font-black text-[9.5px] ${
                        isReal ? 'bg-[#DC2626] text-white' : 'bg-[#059669] text-white'
                      }`}
                    >
                      {acct.tradeMode} • 1:{acct.leverage}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px] tabular-nums">
                    <div>
                      <div className="text-[#525252]">Balance</div>
                      <strong>{acct.balance.toLocaleString()} {acct.currency}</strong>
                    </div>
                    <div>
                      <div className="text-[#525252]">Equity</div>
                      <strong>{acct.equity.toLocaleString()} {acct.currency}</strong>
                    </div>
                    <div>
                      <div className="text-[#525252]">Float</div>
                      <strong className={acct.profit >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
                        {acct.profit >= 0 ? '+' : ''}{acct.profit.toLocaleString()}
                      </strong>
                    </div>
                    <div>
                      <div className="text-[#525252]">EA Caps</div>
                      <strong>{acct.maxLotPerOrder}L / {acct.maxOpenPositions}p</strong>
                    </div>
                  </div>
                  <div className="text-[9.5px] text-[#525252]">
                    Magic: <strong>{acct.magicNumber}</strong> • Max Total Lot: <strong>{acct.maxTotalLot}L</strong> • Daily Loss EA: <strong>{acct.maxDailyLossAccount > 0 ? `${acct.maxDailyLossAccount} ${acct.currency}` : 'OFF'}</strong> • Slippage: <strong>{acct.maxSlippagePoints}pt</strong>
                  </div>
                </div>
              ) : (
                <div className="p-3 border-2 border-[#D97706] bg-[#FFFBEB] text-[#92400E] text-[10.5px] space-y-1">
                  <div className="font-black">EA ReplayFX_RealTradeHub v3.00 belum terdeteksi</div>
                  <div>Buka tab <strong>Setup v3.00</strong> untuk menyalin &amp; compile EA baru di MT5. Feed lama <code>ReplayFX_LiveQuoteFeed.mq5 v2.12</code> hanya read-only.</div>
                </div>
              )}

              {/* Checklist */}
              <div className="border-2 border-[#121212] p-2 space-y-1 bg-white">
                <div className="text-[9.5px] font-black uppercase text-[#525252]">Status Keamanan MT5</div>
                {checks.map((c) => (
                  <div key={c.label} className="flex items-center gap-1.5 text-[10px]">
                    {c.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                    )}
                    <span className={c.ok ? 'text-[#065F46] font-bold' : 'text-[#991B1B] font-bold'}>{c.label}</span>
                  </div>
                ))}
              </div>

              {/* Web guard settings */}
              <div className="border-2 border-[#121212] p-2.5 space-y-2 bg-[#FAF9F5]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[9.5px] font-black uppercase">Batas Aman Dinamis (Sinkron ke EA v3.10)</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveSettings()}
                    className="px-2 py-0.5 bg-[#121212] text-[#FFD000] text-[9px] font-black uppercase cursor-pointer shrink-0"
                  >
                    Simpan &amp; Sync EA
                  </button>
                </div>
                <div className="text-[9px] text-[#525252]">
                  Klik <strong>Simpan &amp; Sync EA</strong> atau <strong>ARM</strong> untuk mendorong batas ini langsung ke MT5 tanpa tekan F7. Isi <code>0</code> = tanpa batas.
                </div>
                <label className="flex items-center gap-2 text-[10px] font-bold cursor-pointer">
                  <input type="checkbox" checked={allowManualReal} onChange={(e) => setAllowManualReal(e.target.checked)} />
                  <span>Izinkan order manual dari web (Market / Limit / Stop / Drag SL-TP)</span>
                </label>
                <label className="flex items-center gap-2 text-[10px] font-bold cursor-pointer text-[#991B1B]">
                  <input type="checkbox" checked={allowBotsReal} onChange={(e) => setAllowBotsReal(e.target.checked)} />
                  <span>Izinkan Bot Otomatis (Grid/Martingale &amp; Pola N) kirim order real</span>
                </label>
                <label className="flex items-center gap-2 text-[10px] font-bold cursor-pointer">
                  <input type="checkbox" checked={onlyMagicForCloseAll} onChange={(e) => setOnlyMagicForCloseAll(e.target.checked)} />
                  <span>Close All / Kill hanya menutup posisi Magic ReplayFX</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[9.5px]">
                  <label className="space-y-0.5">
                    <span className="font-bold text-[#525252]">Max Lot/Order</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={maxLotPerOrder}
                      onChange={(e) => setMaxLotPerOrder(e.target.value)}
                      className="w-full px-1.5 py-1 border border-[#121212] bg-white font-bold"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="font-bold text-[#525252]">Max Total Lot</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={maxTotalLot}
                      onChange={(e) => setMaxTotalLot(e.target.value)}
                      className="w-full px-1.5 py-1 border border-[#121212] bg-white font-bold"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="font-bold text-[#525252]">Max Posisi</span>
                    <input
                      type="number"
                      min="0"
                      value={maxOpenPositions}
                      onChange={(e) => setMaxOpenPositions(e.target.value)}
                      className="w-full px-1.5 py-1 border border-[#121212] bg-white font-bold"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="font-bold text-[#525252]">Daily Loss (0=off)</span>
                    <input
                      type="number"
                      min="0"
                      value={maxDailyLossAccount}
                      onChange={(e) => setMaxDailyLossAccount(e.target.value)}
                      className="w-full px-1.5 py-1 border border-[#121212] bg-white font-bold"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="font-bold text-[#525252]">Max Spread (pt)</span>
                    <input
                      type="number"
                      min="0"
                      value={maxSpreadPoints}
                      onChange={(e) => setMaxSpreadPoints(e.target.value)}
                      className="w-full px-1.5 py-1 border border-[#121212] bg-white font-bold"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="font-bold text-[#525252]">Slippage (pt)</span>
                    <input
                      type="number"
                      min="0"
                      value={maxSlippagePoints}
                      onChange={(e) => setMaxSlippagePoints(e.target.value)}
                      className="w-full px-1.5 py-1 border border-[#121212] bg-white font-bold"
                    />
                  </label>
                </div>
              </div>

              {errMsg && (
                <div className="p-2 border-2 border-[#DC2626] bg-[#FEF2F2] text-[#991B1B] font-bold text-[10px]">
                  {errMsg}
                </div>
              )}

              {/* Arm / Disarm controls */}
              {!status?.armed ? (
                <div className="border-2 border-[#DC2626] bg-[#FEF2F2] p-2.5 space-y-2">
                  <div className="text-[10px] font-black uppercase text-[#991B1B]">
                    Konfirmasi Aktivasi Eksekusi {isReal ? 'UANG REAL' : 'DEMO'}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder={`Ketik ${requiredWord} untuk mengaktifkan`}
                      className="flex-1 px-2 py-1.5 border-2 border-[#121212] bg-white font-black uppercase text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy || !allChecksOk || confirmText.trim().toUpperCase() !== requiredWord}
                      onClick={() => void handleArm()}
                      className="px-3 py-1.5 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-40 text-white font-black uppercase border-2 border-[#121212] cursor-pointer"
                    >
                      ARM EKSEKUSI MT5
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onEnterRealMode();
                      onClose();
                    }}
                    className="flex-1 py-2 bg-[#121212] text-[#FFD000] font-black uppercase border-2 border-[#121212] cursor-pointer"
                  >
                    Masuk Mode Real MT5
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDisarm()}
                    className="px-3 py-2 bg-[#FEF3C7] text-[#92400E] font-black uppercase border-2 border-[#121212] cursor-pointer inline-flex items-center gap-1"
                  >
                    <Power className="w-3.5 h-3.5" /> Disarm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onKillSwitch();
                      onClose();
                    }}
                    className="px-3 py-2 bg-[#DC2626] text-white font-black uppercase border-2 border-[#121212] cursor-pointer"
                  >
                    KILL ALL
                  </button>
                </div>
              )}
            </>
          )}

          {tab === 'commands' && (
            <div className="space-y-1.5">
              {(status?.recentCommands || []).length === 0 ? (
                <div className="text-center py-6 text-[#525252]">Belum ada perintah order dikirim ke EA v3.00.</div>
              ) : (
                (status?.recentCommands || []).map((c) => (
                  <div
                    key={c.id}
                    className="p-2 border border-[#121212] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-2 text-[9.5px]"
                  >
                    <div className="min-w-0">
                      <span className="font-black">{c.action}</span>{' '}
                      {c.symbol ? <strong>{c.symbol}</strong> : null}{' '}
                      {c.side || c.orderType || ''}{' '}
                      {c.volume ? `${c.volume}L` : ''}{' '}
                      {c.tag ? <span className="px-1 bg-[#E5E7EB] border border-[#121212] text-[8.5px]">{c.tag}</span> : null}
                      <div className="text-[#525252] truncate">
                        {c.resultTicket ? `Ticket #${c.resultTicket}` : ''} {c.resultPrice ? `@ ${c.resultPrice}` : ''} {c.retcodeDesc || c.error || ''}
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 border border-[#121212] font-black text-[8.5px] ${
                        c.status === 'FILLED'
                          ? 'bg-[#D1FAE5] text-[#065F46]'
                          : c.status === 'REJECTED' || c.status === 'EXPIRED'
                            ? 'bg-[#FEE2E2] text-[#991B1B]'
                            : 'bg-[#FEF3C7] text-[#92400E]'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'setup' && (
            <div className="space-y-2.5 text-[10.5px] leading-relaxed">
              <div className="p-2.5 border-2 border-[#121212] bg-[#FAF9F5] flex items-start gap-2">
                <Terminal className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  File EA terpadu baru: <code className="font-black">server/integrations/mt5/ReplayFX_RealTradeHub.mq5</code> (<strong>v3.00</strong>). Menggabungkan quote live, catalog pair, deep history <code>CopyRates</code>, tick <code>CopyTicksRange</code>, sync akun/posisi real, dan eksekusi <code>CTrade</code> dalam <strong>1 file EA</strong>.
                </div>
              </div>
              <ol className="list-decimal pl-5 space-y-1.5">
                <li><strong>Lepas EA lama</strong> (<code>ReplayFX_LiveQuoteFeed</code>) dari chart MT5 agar tidak bentrok double-push.</li>
                <li>Salin <code>ReplayFX_RealTradeHub.mq5</code> ke folder <code>MQL5/Experts/</code> MT5 kamu.</li>
                <li>Buka <strong>MetaEditor</strong> → tekan <strong><code>F7</code> (Compile)</strong> → pastikan <code>0 errors</code>.</li>
                <li>Aktifkan tombol <strong>Algo Trading</strong> di toolbar MT5 &amp; pastikan URL backend ada di <strong>Tools → Options → Expert Advisors → Allow WebRequest</strong>.</li>
                <li>Pasang <code>ReplayFX_RealTradeHub</code> di <strong>1 chart saja</strong>, lalu atur Inputs:
                  <ul className="list-disc pl-5 mt-1 text-[10px]">
                    <li><code>InpEnableTrading = true</code></li>
                    <li><code>InpAllowRealAccount = true</code> (khusus akun Real seperti Exness-MT5Real48)</li>
                    <li><code>InpMaxLotPerOrder</code> (mis. <code>0.05</code>), <code>InpMaxTotalLot</code>, <code>InpMaxOpenPositions</code>, <code>InpMaxDailyLossAccount</code></li>
                    <li><code>InpMagicNumber = 20261224</code> (memisahkan order web dari order manual HP)</li>
                  </ul>
                </li>
                <li>Kembali ke tab <strong>Kontrol &amp; Guard</strong>, tinjau checklist hijau, ketik <strong><code>REAL</code></strong> lalu klik <strong>ARM EKSEKUSI MT5</strong>.</li>
              </ol>
              <div className="p-2 border border-[#059669] bg-[#E7F9F0] text-[#065F46] text-[9.5px]">
                Catatan: file read-only <code>ReplayFX_LiveQuoteFeed.mq5 v2.12</code> tetap disimpan utuh jika suatu saat ingin kembali ke mode baca saja.
              </div>
            </div>
          )}
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
