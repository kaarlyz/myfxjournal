import path from 'node:path';

export type ChartBridgeCommandType =
  | 'ADD_DRAWING'
  | 'DELETE_DRAWING'
  | 'CLEAR_DRAWINGS'
  | 'APPLY_PLAN'
  | 'EXECUTE_ORDER'
  | 'SET_SYMBOL_TF'
  | 'CONTROL_REPLAY'
  | 'NOTIFY';

export interface ChartBridgeCommand {
  id: string;
  type: ChartBridgeCommandType;
  payload: Record<string, any>;
  source: string;
  createdAt: number;
  status: 'pending' | 'acked' | 'failed';
  result?: any;
  error?: string;
}

export interface ChartBridgeStateSnapshot {
  route: 'live-terminal' | 'backtest' | string;
  symbol: string;
  timeframe: string;
  mode: 'live' | 'live-backtest' | 'replay' | string;
  bid: number;
  ask: number;
  spreadPoints?: number;
  balance: number;
  equity?: number;
  floatingPnl?: number;
  currency?: string;
  isPlaying?: boolean;
  openPositions: Array<{
    id: string;
    side: string;
    lot: number;
    entryPrice: number;
    slPrice?: number | null;
    tpPrice?: number | null;
    pnl?: number;
  }>;
  pendingOrders: Array<{
    id: string;
    orderType: string;
    side: string;
    entryPrice: number;
    slPrice?: number;
    tpPrice?: number;
    volume?: number;
  }>;
  drawings: Array<Record<string, any>>;
  candles: Array<{ time: number | string; open: number; high: number; low: number; close: number }>;
  updatedAt: number;
}

const MAX_HISTORY = 40;
const ACTIVE_THRESHOLD_MS = 10_000;

class ChartAgentBridge {
  private latestState: ChartBridgeStateSnapshot | null = null;
  private queue: ChartBridgeCommand[] = [];
  private history: ChartBridgeCommand[] = [];
  private seq = 1;
  private lastMcpRequestAt = 0;

  updateState(snapshot: Omit<ChartBridgeStateSnapshot, 'updatedAt'>) {
    this.latestState = {
      ...snapshot,
      candles: Array.isArray(snapshot.candles) ? snapshot.candles.slice(-120) : [],
      drawings: Array.isArray(snapshot.drawings) ? snapshot.drawings.slice(-200) : [],
      updatedAt: Date.now(),
    };
    return { ok: true, updatedAt: this.latestState.updatedAt };
  }

  getState(markMcpCaller = false) {
    if (markMcpCaller) this.lastMcpRequestAt = Date.now();
    const now = Date.now();
    return {
      connected: Boolean(this.latestState && now - this.latestState.updatedAt <= ACTIVE_THRESHOLD_MS),
      state: this.latestState,
      ageMs: this.latestState ? now - this.latestState.updatedAt : null,
    };
  }

  enqueueCommand(type: ChartBridgeCommandType, payload: Record<string, any>, source = 'mcp'): ChartBridgeCommand {
    this.lastMcpRequestAt = Date.now();
    const cmd: ChartBridgeCommand = {
      id: `cb_${Date.now()}_${this.seq++}`,
      type,
      payload: payload || {},
      source,
      createdAt: Date.now(),
      status: 'pending',
    };
    this.queue.push(cmd);
    if (this.queue.length > MAX_HISTORY) this.queue.splice(0, this.queue.length - MAX_HISTORY);
    this.history.unshift(cmd);
    if (this.history.length > MAX_HISTORY) this.history.length = MAX_HISTORY;
    return cmd;
  }

  popPendingCommands(): ChartBridgeCommand[] {
    const out = this.queue.filter((c) => c.status === 'pending');
    this.queue = [];
    return out;
  }

  ackCommand(id: string, ok: boolean, result?: any, error?: string) {
    const cmd = this.history.find((c) => c.id === id);
    if (!cmd) return null;
    cmd.status = ok ? 'acked' : 'failed';
    cmd.result = result;
    cmd.error = error;
    return cmd;
  }

  getStatus() {
    const now = Date.now();
    return {
      chartConnected: Boolean(this.latestState && now - this.latestState.updatedAt <= ACTIVE_THRESHOLD_MS),
      chartRoute: this.latestState?.route ?? null,
      chartSymbol: this.latestState?.symbol ?? null,
      chartTimeframe: this.latestState?.timeframe ?? null,
      lastStateAgeMs: this.latestState ? now - this.latestState.updatedAt : null,
      mcpActiveRecently: this.lastMcpRequestAt > 0 && now - this.lastMcpRequestAt <= 60_000,
      lastMcpRequestAt: this.lastMcpRequestAt || null,
      pendingCount: this.queue.length,
      recentCommands: this.history.slice(0, 10),
      mcpScriptPath: path.resolve(__dirname, '..', '..', 'integrations', 'mcp', 'replayfx-chart-mcp.mjs'),
    };
  }
}

export const chartAgentBridge = new ChartAgentBridge();
