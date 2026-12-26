import { Router, Request, Response } from 'express';
import { Mt5CommandAction, mt5TradeBridge } from '../services/mt5TradeBridge';

const router = Router();

const VALID_ACTIONS = new Set<Mt5CommandAction>([
  'OPEN_MARKET',
  'PLACE_PENDING',
  'MODIFY_POSITION',
  'MODIFY_ORDER',
  'CLOSE_POSITION',
  'CLOSE_SIDE',
  'CLOSE_ALL',
  'CANCEL_ORDER',
  'CANCEL_ALL_PENDING',
  'SYNC_GUARDS',
]);

// POST /api/mt5-trade/state — Called by ReplayFX_RealTradeHub.mq5 v3.00 to sync account/positions/orders/deals & poll commands
router.post('/state', (req: Request, res: Response) => {
  const commands = mt5TradeBridge.ingestStateAndPopCommands(req.body || {});
  return res.json({ ok: true, commands });
});

// POST /api/mt5-trade/commands/result — Called by EA after executing/rejecting a command
router.post('/commands/result', (req: Request, res: Response) => {
  const updated = mt5TradeBridge.reportCommandResult(req.body || {});
  return res.json({ ok: true, updated });
});

// GET /api/mt5-trade/status — Live account, positions, pending, deals, armed status & recent commands
router.get('/status', async (_req: Request, res: Response) => {
  const status = await mt5TradeBridge.getStatus();
  return res.json({ ok: true, ...status });
});

// POST /api/mt5-trade/arm — Explicit 2-step arming (requires confirmText "REAL" for real accounts)
router.post('/arm', async (req: Request, res: Response) => {
  const body = req.body || {};
  const result = mt5TradeBridge.arm({
    confirmText: body.confirmText,
    allowBotsReal: typeof body.allowBotsReal === 'boolean' ? body.allowBotsReal : undefined,
    allowManualReal: typeof body.allowManualReal === 'boolean' ? body.allowManualReal : undefined,
    settings: body.settings && typeof body.settings === 'object' ? body.settings : undefined,
  });
  const status = await mt5TradeBridge.getStatus();
  if (!result.ok) {
    return res.status(400).json({ ok: false, error: result.error, ...status });
  }
  return res.json({ ok: true, ...status });
});

// POST /api/mt5-trade/disarm — Immediately disarm real execution & cancel queued opens
router.post('/disarm', async (_req: Request, res: Response) => {
  mt5TradeBridge.disarm('user_click');
  const status = await mt5TradeBridge.getStatus();
  return res.json({ ok: true, ...status });
});

// POST /api/mt5-trade/settings — Update web-side risk caps & bot execution toggle
router.post('/settings', async (req: Request, res: Response) => {
  mt5TradeBridge.updateSettings(req.body || {});
  const status = await mt5TradeBridge.getStatus();
  return res.json({ ok: true, ...status });
});

// POST /api/mt5-trade/order — Enqueue real MT5 command (double-guarded server + EA)
router.post('/order', (req: Request, res: Response) => {
  const body = req.body || {};
  const action = String(body.action || '').trim().toUpperCase() as Mt5CommandAction;
  if (!VALID_ACTIONS.has(action)) {
    return res.status(400).json({ ok: false, error: `Invalid action: ${action}` });
  }
  const sideRaw = body.side ? String(body.side).toUpperCase() : undefined;
  const side =
    sideRaw === 'BUY' || sideRaw === 'LONG'
      ? 'BUY'
      : sideRaw === 'SELL' || sideRaw === 'SHORT'
        ? 'SELL'
        : undefined;
  const otRaw = body.orderType ? String(body.orderType).toUpperCase() : undefined;
  const orderType =
    otRaw === 'BUY_LIMIT' || otRaw === 'SELL_LIMIT' || otRaw === 'BUY_STOP' || otRaw === 'SELL_STOP'
      ? otRaw
      : undefined;

  const result = mt5TradeBridge.enqueueCommand({
    action,
    clientOrderId: body.clientOrderId ? String(body.clientOrderId) : undefined,
    symbol: body.symbol ? String(body.symbol) : undefined,
    side,
    orderType,
    ticket: body.ticket !== undefined ? Number(body.ticket) : undefined,
    volume: body.volume !== undefined ? Number(body.volume) : undefined,
    price: body.price !== undefined ? Number(body.price) : undefined,
    sl: body.sl !== undefined ? Number(body.sl) : undefined,
    tp: body.tp !== undefined ? Number(body.tp) : undefined,
    comment: body.comment ? String(body.comment) : undefined,
    commentPrefix: body.commentPrefix ? String(body.commentPrefix) : undefined,
    onlyMagic: typeof body.onlyMagic === 'boolean' ? body.onlyMagic : undefined,
    tag:
      body.tag === 'GRID' || body.tag === 'POLA_N' || body.tag === 'KILL'
        ? body.tag
        : 'MANUAL',
  });
  if (!result.ok) {
    return res.status(400).json({ ok: false, error: result.error });
  }
  return res.json({ ok: true, command: result.command, deduplicated: Boolean(result.deduplicated) });
});

// POST /api/mt5-trade/kill — Emergency Kill Switch: disarm + cancel all pending + close all positions
router.post('/kill', async (req: Request, res: Response) => {
  const body = req.body || {};
  const result = mt5TradeBridge.killSwitch({
    onlyMagic: typeof body.onlyMagic === 'boolean' ? body.onlyMagic : undefined,
    symbol: body.symbol ? String(body.symbol) : undefined,
  });
  const status = await mt5TradeBridge.getStatus();
  return res.json({ ...result, status });
});

export default router;
