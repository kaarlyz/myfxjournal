import { Router, Request, Response } from 'express';
import { chartAgentBridge, ChartBridgeCommandType } from '../services/chartAgentBridge';

const router = Router();

const ALLOWED_TYPES: ChartBridgeCommandType[] = [
  'ADD_DRAWING',
  'DELETE_DRAWING',
  'CLEAR_DRAWINGS',
  'APPLY_PLAN',
  'EXECUTE_ORDER',
  'SET_SYMBOL_TF',
  'CONTROL_REPLAY',
  'NOTIFY',
];

// POST /api/chart-bridge/state — Active browser chart publishes live snapshot for MCP / AI agents
router.post('/state', (req: Request, res: Response) => {
  const body = req.body || {};
  if (!body.symbol) {
    return res.status(400).json({ ok: false, error: 'symbol is required' });
  }
  const result = chartAgentBridge.updateState({
    route: String(body.route || 'live-terminal'),
    symbol: String(body.symbol),
    timeframe: String(body.timeframe || 'M1'),
    mode: String(body.mode || 'live'),
    bid: Number(body.bid || 0),
    ask: Number(body.ask || 0),
    spreadPoints: Number.isFinite(Number(body.spreadPoints)) ? Number(body.spreadPoints) : undefined,
    balance: Number(body.balance || 0),
    equity: Number.isFinite(Number(body.equity)) ? Number(body.equity) : undefined,
    floatingPnl: Number.isFinite(Number(body.floatingPnl)) ? Number(body.floatingPnl) : undefined,
    currency: body.currency ? String(body.currency) : 'USD',
    isPlaying: Boolean(body.isPlaying),
    openPositions: Array.isArray(body.openPositions) ? body.openPositions : [],
    pendingOrders: Array.isArray(body.pendingOrders) ? body.pendingOrders : [],
    drawings: Array.isArray(body.drawings) ? body.drawings : [],
    candles: Array.isArray(body.candles) ? body.candles : [],
  });
  return res.json(result);
});

// GET /api/chart-bridge/state — MCP server reads active chart snapshot
router.get('/state', (req: Request, res: Response) => {
  const fromMcp = req.query.caller === 'mcp';
  return res.json({ ok: true, ...chartAgentBridge.getState(fromMcp) });
});

// GET /api/chart-bridge/status — UI reads bridge health & recent commands
router.get('/status', (_req: Request, res: Response) => {
  return res.json({ ok: true, ...chartAgentBridge.getStatus() });
});

// POST /api/chart-bridge/commands — MCP server queues a chart action (drawing, plan, order, symbol/tf, replay)
router.post('/commands', (req: Request, res: Response) => {
  const type = String(req.body?.type || '').toUpperCase() as ChartBridgeCommandType;
  if (!ALLOWED_TYPES.includes(type)) {
    return res.status(400).json({ ok: false, error: `Unsupported command type: ${type}` });
  }
  const cmd = chartAgentBridge.enqueueCommand(
    type,
    req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {},
    String(req.body?.source || 'mcp'),
  );
  return res.json({ ok: true, command: cmd });
});

// GET /api/chart-bridge/commands/pending — Browser chart polls queued commands to execute immediately
router.get('/commands/pending', (_req: Request, res: Response) => {
  const commands = chartAgentBridge.popPendingCommands();
  return res.json({ ok: true, commands });
});

// POST /api/chart-bridge/commands/:id/ack — Browser reports command execution result
router.post('/commands/:id/ack', (req: Request, res: Response) => {
  const updated = chartAgentBridge.ackCommand(
    String(req.params.id),
    req.body?.ok !== false,
    req.body?.result,
    req.body?.error ? String(req.body.error) : undefined,
  );
  if (!updated) return res.status(404).json({ ok: false, error: 'Command not found' });
  return res.json({ ok: true, command: updated });
});

export default router;
