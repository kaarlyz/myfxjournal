import { Router, Request, Response } from 'express';
import {
  LIVE_TIMEFRAMES,
  LiveTimeframe,
  TickEventPayload,
  liveQuoteHub,
} from '../services/liveQuoteHub';

const router = Router();

// POST /api/live-quotes/tick — Read-only quote ingestion from MT5 EA / Bridge
router.post('/tick', (req: Request, res: Response) => {
  const body = req.body || {};
  const list = Array.isArray(body.ticks) ? body.ticks : [body];
  let accepted = 0;

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const result = liveQuoteHub.ingestTick({
      ...item,
      broker: item.broker ?? body.broker,
      server: item.server ?? body.server,
      accountCurrency: item.accountCurrency ?? body.accountCurrency,
      leverage: item.leverage ?? body.leverage,
      pingMs: item.pingMs ?? body.pingMs,
      eaPushMs: item.eaPushMs ?? body.eaPushMs,
      source: 'mt5',
    });
    if (result) accepted++;
  }

  if (accepted === 0) {
    return res.status(400).json({ ok: false, error: 'Valid symbol, bid, and ask are required.' });
  }
  const commands = liveQuoteHub.popEaCommands();
  return res.json({ ok: true, accepted, ...commands });
});

// POST /api/live-quotes/catalog — Batched full broker symbol catalog sent by MT5 EA (SymbolsTotal(false))
router.post('/catalog', (req: Request, res: Response) => {
  const result = liveQuoteHub.ingestCatalogBatch(req.body || {});
  return res.json({ ok: true, ...result });
});

// GET /api/live-quotes/catalog?q=&category= — Searchable list of all broker symbols
router.get('/catalog', (req: Request, res: Response) => {
  const q = String(req.query.q || '');
  const category = String(req.query.category || '');
  return res.json({ ok: true, ...liveQuoteHub.getCatalog({ q, category }) });
});

// POST /api/live-quotes/catalog/request — Ask MT5 EA to re-scan SymbolsTotal(false) on next push
router.post('/catalog/request', (_req: Request, res: Response) => {
  return res.json({ ok: true, ...liveQuoteHub.requestCatalogSync() });
});

// POST /api/live-quotes/subscribe — Dynamically subscribe & seed ANY broker pair via single EA
router.post('/subscribe', (req: Request, res: Response) => {
  const symbol = String(req.body?.symbol || '').trim();
  const seed = req.body?.seed !== false;
  if (!symbol) {
    return res.status(400).json({ ok: false, error: 'symbol is required.' });
  }
  const result = liveQuoteHub.subscribeSymbol(symbol, seed);
  return res.json({ ok: true, ...result });
});

// POST /api/live-quotes/seed — Initial or chunked deep historical bars sent by MT5 EA via CopyRates
router.post('/seed', (req: Request, res: Response) => {
  const {
    symbol,
    timeframe,
    bars,
    digits,
    pointSize,
    contractSize,
    currencyProfit,
    spreadPoints,
    deep,
    done,
    targetBars,
    brokerTotalBars,
  } = req.body || {};
  if (!symbol || !timeframe || !Array.isArray(bars)) {
    return res.status(400).json({ ok: false, error: 'symbol, timeframe, and bars[] are required.' });
  }
  const accepted = liveQuoteHub.seedBars(String(symbol), String(timeframe), bars, {
    digits,
    pointSize,
    contractSize,
    currencyProfit,
    spreadPoints,
    deep: Boolean(deep),
    done: Boolean(done),
    targetBars: Number.isFinite(Number(targetBars)) ? Number(targetBars) : undefined,
    brokerTotalBars: Number.isFinite(Number(brokerTotalBars)) ? Number(brokerTotalBars) : undefined,
    source: 'mt5',
  });
  return res.json({ ok: true, accepted, progress: liveQuoteHub.getDownloadProgress(String(symbol), String(timeframe)) });
});

// GET /api/live-quotes/symbols — Active symbols, latest quotes & MT5 read-only metadata
router.get('/symbols', (_req: Request, res: Response) => {
  return res.json({ ok: true, ...liveQuoteHub.listSymbols() });
});

// GET /api/live-quotes/snapshot?symbol=BTCUSDc&timeframe=M1&limit=1500
router.get('/snapshot', (req: Request, res: Response) => {
  const symbol = String(req.query.symbol || '').trim();
  const timeframe = String(req.query.timeframe || 'M1').trim().toUpperCase();
  const limit = Number(req.query.limit || 1500);
  if (!symbol) {
    return res.status(400).json({ ok: false, error: 'symbol query parameter is required.' });
  }
  const snap = liveQuoteHub.getSnapshot(symbol, timeframe, Number.isFinite(limit) ? limit : 1500);
  return res.json({ ok: true, ...snap });
});

// GET /api/live-quotes/stream?symbol=BTCUSDc&timeframe=M1 — Real-time SSE feed
router.get('/stream', (req: Request, res: Response) => {
  const requestedSymbol = String(req.query.symbol || '').trim();
  const rawTf = String(req.query.timeframe || 'M1').trim().toUpperCase();
  const tf: LiveTimeframe = LIVE_TIMEFRAMES.includes(rawTf as LiveTimeframe) ? (rawTf as LiveTimeframe) : 'M1';

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  let pausedForDrain = false;

  const sendEvent = (event: string, data: unknown, allowDropWhenBackpressured = false) => {
    if (closed || res.writableEnded || res.destroyed) return;
    if (allowDropWhenBackpressured && pausedForDrain) return;
    try {
      const ok = res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      if (!ok && !pausedForDrain) {
        pausedForDrain = true;
        res.once('drain', () => {
          pausedForDrain = false;
        });
      }
    } catch {
      cleanup();
    }
  };

  sendEvent('hello', {
    ok: true,
    symbol: requestedSymbol || null,
    timeframe: tf,
    ...liveQuoteHub.listSymbols(),
  });

  if (requestedSymbol) {
    const snap = liveQuoteHub.getSnapshot(requestedSymbol, tf, 1500);
    sendEvent('snapshot', snap);
  }

  const onTick = (payload: TickEventPayload) => {
    if (requestedSymbol && payload.symbol.toLowerCase() !== requestedSymbol.toLowerCase()) {
      return;
    }
    sendEvent(
      'tick',
      {
        symbol: payload.symbol,
        quote: payload.quote,
        bar: payload.barsByTf[tf],
        sourceSwitched: Boolean(payload.sourceSwitched),
      },
      !payload.sourceSwitched,
    );
  };

  const onSeeded = (evt: { symbol: string; timeframe: LiveTimeframe }) => {
    if (!requestedSymbol || evt.symbol.toLowerCase() !== requestedSymbol.toLowerCase()) {
      return;
    }
    if (evt.timeframe !== tf) return;
    sendEvent('snapshot', {
      ...liveQuoteHub.getSnapshot(requestedSymbol, tf, 1500),
      reason: 'seeded',
    });
  };

  const onProgress = (prog: any) => {
    if (!requestedSymbol || String(prog?.symbol || '').toLowerCase() !== requestedSymbol.toLowerCase()) {
      return;
    }
    sendEvent('progress', prog);
  };

  const onCatalog = (evt: { count: number; updatedAt: number }) => {
    sendEvent('catalog', evt);
  };

  liveQuoteHub.on('tick', onTick);
  liveQuoteHub.on('seeded', onSeeded);
  liveQuoteHub.on('progress', onProgress);
  liveQuoteHub.on('catalog', onCatalog);

  const heartbeat = setInterval(() => {
    if (closed || res.writableEnded || res.destroyed) {
      cleanup();
      return;
    }
    try {
      res.write(': ping\n\n');
    } catch {
      cleanup();
    }
  }, 15_000);

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    liveQuoteHub.off('tick', onTick);
    liveQuoteHub.off('seeded', onSeeded);
    liveQuoteHub.off('progress', onProgress);
    liveQuoteHub.off('catalog', onCatalog);
  };

  req.on('close', cleanup);
  res.on('close', cleanup);
});

// GET /api/live-quotes/history/list — Recorded tick & bar coverage per symbol (persisted across restarts)
router.get('/history/list', (_req: Request, res: Response) => {
  return res.json({ ok: true, ...liveQuoteHub.listHistory() });
});

// POST /api/live-quotes/history/pull — Queue chunked deep historical download from MT5 EA
router.post('/history/pull', (req: Request, res: Response) => {
  const symbol = String(req.body?.symbol || '').trim();
  const timeframe = String(req.body?.timeframe || 'M1').trim().toUpperCase();
  const allTimeframes = Boolean(req.body?.allTimeframes);
  if (!symbol) {
    return res.status(400).json({ ok: false, error: 'symbol is required.' });
  }
  const result = liveQuoteHub.requestDeepHistory(symbol, timeframe, allTimeframes);
  return res.json({ ok: true, ...result });
});

// GET /api/live-quotes/history/status?symbol=BTCUSDc&timeframe=M1&all=1 — Check deep download progress
router.get('/history/status', (req: Request, res: Response) => {
  const symbol = String(req.query.symbol || '').trim();
  const timeframe = String(req.query.timeframe || 'M1').trim().toUpperCase();
  if (!symbol) {
    return res.status(400).json({ ok: false, error: 'symbol query parameter is required.' });
  }
  return res.json({
    ok: true,
    progress: liveQuoteHub.getDownloadProgress(symbol, timeframe),
    allProgress: liveQuoteHub.getAllDownloadProgress(symbol),
  });
});

// GET /api/live-quotes/history/older?symbol=BTCUSDc&timeframe=M1&beforeTime=...&limit=1500
router.get('/history/older', (req: Request, res: Response) => {
  const symbol = String(req.query.symbol || '').trim();
  const timeframe = String(req.query.timeframe || 'M1').trim().toUpperCase();
  const beforeTime = Number(req.query.beforeTime || 0);
  const limit = Number(req.query.limit || 1500);
  if (!symbol || !Number.isFinite(beforeTime) || beforeTime <= 0) {
    return res.status(400).json({ ok: false, error: 'symbol and positive beforeTime query parameters are required.' });
  }
  return res.json({ ok: true, ...liveQuoteHub.getOlderBars(symbol, timeframe, beforeTime, Number.isFinite(limit) ? limit : 1500) });
});

// GET /api/live-quotes/history/replay?symbol=BTCUSDc&timeframe=M1 — Full bars & real Bid/Ask ticks for isolated backtest
router.get('/history/replay', (req: Request, res: Response) => {
  const symbol = String(req.query.symbol || '').trim();
  const timeframe = String(req.query.timeframe || 'M1').trim().toUpperCase();
  if (!symbol) {
    return res.status(400).json({ ok: false, error: 'symbol query parameter is required.' });
  }
  const data = liveQuoteHub.getReplayData(symbol, timeframe);
  return res.json({ ok: true, ...data });
});

// POST /api/live-quotes/ticks/pull — Queue chunked real historical tick pull (CopyTicksRange) from MT5 EA (days=0 => full broker archive)
router.post('/ticks/pull', (req: Request, res: Response) => {
  const symbol = String(req.body?.symbol || '').trim();
  const rawDays = req.body?.days;
  const days = rawDays === undefined || rawDays === null || rawDays === '' ? 0 : Math.max(0, Math.round(Number(rawDays) || 0));
  if (!symbol) {
    return res.status(400).json({ ok: false, error: 'symbol is required.' });
  }
  const result = liveQuoteHub.requestDeepTicks(symbol, days);
  return res.json({ ok: true, ...result });
});

// GET /api/live-quotes/ticks/status?symbol=BTCUSDc — Check real historical tick download progress
router.get('/ticks/status', (req: Request, res: Response) => {
  const symbol = String(req.query.symbol || '').trim();
  if (!symbol) {
    return res.status(400).json({ ok: false, error: 'symbol query parameter is required.' });
  }
  return res.json({ ok: true, progress: liveQuoteHub.getTickDownloadProgress(symbol) });
});

// POST /api/live-quotes/ticks/seed — Chunked historical Bid/Ask ticks pushed by MT5 EA via CopyTicksRange
router.post('/ticks/seed', (req: Request, res: Response) => {
  const { symbol, ticks, digits, pointSize, contractSize, targetDays, done } = req.body || {};
  if (!symbol || !Array.isArray(ticks)) {
    return res.status(400).json({ ok: false, error: 'symbol and ticks[] are required.' });
  }
  const accepted = liveQuoteHub.ingestHistoricalTicks(String(symbol), ticks, {
    digits,
    pointSize,
    contractSize,
    targetDays: Number.isFinite(Number(targetDays)) ? Number(targetDays) : undefined,
    done: Boolean(done),
  });
  return res.json({ ok: true, accepted, progress: liveQuoteHub.getTickDownloadProgress(String(symbol)) });
});

// POST /api/live-quotes/simulator — Safe mock live tick generator for testing without MT5
router.post('/simulator', (req: Request, res: Response) => {
  const { action, symbol, basePrice, spreadPoints, intervalMs } = req.body || {};
  if (action === 'stop') {
    return res.json({ ok: true, ...liveQuoteHub.stopSimulator() });
  }
  const result = liveQuoteHub.startSimulator({ symbol, basePrice, spreadPoints, intervalMs });
  return res.json({ ok: true, ...result });
});

export default router;
