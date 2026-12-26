import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { prisma } from '../prisma';

export type Mt5TradeMode = 'REAL' | 'DEMO' | 'CONTEST' | 'UNKNOWN';
export type Mt5CommandAction =
  | 'OPEN_MARKET'
  | 'PLACE_PENDING'
  | 'MODIFY_POSITION'
  | 'MODIFY_ORDER'
  | 'CLOSE_POSITION'
  | 'CLOSE_SIDE'
  | 'CLOSE_ALL'
  | 'CANCEL_ORDER'
  | 'CANCEL_ALL_PENDING'
  | 'SYNC_GUARDS';

export type Mt5CommandStatus = 'QUEUED' | 'DISPATCHED' | 'FILLED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED';

export interface Mt5AccountSnapshot {
  login: number;
  name: string;
  broker: string;
  server: string;
  currency: string;
  leverage: number;
  tradeMode: Mt5TradeMode;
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
  clientOrderId?: string;
  action: Mt5CommandAction;
  symbol?: string;
  side?: 'BUY' | 'SELL';
  orderType?: 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';
  ticket?: number;
  maxLotPerOrder?: number;
  maxTotalLot?: number;
  maxOpenPositions?: number;
  maxDailyLossAccount?: number;
  maxSpreadPoints?: number;
  maxSlippagePoints?: number;
  volume?: number;
  price?: number;
  sl?: number;
  tp?: number;
  comment?: string;
  commentPrefix?: string;
  onlyMagic?: boolean;
  tag?: 'MANUAL' | 'GRID' | 'POLA_N' | 'KILL';
  createdAtMs: number;
  expiresAtMs: number;
  dispatchedAtMs?: number;
  completedAtMs?: number;
  status: Mt5CommandStatus;
  retcode?: number;
  retcodeDesc?: string;
  resultTicket?: number;
  resultDeal?: number;
  resultPrice?: number;
  resultVolume?: number;
  error?: string;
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

const CONNECTED_THRESHOLD_MS = 6000;
const AUDIT_FILE = path.join(process.cwd(), 'data', 'mt5-trade-audit.jsonl');
const RISK_REDUCING_ACTIONS = new Set<Mt5CommandAction>([
  'CLOSE_POSITION',
  'CLOSE_SIDE',
  'CLOSE_ALL',
  'CANCEL_ORDER',
  'CANCEL_ALL_PENDING',
]);

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

class Mt5TradeBridge {
  private account: Mt5AccountSnapshot | null = null;
  private positions: Mt5OpenPosition[] = [];
  private orders: Mt5PendingOrder[] = [];
  private deals: Mt5ClosedDeal[] = [];
  private lastSeenAt = 0;

  // Safe default: ALWAYS disarmed on server boot!
  private armed = false;
  private armedAtMs: number | null = null;
  private armedAccountLogin: number | null = null;

  private settings: Mt5WebGuardSettings = {
    allowBotsReal: false,
    allowManualReal: true,
    maxLotPerOrder: 0.05,
    maxTotalLot: 0.50,
    maxOpenPositions: 10,
    maxDailyLossAccount: 0,
    maxSpreadPoints: 0,
    maxSlippagePoints: 30,
    onlyMagicForCloseAll: true,
  };

  private queue: Mt5TradeCommand[] = [];
  private history: Mt5TradeCommand[] = [];
  private clientOrderMap = new Map<string, Mt5TradeCommand>();

  private appendAudit(event: string, data: Record<string, unknown>) {
    try {
      const dir = path.dirname(AUDIT_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const line = JSON.stringify({ ts: new Date().toISOString(), event, ...data });
      fs.appendFileSync(AUDIT_FILE, line + '\n', 'utf8');
    } catch {
      // Never break trading/risk flow if audit write fails
    }
  }

  private expireStaleCommands() {
    const now = Date.now();
    const stillPending: Mt5TradeCommand[] = [];
    for (const cmd of this.queue) {
      if (now > cmd.expiresAtMs) {
        cmd.status = 'EXPIRED';
        cmd.completedAtMs = now;
        cmd.error = 'Command expired before EA picked it up';
        this.recordHistory(cmd);
        this.appendAudit('COMMAND_EXPIRED', { cmdId: cmd.id, action: cmd.action, symbol: cmd.symbol });
      } else {
        stillPending.push(cmd);
      }
    }
    this.queue = stillPending;
  }

  private recordHistory(cmd: Mt5TradeCommand) {
    this.history = [cmd, ...this.history.filter((c) => c.id !== cmd.id)].slice(0, 120);
  }

  isConnected(): boolean {
    return this.lastSeenAt > 0 && Date.now() - this.lastSeenAt <= CONNECTED_THRESHOLD_MS;
  }

  ingestStateAndPopCommands(payload: {
    account?: any;
    positions?: any[];
    orders?: any[];
    deals?: any[];
  }): Mt5TradeCommand[] {
    const now = Date.now();
    this.lastSeenAt = now;

    const a = payload?.account;
    if (a && typeof a === 'object') {
      const nextLogin = Math.round(num(a.login, 0));
      // Auto-disarm if MT5 switched accounts!
      if (this.armed && this.armedAccountLogin !== null && nextLogin !== this.armedAccountLogin) {
        const prevLogin = this.armedAccountLogin;
        this.armed = false;
        this.armedAtMs = null;
        this.armedAccountLogin = null;
        this.appendAudit('AUTO_DISARM_ACCOUNT_CHANGED', { prevLogin, nextLogin });
      }
      const tm = String(a.tradeMode || 'UNKNOWN').toUpperCase();
      const tradeMode: Mt5TradeMode =
        tm === 'REAL' || tm === 'DEMO' || tm === 'CONTEST' ? (tm as Mt5TradeMode) : 'UNKNOWN';
      this.account = {
        login: nextLogin,
        name: String(a.name || ''),
        broker: String(a.broker || ''),
        server: String(a.server || ''),
        currency: String(a.currency || 'USD').toUpperCase(),
        leverage: Math.round(num(a.leverage, 0)),
        tradeMode,
        balance: num(a.balance, 0),
        equity: num(a.equity, 0),
        margin: num(a.margin, 0),
        freeMargin: num(a.freeMargin, 0),
        marginLevel: num(a.marginLevel, 0),
        profit: num(a.profit, 0),
        stopOutLevel: num(a.stopOutLevel, 0),
        todayClosedPnl: num(a.todayClosedPnl, 0),
        todayClosedCount: Math.round(num(a.todayClosedCount, 0)),
        eaVersion: String(a.eaVersion || '3.00'),
        tradingEnabled: Boolean(a.tradingEnabled),
        allowRealAccount: Boolean(a.allowRealAccount),
        terminalTradeAllowed: Boolean(a.terminalTradeAllowed),
        accountTradeAllowed: Boolean(a.accountTradeAllowed),
        magicNumber: Math.round(num(a.magicNumber, 20261224)),
        maxLotPerOrder: num(a.maxLotPerOrder, 0.05),
        maxTotalLot: num(a.maxTotalLot, 0.5),
        maxOpenPositions: Math.round(num(a.maxOpenPositions, 10)),
        maxDailyLossAccount: num(a.maxDailyLossAccount, 0),
        maxSpreadPoints: Math.round(num(a.maxSpreadPoints, 0)),
        maxSlippagePoints: Math.round(num(a.maxSlippagePoints, 30)),
        allowedSymbols: String(a.allowedSymbols || ''),
      };
    }

    if (Array.isArray(payload?.positions)) {
      this.positions = payload.positions
        .filter((p) => p && num(p.ticket) > 0)
        .map((p) => ({
          ticket: Math.round(num(p.ticket)),
          symbol: String(p.symbol || ''),
          side: String(p.side || '').toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
          volume: num(p.volume),
          openPrice: num(p.openPrice),
          currentPrice: num(p.currentPrice),
          sl: num(p.sl),
          tp: num(p.tp),
          profit: num(p.profit),
          swap: num(p.swap),
          magic: Math.round(num(p.magic)),
          openTimeMs: Math.round(num(p.openTimeMs)),
          comment: String(p.comment || ''),
        }));
    }

    if (Array.isArray(payload?.orders)) {
      this.orders = payload.orders
        .filter((o) => o && num(o.ticket) > 0)
        .map((o) => {
          const ot = String(o.orderType || '').toUpperCase();
          const validOt =
            ot === 'BUY_LIMIT' || ot === 'SELL_LIMIT' || ot === 'BUY_STOP' || ot === 'SELL_STOP'
              ? (ot as Mt5PendingOrder['orderType'])
              : 'OTHER';
          return {
            ticket: Math.round(num(o.ticket)),
            symbol: String(o.symbol || ''),
            orderType: validOt,
            volume: num(o.volume),
            openPrice: num(o.openPrice),
            sl: num(o.sl),
            tp: num(o.tp),
            magic: Math.round(num(o.magic)),
            setupTimeMs: Math.round(num(o.setupTimeMs)),
            comment: String(o.comment || ''),
          };
        });
    }

    if (Array.isArray(payload?.deals)) {
      this.deals = payload.deals
        .filter((d) => d && num(d.deal) > 0)
        .map((d) => ({
          deal: Math.round(num(d.deal)),
          positionId: Math.round(num(d.positionId)),
          symbol: String(d.symbol || ''),
          side: String(d.side || '').toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
          volume: num(d.volume),
          price: num(d.price),
          profit: num(d.profit),
          swap: num(d.swap),
          commission: num(d.commission),
          magic: Math.round(num(d.magic)),
          timeMs: Math.round(num(d.timeMs)),
          comment: String(d.comment || ''),
        }));
    }

    this.expireStaleCommands();
    const toDispatch = this.queue.splice(0, 10);
    for (const cmd of toDispatch) {
      cmd.status = 'DISPATCHED';
      cmd.dispatchedAtMs = now;
      this.recordHistory(cmd);
    }
    return toDispatch;
  }

  reportCommandResult(payload: {
    cmdId: string;
    status: string;
    retcode?: number;
    retcodeDesc?: string;
    ticket?: number;
    deal?: number;
    price?: number;
    maxLotPerOrder?: number;
  maxTotalLot?: number;
  maxOpenPositions?: number;
  maxDailyLossAccount?: number;
  maxSpreadPoints?: number;
  maxSlippagePoints?: number;
  volume?: number;
    error?: string;
  }) {
    const cmdId = String(payload?.cmdId || '').trim();
    if (!cmdId) return null;
    const statusRaw = String(payload?.status || 'REJECTED').toUpperCase();
    const status: Mt5CommandStatus =
      statusRaw === 'FILLED' || statusRaw === 'EXPIRED' || statusRaw === 'REJECTED'
        ? (statusRaw as Mt5CommandStatus)
        : 'REJECTED';

    const existing = this.history.find((c) => c.id === cmdId);
    if (existing) {
      existing.status = status;
      existing.completedAtMs = Date.now();
      existing.retcode = num(payload.retcode, 0);
      existing.retcodeDesc = String(payload.retcodeDesc || '');
      existing.resultTicket = num(payload.ticket, 0);
      existing.resultDeal = num(payload.deal, 0);
      existing.resultPrice = num(payload.price, 0);
      existing.resultVolume = num(payload.volume, 0);
      existing.error = String(payload.error || '');
    }
    this.appendAudit('COMMAND_RESULT', {
      cmdId,
      action: existing?.action,
      symbol: existing?.symbol,
      status,
      retcode: payload.retcode,
      retcodeDesc: payload.retcodeDesc,
      ticket: payload.ticket,
      price: payload.price,
      volume: payload.volume,
      error: payload.error,
      login: this.account?.login,
      tradeMode: this.account?.tradeMode,
    });
    return existing || null;
  }

  arm(opts: {
    confirmText?: string;
    allowBotsReal?: boolean;
    allowManualReal?: boolean;
    settings?: Partial<Mt5WebGuardSettings>;
  }): { ok: boolean; error?: string } {
    if (!this.isConnected() || !this.account) {
      return { ok: false, error: 'EA ReplayFX_RealTradeHub v3.00 belum terhubung / offline.' };
    }
    if (!this.account.tradingEnabled) {
      return { ok: false, error: 'Input InpEnableTrading masih false di MT5 EA.' };
    }
    if (!this.account.terminalTradeAllowed) {
      return { ok: false, error: 'Tombol Algo Trading di toolbar MT5 masih mati (OFF).' };
    }
    if (!this.account.accountTradeAllowed) {
      return { ok: false, error: 'Izin trading akun di MT5 tidak aktif.' };
    }
    const isReal = this.account.tradeMode === 'REAL';
    if (isReal && !this.account.allowRealAccount) {
      return { ok: false, error: 'Input InpAllowRealAccount masih false untuk akun REAL di MT5 EA.' };
    }
    const required = isReal ? 'REAL' : 'DEMO';
    const given = String(opts.confirmText || '').trim().toUpperCase();
    if (given !== required) {
      return { ok: false, error: `Konfirmasi wajib mengetik "${required}".` };
    }

    if (opts.settings) this.updateSettings(opts.settings, false);
    if (typeof opts.allowBotsReal === 'boolean') this.settings.allowBotsReal = opts.allowBotsReal;
    if (typeof opts.allowManualReal === 'boolean') this.settings.allowManualReal = opts.allowManualReal;

    this.armed = true;
    this.armedAtMs = Date.now();
    this.armedAccountLogin = this.account.login;
    this.syncGuardsToEa();
    this.appendAudit('ARMED', {
      login: this.account.login,
      server: this.account.server,
      tradeMode: this.account.tradeMode,
      allowBotsReal: this.settings.allowBotsReal,
      allowManualReal: this.settings.allowManualReal,
      maxLotPerOrder: this.settings.maxLotPerOrder,
    });
    return { ok: true };
  }

  disarm(reason = 'manual'): void {
    this.armed = false;
    this.armedAtMs = null;
    this.armedAccountLogin = null;
    const kept: Mt5TradeCommand[] = [];
    for (const cmd of this.queue) {
      if (RISK_REDUCING_ACTIONS.has(cmd.action)) {
        kept.push(cmd);
      } else {
        cmd.status = 'CANCELLED';
        cmd.completedAtMs = Date.now();
        cmd.error = `Disarmed (${reason})`;
        this.recordHistory(cmd);
      }
    }
    this.queue = kept;
    this.appendAudit('DISARMED', { reason, login: this.account?.login });
  }

  syncGuardsToEa(): { ok: boolean; command?: Mt5TradeCommand } {
    if (!this.isConnected() || !this.account) return { ok: false };
    const now = Date.now();
    // Replace any queued SYNC_GUARDS so EA only receives the latest values
    this.queue = this.queue.filter((c) => c.action !== 'SYNC_GUARDS');
    const cmd: Mt5TradeCommand = {
      id: `rfx_guard_${now}_${crypto.randomBytes(2).toString('hex')}`,
      action: 'SYNC_GUARDS',
      maxLotPerOrder: this.settings.maxLotPerOrder,
      maxTotalLot: this.settings.maxTotalLot,
      maxOpenPositions: this.settings.maxOpenPositions,
      maxDailyLossAccount: this.settings.maxDailyLossAccount,
      maxSpreadPoints: this.settings.maxSpreadPoints,
      maxSlippagePoints: this.settings.maxSlippagePoints,
      createdAtMs: now,
      expiresAtMs: now + 20_000,
      status: 'QUEUED',
    };
    this.queue.push(cmd);
    this.recordHistory(cmd);
    this.appendAudit('SYNC_GUARDS_QUEUED', { ...this.settings, login: this.account.login });
    return { ok: true, command: cmd };
  }

  updateSettings(patch: Partial<Mt5WebGuardSettings>, pushToEa = true): Mt5WebGuardSettings {
    if (typeof patch.allowBotsReal === 'boolean') this.settings.allowBotsReal = patch.allowBotsReal;
    if (typeof patch.allowManualReal === 'boolean') this.settings.allowManualReal = patch.allowManualReal;
    if (Number.isFinite(Number(patch.maxLotPerOrder)) && Number(patch.maxLotPerOrder) >= 0) {
      this.settings.maxLotPerOrder = Number(patch.maxLotPerOrder);
    }
    if (Number.isFinite(Number(patch.maxTotalLot)) && Number(patch.maxTotalLot) >= 0) {
      this.settings.maxTotalLot = Number(patch.maxTotalLot);
    }
    if (Number.isFinite(Number(patch.maxOpenPositions)) && Number(patch.maxOpenPositions) >= 0) {
      this.settings.maxOpenPositions = Math.round(Number(patch.maxOpenPositions));
    }
    if (Number.isFinite(Number(patch.maxDailyLossAccount)) && Number(patch.maxDailyLossAccount) >= 0) {
      this.settings.maxDailyLossAccount = Number(patch.maxDailyLossAccount);
    }
    if (Number.isFinite(Number(patch.maxSpreadPoints)) && Number(patch.maxSpreadPoints) >= 0) {
      this.settings.maxSpreadPoints = Math.round(Number(patch.maxSpreadPoints));
    }
    if (Number.isFinite(Number(patch.maxSlippagePoints)) && Number(patch.maxSlippagePoints) >= 0) {
      this.settings.maxSlippagePoints = Math.round(Number(patch.maxSlippagePoints));
    }
    if (typeof patch.onlyMagicForCloseAll === 'boolean') {
      this.settings.onlyMagicForCloseAll = patch.onlyMagicForCloseAll;
    }
    if (pushToEa) {
      this.syncGuardsToEa();
    }
    return { ...this.settings };
  }

  enqueueCommand(input: {
    action: Mt5CommandAction;
    clientOrderId?: string;
    symbol?: string;
    side?: 'BUY' | 'SELL';
    orderType?: 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';
    ticket?: number;
    maxLotPerOrder?: number;
  maxTotalLot?: number;
  maxOpenPositions?: number;
  maxDailyLossAccount?: number;
  maxSpreadPoints?: number;
  maxSlippagePoints?: number;
  volume?: number;
    price?: number;
    sl?: number;
    tp?: number;
    comment?: string;
    commentPrefix?: string;
    onlyMagic?: boolean;
    tag?: 'MANUAL' | 'GRID' | 'POLA_N' | 'KILL';
  }): { ok: boolean; error?: string; command?: Mt5TradeCommand; deduplicated?: boolean } {
    this.expireStaleCommands();

    const cid = input.clientOrderId ? String(input.clientOrderId).trim() : '';
    if (cid && this.clientOrderMap.has(cid)) {
      const prev = this.clientOrderMap.get(cid)!;
      if (Date.now() - prev.createdAtMs < 600_000) {
        return { ok: true, command: prev, deduplicated: true };
      }
    }

    if (!this.isConnected() || !this.account) {
      return { ok: false, error: 'EA ReplayFX_RealTradeHub v3.00 offline — order tidak dikirim.' };
    }
    if (!this.account.tradingEnabled) {
      return { ok: false, error: 'InpEnableTrading=false di MT5 EA.' };
    }

    const isRiskReducing = RISK_REDUCING_ACTIONS.has(input.action);
    if (!isRiskReducing) {
      if (!this.armed) {
        return { ok: false, error: 'Eksekusi REAL MT5 masih DISARMED. Aktifkan dulu lewat tombol ARM MT5.' };
      }
      if (this.account.tradeMode === 'REAL' && !this.account.allowRealAccount) {
        return { ok: false, error: 'InpAllowRealAccount=false untuk akun REAL di MT5 EA.' };
      }
      const isBot = input.tag === 'GRID' || input.tag === 'POLA_N';
      if (isBot && !this.settings.allowBotsReal) {
        return { ok: false, error: 'Eksekusi otomatis bot (Grid/Pola N) belum diizinkan pada pengaturan ARM.' };
      }
      if (!isBot && input.tag !== 'KILL' && !this.settings.allowManualReal) {
        return { ok: false, error: 'Eksekusi manual web sedang dimatikan pada pengaturan ARM.' };
      }

      if (input.action === 'OPEN_MARKET' || input.action === 'PLACE_PENDING') {
        const vol = num(input.volume, 0);
        if (vol <= 0) return { ok: false, error: 'Volume tidak valid.' };
        const effectiveMaxLot = Math.min(
          this.settings.maxLotPerOrder > 0 ? this.settings.maxLotPerOrder : Infinity,
          this.account.maxLotPerOrder > 0 ? this.account.maxLotPerOrder : Infinity,
        );
        if (Number.isFinite(effectiveMaxLot) && vol > effectiveMaxLot + 1e-9) {
          return { ok: false, error: `Lot ${vol} melebihi batas aman Max Lot (${effectiveMaxLot}).` };
        }
        const magicPosCount = this.positions.filter((p) => p.magic === this.account!.magicNumber).length;
        const effectiveMaxPos = Math.min(
          this.settings.maxOpenPositions > 0 ? this.settings.maxOpenPositions : Infinity,
          this.account.maxOpenPositions > 0 ? this.account.maxOpenPositions : Infinity,
        );
        if (Number.isFinite(effectiveMaxPos) && magicPosCount >= effectiveMaxPos) {
          return { ok: false, error: `Jumlah posisi terbuka (${magicPosCount}) sudah mencapai batas Max Positions (${effectiveMaxPos}).` };
        }
        const effectiveDailyLoss =
          this.settings.maxDailyLossAccount > 0 && this.account.maxDailyLossAccount > 0
            ? Math.min(this.settings.maxDailyLossAccount, this.account.maxDailyLossAccount)
            : this.settings.maxDailyLossAccount || this.account.maxDailyLossAccount;
        if (effectiveDailyLoss > 0) {
          const dayPnl = this.account.todayClosedPnl + this.account.profit;
          if (dayPnl <= -Math.abs(effectiveDailyLoss)) {
            return { ok: false, error: `Daily Loss Limit (${effectiveDailyLoss} ${this.account.currency}) sudah tercapai.` };
          }
        }
      }
    }

    const now = Date.now();
    const ttlMs =
      input.action === 'OPEN_MARKET'
        ? 10_000
        : input.action === 'PLACE_PENDING'
          ? 15_000
          : 20_000;
    const cmd: Mt5TradeCommand = {
      id: `rfx_${now}_${crypto.randomBytes(3).toString('hex')}`,
      clientOrderId: cid || undefined,
      action: input.action,
      symbol: input.symbol ? String(input.symbol).trim() : undefined,
      side: input.side,
      orderType: input.orderType,
      ticket: input.ticket ? Math.round(num(input.ticket)) : undefined,
      volume: input.volume !== undefined ? num(input.volume) : undefined,
      price: input.price !== undefined ? num(input.price) : undefined,
      sl: input.sl !== undefined ? num(input.sl) : undefined,
      tp: input.tp !== undefined ? num(input.tp) : undefined,
      comment: input.comment ? String(input.comment).slice(0, 28) : undefined,
      commentPrefix: input.commentPrefix ? String(input.commentPrefix).slice(0, 24) : undefined,
      onlyMagic: input.onlyMagic ?? this.settings.onlyMagicForCloseAll,
      tag: input.tag || 'MANUAL',
      createdAtMs: now,
      expiresAtMs: now + ttlMs,
      status: 'QUEUED',
    };
    this.queue.push(cmd);
    this.recordHistory(cmd);
    if (cid) {
      this.clientOrderMap.set(cid, cmd);
      if (this.clientOrderMap.size > 500) {
        const firstKey = this.clientOrderMap.keys().next().value;
        if (firstKey) this.clientOrderMap.delete(firstKey);
      }
    }
    this.appendAudit('COMMAND_QUEUED', {
      cmdId: cmd.id,
      action: cmd.action,
      symbol: cmd.symbol,
      side: cmd.side,
      orderType: cmd.orderType,
      volume: cmd.volume,
      price: cmd.price,
      sl: cmd.sl,
      tp: cmd.tp,
      ticket: cmd.ticket,
      tag: cmd.tag,
      login: this.account.login,
      tradeMode: this.account.tradeMode,
    });
    return { ok: true, command: cmd };
  }

  killSwitch(opts?: { onlyMagic?: boolean; symbol?: string }) {
    this.disarm('kill_switch');
    const onlyMagic = typeof opts?.onlyMagic === 'boolean' ? opts.onlyMagic : this.settings.onlyMagicForCloseAll;
    const cancelRes = this.enqueueCommand({
      action: 'CANCEL_ALL_PENDING',
      symbol: opts?.symbol,
      onlyMagic,
      tag: 'KILL',
    });
    const closeRes = this.enqueueCommand({
      action: 'CLOSE_ALL',
      symbol: opts?.symbol,
      onlyMagic,
      tag: 'KILL',
    });
    this.appendAudit('KILL_SWITCH', { onlyMagic, symbol: opts?.symbol, login: this.account?.login });
    return { ok: true, cancel: cancelRes, close: closeRes };
  }

  async getStatus() {
    this.expireStaleCommands();
    let weakTokenWarning = false;
    try {
      const row = await prisma.systemSetting.findUnique({ where: { key: 'secretToken' } });
      const token = row?.value || process.env.REPLAYFX_SECRET_TOKEN || process.env.SECRET_TOKEN || process.env.WEBHOOK_SECRET || '';
      weakTokenWarning = !token || token === 'replayfx_secret_token_123' || token.length < 16;
    } catch {
      weakTokenWarning = true;
    }
    return {
      connected: this.isConnected(),
      lastSeenAt: this.lastSeenAt || null,
      armed: this.armed && this.isConnected(),
      armedAtMs: this.armedAtMs,
      armedAccountLogin: this.armedAccountLogin,
      account: this.account,
      positions: this.positions,
      orders: this.orders,
      deals: this.deals,
      settings: { ...this.settings },
      queueLength: this.queue.length,
      recentCommands: this.history.slice(0, 30),
      weakTokenWarning,
    };
  }
}

export const mt5TradeBridge = new Mt5TradeBridge();
