import { Router, Request, Response } from 'express';
import { prisma } from '../prisma';
import { mt5Events } from './mt5-integration';

const router = Router();

const LIVE_TERMINAL_SOURCE = 'LIVE_TERMINAL';
const LIVE_TERMINAL_PLATFORM = 'MT5_FORWARD';

function safeNumber(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function currencyToUsd(amount: number, currency: string, usdIdrRate: number, idcPerIdr: number): number {
  const cur = currency.toUpperCase();
  const rate = Math.max(1, usdIdrRate || 18300);
  if (cur === 'IDC') return amount / Math.max(1, idcPerIdr || 100) / rate;
  if (cur === 'USC' || cur === 'CENT') return amount / 100;
  if (cur === 'IDR') return amount / rate;
  return amount;
}

function currencyToIdr(amount: number, currency: string, usdIdrRate: number, idcPerIdr: number): number {
  const cur = currency.toUpperCase();
  const rate = Math.max(1, usdIdrRate || 18300);
  if (cur === 'IDC') return amount / Math.max(1, idcPerIdr || 100);
  if (cur === 'IDR') return amount;
  if (cur === 'USC' || cur === 'CENT') return (amount / 100) * rate;
  return amount * rate;
}

function inferMarketType(symbol: string): string {
  const s = symbol.toUpperCase();
  if (/BTC|ETH|SOL|BNB|XRP|LTC|DOGE/.test(s)) return 'Crypto';
  if (/XAU|XAG|GOLD|SILVER/.test(s)) return 'Gold';
  if (/US30|US500|NAS|USTEC|NSX|SPX|DE30|JP225|UK100/.test(s)) return 'Index';
  return 'Forex';
}

// Prevent duplicate account creation under concurrent StrictMode / multi-tab calls
const ensureAccountLocks = new Map<string, Promise<any>>();

// POST /api/live-terminal/account/ensure — Find or create persistent DB forward-test TradingAccount
router.post('/account/ensure', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const requestedId = body.accountId ? String(body.accountId) : null;
    const currency = String(body.currency || 'IDC').toUpperCase();
    const initialBalance = Math.max(0, safeNumber(body.initialBalance, 10_000_000));
    const centMultiplier = Math.max(1, safeNumber(body.centMultiplier, currency === 'IDC' || currency === 'USC' ? 100 : 1));
    const broker = body.broker ? String(body.broker) : 'Exness';
    const brokerServer = body.brokerServer ? String(body.brokerServer) : null;
    const leverage = body.leverage ? String(body.leverage) : '1:200';
    const defaultName = String(body.name || `Live Forward Test (${currency})`);
    const lockKey = requestedId ? `id:${requestedId}` : `cur:${currency}`;

    const runEnsure = async () => {
      let account = null;
      if (requestedId) {
        account = await prisma.tradingAccount.findUnique({ where: { id: requestedId } });
      }
      if (!account) {
        account = await prisma.tradingAccount.findFirst({
          where: { source: LIVE_TERMINAL_SOURCE, currency },
          orderBy: { createdAt: 'asc' },
        });
      }
      if (!account) {
        account = await prisma.tradingAccount.create({
          data: {
            name: defaultName,
            platform: LIVE_TERMINAL_PLATFORM,
            broker,
            brokerServer,
            server: brokerServer,
            accountType: currency === 'IDC' || currency === 'USC' ? 'CENT' : 'DEMO',
            accountModel: 'Forward Test (Read-Only Feed)',
            centMultiplier,
            leverage,
            status: 'Active',
            currency,
            initialBalance,
            currentBalance: initialBalance,
            currentEquity: initialBalance,
            freeMargin: initialBalance,
            lastSnapshotAt: new Date(),
            source: LIVE_TERMINAL_SOURCE,
            autoCreated: true,
            notes: 'Akun Forward Test persisten dari Live Terminal (/live-terminal). Tidak mengirim order real ke broker.',
          },
        });
        mt5Events.emit('account-snapshot', {
          type: 'ACCOUNT_SNAPSHOT',
          accountId: account.id,
          currentBalance: account.currentBalance,
          currentEquity: account.currentEquity,
          freeMargin: account.freeMargin,
          lastSnapshotAt: account.lastSnapshotAt,
        });
      }
      return account;
    };

    let inflight = ensureAccountLocks.get(lockKey);
    if (!inflight) {
      inflight = runEnsure().finally(() => {
        ensureAccountLocks.delete(lockKey);
      });
      ensureAccountLocks.set(lockKey, inflight);
    }
    const account = await inflight;

    const forwardAccounts = await prisma.tradingAccount.findMany({
      where: { source: LIVE_TERMINAL_SOURCE },
      orderBy: { createdAt: 'asc' },
    });

    return res.json({ ok: true, account, accounts: forwardAccounts });
  } catch (error: any) {
    console.error('Error ensuring live terminal account:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Gagal menyiapkan akun forward test.' });
  }
});

// GET /api/live-terminal/state?accountId=... — Load persisted positions, closed history, & linked dashboard session
router.get('/state', async (req: Request, res: Response) => {
  try {
    const accountId = String(req.query.accountId || '').trim();
    if (!accountId) {
      return res.status(400).json({ ok: false, error: 'accountId is required.' });
    }

    const account = await prisma.tradingAccount.findUnique({ where: { id: accountId } });
    if (!account) {
      return res.status(404).json({ ok: false, error: 'Account not found.' });
    }

    const [openTrades, closedTrades, linkedSession] = await Promise.all([
      prisma.liveTrade.findMany({
        where: { tradingAccountId: accountId, status: 'OPEN', closeTime: null },
        orderBy: { openTime: 'asc' },
      }),
      prisma.liveTrade.findMany({
        where: { tradingAccountId: accountId, status: 'CLOSED' },
        orderBy: { closeTime: 'desc' },
        take: 200,
      }),
      prisma.backtestSession.findFirst({
        where: { notes: { contains: `[LIVE_TERMINAL_ACC:${accountId}]` } },
        select: { id: true, name: true, updatedAt: true },
      }),
    ]);

    return res.json({
      ok: true,
      account,
      openTrades,
      closedTrades,
      journalSessionId: linkedSession?.id ?? null,
    });
  } catch (error: any) {
    console.error('Error loading live terminal state:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Gagal memuat state live terminal.' });
  }
});

// POST /api/live-terminal/account/snapshot — Update live balance/equity/margin/broker metadata
router.post('/account/snapshot', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const accountId = String(body.accountId || '').trim();
    if (!accountId) {
      return res.status(400).json({ ok: false, error: 'accountId is required.' });
    }

    const existing = await prisma.tradingAccount.findUnique({ where: { id: accountId } });
    if (!existing || existing.source !== LIVE_TERMINAL_SOURCE) {
      return res.status(404).json({ ok: false, error: 'Forward test account not found.' });
    }

    const data: Record<string, any> = {
      lastSnapshotAt: new Date(),
    };
    if (body.currentBalance !== undefined && Number.isFinite(Number(body.currentBalance))) {
      data.currentBalance = Number(body.currentBalance);
    }
    if (body.currentEquity !== undefined && Number.isFinite(Number(body.currentEquity))) {
      data.currentEquity = Number(body.currentEquity);
    }
    if (body.freeMargin !== undefined && Number.isFinite(Number(body.freeMargin))) {
      data.freeMargin = Number(body.freeMargin);
    }
    if (body.broker) data.broker = String(body.broker);
    if (body.brokerServer) {
      data.brokerServer = String(body.brokerServer);
      data.server = String(body.brokerServer);
    }
    if (body.leverage) data.leverage = String(body.leverage);

    const updated = await prisma.tradingAccount.update({
      where: { id: accountId },
      data,
    });

    mt5Events.emit('account-snapshot', {
      type: 'ACCOUNT_SNAPSHOT',
      accountId: updated.id,
      currentBalance: updated.currentBalance,
      currentEquity: updated.currentEquity,
      freeMargin: updated.freeMargin,
      lastSnapshotAt: updated.lastSnapshotAt,
    });

    return res.json({ ok: true, account: updated });
  } catch (error: any) {
    console.error('Error updating live terminal snapshot:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Gagal memperbarui snapshot akun.' });
  }
});

// POST /api/live-terminal/trade/open — Persist opened virtual position as LiveTrade
router.post('/trade/open', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const accountId = String(body.accountId || '').trim();
    const positionId = String(body.positionId || '').trim();
    const symbol = String(body.symbol || '').trim();
    const side = String(body.side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    const lot = safeNumber(body.lot, 0);
    const entryPrice = safeNumber(body.entryPrice, 0);

    if (!accountId || !positionId || !symbol || lot <= 0 || entryPrice <= 0) {
      return res.status(400).json({ ok: false, error: 'accountId, positionId, symbol, lot, entryPrice are required.' });
    }

    const account = await prisma.tradingAccount.findUnique({ where: { id: accountId } });
    if (!account) {
      return res.status(404).json({ ok: false, error: 'TradingAccount not found.' });
    }

    const openTime = body.openTime ? new Date(body.openTime) : new Date();
    const notesObj = {
      origin: 'LIVE_TERMINAL',
      layer: body.layer ? Number(body.layer) : 1,
      marginAccount: safeNumber(body.marginAccount, 0),
      ...(body.entryKind === 'SEED' || body.entryKind === 'GRID' || body.entryKind === 'STOP'
        ? { entryKind: body.entryKind }
        : {}),
    };

    const trade = await prisma.liveTrade.upsert({
      where: { positionId },
      update: {
        stopLoss: body.stopLoss !== undefined ? (safeNumber(body.stopLoss) > 0 ? safeNumber(body.stopLoss) : null) : undefined,
        takeProfit: body.takeProfit !== undefined ? (safeNumber(body.takeProfit) > 0 ? safeNumber(body.takeProfit) : null) : undefined,
      },
      create: {
        tradingAccountId: accountId,
        source: LIVE_TERMINAL_SOURCE,
        positionId,
        symbol,
        side,
        lot,
        entryPrice,
        stopLoss: body.stopLoss && safeNumber(body.stopLoss) > 0 ? safeNumber(body.stopLoss) : null,
        takeProfit: body.takeProfit && safeNumber(body.takeProfit) > 0 ? safeNumber(body.takeProfit) : null,
        openTime,
        status: 'OPEN',
        profitCurrency: account.currency,
        strategyTag: body.strategyTag ? String(body.strategyTag) : 'Martingale/Forward',
        notes: JSON.stringify(notesObj),
      },
    });

    mt5Events.emit('trade-update', {
      type: 'TRADE_EVENT',
      eventType: 'OPEN',
      accountId,
      tradeId: trade.id,
      symbol,
    });

    return res.json({ ok: true, trade });
  } catch (error: any) {
    console.error('Error persisting open live terminal trade:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Gagal menyimpan posisi terbuka.' });
  }
});

// POST /api/live-terminal/trade/modify — Persist SL/TP edits from drag or Modify Order popup
router.post('/trade/modify', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const positionId = String(body.positionId || '').trim();
    if (!positionId) {
      return res.status(400).json({ ok: false, error: 'positionId is required.' });
    }
    const existing = await prisma.liveTrade.findUnique({ where: { positionId } });
    if (!existing || existing.source !== LIVE_TERMINAL_SOURCE) {
      return res.status(404).json({ ok: false, error: 'Open forward-test trade not found.' });
    }
    const data: Record<string, any> = {};
    if (body.stopLoss !== undefined) {
      const v = safeNumber(body.stopLoss, 0);
      data.stopLoss = v > 0 ? v : null;
    }
    if (body.takeProfit !== undefined) {
      const v = safeNumber(body.takeProfit, 0);
      data.takeProfit = v > 0 ? v : null;
    }
    const trade = await prisma.liveTrade.update({ where: { positionId }, data });
    mt5Events.emit('trade-update', {
      type: 'TRADE_EVENT',
      eventType: 'MODIFY',
      accountId: existing.tradingAccountId,
      tradeId: trade.id,
      symbol: existing.symbol,
    });
    return res.json({ ok: true, trade });
  } catch (error: any) {
    console.error('Error modifying live terminal trade:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Gagal memperbarui SL/TP.' });
  }
});

// POST /api/live-terminal/trade/close — Persist closed trade(s) and update account balance atomically
router.post('/trade/close', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const accountId = String(body.accountId || '').trim();
    const items: Array<any> = Array.isArray(body.trades) ? body.trades : [];
    const nextBalance = body.currentBalance !== undefined ? safeNumber(body.currentBalance) : null;
    const nextEquity = body.currentEquity !== undefined ? safeNumber(body.currentEquity) : null;
    const nextFreeMargin = body.freeMargin !== undefined ? safeNumber(body.freeMargin) : null;

    if (!accountId || items.length === 0) {
      return res.status(400).json({ ok: false, error: 'accountId and trades[] are required.' });
    }

    const account = await prisma.tradingAccount.findUnique({ where: { id: accountId } });
    if (!account) {
      return res.status(404).json({ ok: false, error: 'TradingAccount not found.' });
    }

    const closedCount = await prisma.$transaction(async (tx) => {
      let count = 0;
      for (const item of items) {
        const positionId = String(item.positionId || '').trim();
        if (!positionId) continue;

        const closeTime = item.closeTime ? new Date(item.closeTime) : new Date();
        const closePrice = safeNumber(item.closePrice, 0);
        const profit = safeNumber(item.profit, 0);
        const reason = String(item.reason || 'MANUAL');
        const notes = `Forward Test (${reason})${item.layer ? ` • Layer #${item.layer}` : ''}`;

        const existing = await tx.liveTrade.findUnique({ where: { positionId } });
        if (existing) {
          if (existing.status === 'CLOSED') continue;
          await tx.liveTrade.update({
            where: { positionId },
            data: {
              status: 'CLOSED',
              closePrice: closePrice > 0 ? closePrice : existing.entryPrice,
              closeTime,
              profit,
              profitCurrency: account.currency,
              notes,
            },
          });
          count++;
        } else {
          // If client closed a position whose open call hadn't landed yet, record the full closed trade
          const symbol = String(item.symbol || 'BTCUSDc');
          const side = String(item.side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
          await tx.liveTrade.create({
            data: {
              tradingAccountId: accountId,
              source: LIVE_TERMINAL_SOURCE,
              positionId,
              symbol,
              side,
              lot: Math.max(0.001, safeNumber(item.lot, 0.01)),
              entryPrice: Math.max(0, safeNumber(item.entryPrice, closePrice)),
              closePrice: closePrice > 0 ? closePrice : safeNumber(item.entryPrice, 0),
              openTime: item.openTime ? new Date(item.openTime) : closeTime,
              closeTime,
              status: 'CLOSED',
              profit,
              profitCurrency: account.currency,
              strategyTag: 'Martingale/Forward',
              notes,
            },
          });
          count++;
        }
      }

      if (account.source === LIVE_TERMINAL_SOURCE && nextBalance !== null) {
        await tx.tradingAccount.update({
          where: { id: accountId },
          data: {
            currentBalance: nextBalance,
            currentEquity: nextEquity ?? nextBalance,
            freeMargin: nextFreeMargin ?? nextBalance,
            lastSnapshotAt: new Date(),
          },
        });
      }

      return count;
    });

    mt5Events.emit('trade-update', {
      type: 'TRADE_EVENT',
      eventType: 'CLOSE',
      accountId,
      closedCount,
    });
    if (nextBalance !== null) {
      mt5Events.emit('account-snapshot', {
        type: 'ACCOUNT_SNAPSHOT',
        accountId,
        currentBalance: nextBalance,
        currentEquity: nextEquity ?? nextBalance,
        freeMargin: nextFreeMargin ?? nextBalance,
        lastSnapshotAt: new Date(),
      });
    }

    return res.json({ ok: true, closedCount });
  } catch (error: any) {
    console.error('Error closing live terminal trades:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Gagal menutup transaksi di database.' });
  }
});

// POST /api/live-terminal/account/reset — Reset forward-test account balance (optionally clear trades)
router.post('/account/reset', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const accountId = String(body.accountId || '').trim();
    const initialBalance = Math.max(0, safeNumber(body.initialBalance, 10_000_000));
    const clearTrades = Boolean(body.clearTrades);

    if (!accountId) {
      return res.status(400).json({ ok: false, error: 'accountId is required.' });
    }

    const existing = await prisma.tradingAccount.findUnique({ where: { id: accountId } });
    if (!existing || existing.source !== LIVE_TERMINAL_SOURCE) {
      return res.status(404).json({ ok: false, error: 'Forward test account not found.' });
    }

    const account = await prisma.$transaction(async (tx) => {
      if (clearTrades) {
        await tx.liveTrade.deleteMany({ where: { tradingAccountId: accountId } });
      } else {
        // Close out only orphaned open positions when preserving journal history
        await tx.liveTrade.deleteMany({ where: { tradingAccountId: accountId, status: 'OPEN' } });
      }
      return tx.tradingAccount.update({
        where: { id: accountId },
        data: {
          initialBalance,
          currentBalance: initialBalance,
          currentEquity: initialBalance,
          freeMargin: initialBalance,
          lastSnapshotAt: new Date(),
        },
      });
    });

    mt5Events.emit('trade-update', { type: 'TRADE_EVENT', eventType: 'RESET', accountId });
    mt5Events.emit('account-snapshot', {
      type: 'ACCOUNT_SNAPSHOT',
      accountId,
      currentBalance: account.currentBalance,
      currentEquity: account.currentEquity,
      freeMargin: account.freeMargin,
      lastSnapshotAt: account.lastSnapshotAt,
    });

    return res.json({ ok: true, account });
  } catch (error: any) {
    console.error('Error resetting live terminal account:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Gagal mereset akun forward test.' });
  }
});

// POST /api/live-terminal/sync-to-dashboard — Sync closed forward-test trades into BacktestSession for full /dashboard analytics
router.post('/sync-to-dashboard', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const accountId = String(body.accountId || '').trim();
    const usdIdrRate = Math.max(1, safeNumber(body.usdIdrRate, 18_300));
    const idcPerIdr = Math.max(1, safeNumber(body.idcPerIdr, 100));
    const defaultSymbol = String(body.symbol || 'BTCUSDc');
    const timeframe = String(body.timeframe || 'M1');

    if (!accountId) {
      return res.status(400).json({ ok: false, error: 'accountId is required.' });
    }

    const account = await prisma.tradingAccount.findUnique({ where: { id: accountId } });
    if (!account) {
      return res.status(404).json({ ok: false, error: 'TradingAccount not found.' });
    }

    const closedTrades = await prisma.liveTrade.findMany({
      where: { tradingAccountId: accountId, status: 'CLOSED' },
      orderBy: { closeTime: 'asc' },
    });

    const tag = `[LIVE_TERMINAL_ACC:${accountId}]`;
    let journalSession = await prisma.backtestSession.findFirst({
      where: { notes: { contains: tag } },
    });

    const balanceCurrency = account.currency === 'IDC' ? 'IDR' : account.currency === 'USC' ? 'CENT' : 'USD';
    const initialForSession = account.currency === 'IDC'
      ? account.initialBalance / idcPerIdr
      : account.initialBalance;

    if (!journalSession) {
      journalSession = await prisma.backtestSession.create({
        data: {
          name: `Live Forward • ${account.name}`,
          sourceMode: 'MANUAL',
          symbol: closedTrades[0]?.symbol || defaultSymbol,
          marketType: inferMarketType(closedTrades[0]?.symbol || defaultSymbol),
          timeframe,
          initialBalance: initialForSession,
          balanceCurrency,
          centMultiplier: account.centMultiplier || 100,
          usdIdrRate,
          riskMode: 'NO_R',
          riskValue: 0,
          priceFeedBroker: account.broker || 'Exness',
          notes: `${tag} Auto-synced from Live Terminal (/live-terminal) on ${new Date().toISOString()}`,
        },
      });
    } else {
      journalSession = await prisma.backtestSession.update({
        where: { id: journalSession.id },
        data: {
          name: `Live Forward • ${account.name}`,
          timeframe,
          usdIdrRate,
          priceFeedBroker: account.broker || 'Exness',
        },
      });
    }

    let syncedCount = 0;
    for (let i = 0; i < closedTrades.length; i++) {
      const lt = closedTrades[i];
      const fingerprint = `live_term_${lt.id}`;
      const rawProfit = safeNumber(lt.profit, 0);
      const netPnlUsd = currencyToUsd(rawProfit, account.currency, usdIdrRate, idcPerIdr);
      const netPnlIdr = currencyToIdr(rawProfit, account.currency, usdIdrRate, idcPerIdr);
      const netPnlPct = account.initialBalance > 0 ? (rawProfit / account.initialBalance) * 100 : 0;
      const result = rawProfit > 0.001 ? 'WIN' : rawProfit < -0.001 ? 'LOSS' : 'BE';
      const side = lt.side === 'SELL' || lt.side === 'SHORT' ? 'SHORT' : 'LONG';
      const durationMinutes = lt.openTime && lt.closeTime
        ? Math.max(0, Math.round((lt.closeTime.getTime() - lt.openTime.getTime()) / 60000))
        : 0;

      const tradeData = {
        sessionId: journalSession.id,
        source: 'MANUAL',
        tradeNumber: i + 1,
        tradeId: lt.positionId || `LT-${i + 1}`,
        symbol: lt.symbol,
        timeframe,
        side,
        entryTime: lt.openTime,
        exitTime: lt.closeTime || lt.openTime,
        entryPrice: lt.entryPrice,
        exitPrice: lt.closePrice ?? lt.entryPrice,
        slPrice: lt.stopLoss,
        tpPrice: lt.takeProfit,
        qty: lt.lot,
        positionValue: lt.lot * lt.entryPrice,
        netPnlUsd,
        netPnlPct,
        netPnlIdr,
        durationMinutes,
        setupTag: lt.strategyTag || 'Live Forward',
        status: 'CLOSED',
        result,
        notes: `${lt.notes || 'Live Terminal Forward Test'} | ${rawProfit.toFixed(2)} ${account.currency}`,
        importFingerprint: fingerprint,
      };

      const existingTrade = await prisma.trade.findFirst({
        where: { sessionId: journalSession.id, importFingerprint: fingerprint },
      });

      if (existingTrade) {
        await prisma.trade.update({ where: { id: existingTrade.id }, data: tradeData });
      } else {
        await prisma.trade.create({ data: tradeData });
      }
      syncedCount++;
    }

    return res.json({
      ok: true,
      journalSessionId: journalSession.id,
      syncedTradesCount: syncedCount,
    });
  } catch (error: any) {
    console.error('Error syncing live terminal to dashboard:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Gagal sinkron ke Dashboard.' });
  }
});

// POST /api/live-terminal/backtest-session/save — Save an isolated Live Terminal backtest run into its own BacktestSession (never touches LiveAccount / LiveTrade)
router.post('/backtest-session/save', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const symbol = String(body.symbol || 'BTCUSDc').trim();
    const timeframe = String(body.timeframe || 'M1').trim().toUpperCase();
    const replayMode = String(body.replayMode || 'bar').toLowerCase() === 'tick' ? 'TICK' : 'BAR';
    const currency = String(body.currency || 'IDC').toUpperCase();
    const usdIdrRate = Math.max(1, safeNumber(body.usdIdrRate, 18_300));
    const idcPerIdr = Math.max(1, safeNumber(body.idcPerIdr, 100));
    const initialBalanceRaw = Math.max(1, safeNumber(body.initialBalance, 10_000_000));
    const tradesInput: Array<any> = Array.isArray(body.trades) ? body.trades : [];
    const existingSessionId = body.sessionId ? String(body.sessionId).trim() : null;
    const broker = String(body.broker || 'Exness');
    const rawStrat = String(body.strategyType || 'MANUAL').toUpperCase();
    const strategyType = ['POLA_N', 'GRID', 'TIMED', 'MIXED', 'MANUAL'].includes(rawStrat) ? rawStrat : 'MANUAL';
    const replayState = body.replayState && typeof body.replayState === 'object' ? body.replayState : null;

    const balanceCurrency = currency === 'IDC' ? 'IDR' : currency === 'USC' ? 'CENT' : 'USD';
    const initialForSession = currency === 'IDC' ? initialBalanceRaw / idcPerIdr : initialBalanceRaw;
    const stratLabel =
      strategyType === 'POLA_N'
        ? 'Pola N Baku'
        : strategyType === 'GRID'
          ? 'Grid/Marti'
          : strategyType === 'TIMED'
            ? 'Jam 04→16'
            : strategyType === 'MIXED'
              ? 'Multi-Strategi'
              : 'Manual';
    const tag = `[LIVE_BACKTEST:${symbol}:${timeframe}:${replayMode}:${strategyType}]`;
    const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const sessionName = String(body.name || `${stratLabel} • ${symbol} ${timeframe} (${replayMode}) ${nowLabel}`);

    let session = existingSessionId
      ? await prisma.backtestSession.findUnique({ where: { id: existingSessionId } })
      : null;

    if (!session) {
      session = await prisma.backtestSession.create({
        data: {
          name: sessionName,
          sourceMode: 'MANUAL',
          symbol,
          marketType: inferMarketType(symbol),
          timeframe,
          initialBalance: initialForSession,
          balanceCurrency,
          centMultiplier: currency === 'IDC' || currency === 'USC' ? 100 : 1,
          usdIdrRate,
          riskMode: 'NO_R',
          riskValue: 0,
          priceFeedBroker: broker,
          notes: `${tag} Isolated ${stratLabel} backtest saved from Live Terminal (/live-terminal) on ${new Date().toISOString()}`,
        },
      });
    } else {
      session = await prisma.backtestSession.update({
        where: { id: session.id },
        data: {
          symbol,
          timeframe,
          usdIdrRate,
          priceFeedBroker: broker,
          notes: `${tag} Updated from Live Terminal (/live-terminal) on ${new Date().toISOString()}`,
          updatedAt: new Date(),
        },
      });
    }

    // Persist full resumable state inside systemSetting (no Prisma migration required!)
    if (replayState) {
      await prisma.systemSetting.upsert({
        where: { key: `live_bt_state:${session.id}` },
        update: { value: JSON.stringify({ ...replayState, strategyType, symbol, timeframe, replayMode, updatedAt: new Date().toISOString() }) },
        create: { key: `live_bt_state:${session.id}`, value: JSON.stringify({ ...replayState, strategyType, symbol, timeframe, replayMode, updatedAt: new Date().toISOString() }) },
      });
    }

    let savedCount = 0;
    const ordered = [...tradesInput].reverse(); // oldest -> newest tradeNumber
    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i];
      const extId = String(t.id || `lb_${i + 1}`);
      const fingerprint = `live_bt_${session.id}_${extId}`;
      const pnlAccount = safeNumber(t.pnlAccount, 0);
      const netPnlUsd = Number.isFinite(Number(t.pnlUsd))
        ? Number(t.pnlUsd)
        : currencyToUsd(pnlAccount, currency, usdIdrRate, idcPerIdr);
      const netPnlIdr = Number.isFinite(Number(t.pnlIdr))
        ? Number(t.pnlIdr)
        : currencyToIdr(pnlAccount, currency, usdIdrRate, idcPerIdr);
      const netPnlPct = initialBalanceRaw > 0 ? (pnlAccount / initialBalanceRaw) * 100 : 0;
      const result = pnlAccount > 0.001 ? 'WIN' : pnlAccount < -0.001 ? 'LOSS' : 'BE';
      const side = String(t.side || 'BUY').toUpperCase() === 'SELL' || String(t.side || '').toUpperCase() === 'SHORT'
        ? 'SHORT'
        : 'LONG';
      const entryTime = t.openTime ? new Date(t.openTime) : new Date();
      const exitTime = t.closeTime ? new Date(t.closeTime) : entryTime;
      const durationMinutes = Math.max(0, Math.round((exitTime.getTime() - entryTime.getTime()) / 60000));
      const qty = Math.max(0.001, safeNumber(t.totalLot ?? t.lot, 0.01));
      const entryPrice = safeNumber(t.avgEntry ?? t.entryPrice, 0);
      const exitPrice = safeNumber(t.exitPrice, entryPrice);

      const tradeData = {
        sessionId: session.id,
        source: 'MANUAL',
        tradeNumber: i + 1,
        tradeId: extId,
        symbol,
        timeframe,
        side,
        entryTime,
        exitTime,
        entryPrice,
        exitPrice,
        qty,
        positionValue: qty * entryPrice,
        netPnlUsd,
        netPnlPct,
        netPnlIdr,
        durationMinutes,
        setupTag: String(t.setupTag || `Live BT (${t.reason || 'CLOSE'})`),
        rMultiple: Number.isFinite(Number(t.rMultiple)) ? Number(t.rMultiple) : null,
        status: 'CLOSED',
        result,
        notes: `Isolated Live Backtest (${replayMode} • ${strategyType}) | ${t.layers || 1} layer | ${pnlAccount.toFixed(2)} ${currency}`,
        importFingerprint: fingerprint,
      };

      const existingTrade = await prisma.trade.findFirst({
        where: { sessionId: session.id, importFingerprint: fingerprint },
      });
      if (existingTrade) {
        await prisma.trade.update({ where: { id: existingTrade.id }, data: tradeData });
      } else {
        await prisma.trade.create({ data: tradeData });
      }
      savedCount++;
    }

    return res.json({
      ok: true,
      sessionId: session.id,
      sessionName: session.name,
      strategyType,
      resumable: Boolean(replayState),
      savedTradesCount: savedCount,
    });
  } catch (error: any) {
    console.error('Error saving isolated live backtest session:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Gagal menyimpan sesi Live Backtest.' });
  }
});

// GET /api/live-terminal/backtest-session/:id/resume — Fetch full resumable snapshot for Live Terminal replay continuation
router.get('/backtest-session/:id/resume', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ ok: false, error: 'sessionId required.' });
    const session = await prisma.backtestSession.findUnique({ where: { id } });
    if (!session) return res.status(404).json({ ok: false, error: 'Session tidak ditemukan.' });
    const stateRow = await prisma.systemSetting.findUnique({ where: { key: `live_bt_state:${id}` } });
    let replayState: any = null;
    if (stateRow?.value) {
      try {
        replayState = JSON.parse(stateRow.value);
      } catch {
        replayState = null;
      }
    }
    const tagMatch = session.notes?.match(/\[LIVE_BACKTEST:([^:\]]+):([^:\]]+):([^:\]]+)(?::([^\]]+))?\]/);
    return res.json({
      ok: true,
      session: {
        id: session.id,
        name: session.name,
        symbol: session.symbol,
        timeframe: session.timeframe,
        balanceCurrency: session.balanceCurrency,
        initialBalance: session.initialBalance,
        notes: session.notes,
        strategyType: tagMatch?.[4] || replayState?.strategyType || 'MANUAL',
        replayMode: (tagMatch?.[3] || replayState?.replayMode || 'BAR').toLowerCase(),
      },
      replayState,
    });
  } catch (error: any) {
    return res.status(500).json({ ok: false, error: error.message || 'Gagal memuat state resume.' });
  }
});

// GET /api/live-terminal/backtest-sessions — List saved Live Backtest & Live Forward Dashboard sessions
router.get('/backtest-sessions', async (_req: Request, res: Response) => {
  try {
    const sessions = await prisma.backtestSession.findMany({
      where: {
        OR: [
          { notes: { contains: '[LIVE_BACKTEST' } },
          { notes: { contains: '[LIVE_TERMINAL_ACC:' } },
        ],
      },
      include: { _count: { select: { trades: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });

    const stateKeys = sessions.map((s) => `live_bt_state:${s.id}`);
    const stateRows = stateKeys.length > 0
      ? await prisma.systemSetting.findMany({ where: { key: { in: stateKeys } }, select: { key: true } })
      : [];
    const resumableSet = new Set(stateRows.map((r) => r.key.replace('live_bt_state:', '')));

    const items = sessions.map((s) => {
      const m = s.notes?.match(/\[LIVE_BACKTEST:([^:\]]+):([^:\]]+):([^:\]]+)(?::([^\]]+))?\]/);
      return {
        id: s.id,
        name: s.name,
        symbol: s.symbol,
        timeframe: s.timeframe,
        balanceCurrency: s.balanceCurrency,
        initialBalance: s.initialBalance,
        tradeCount: s._count.trades,
        kind: s.notes?.includes('[LIVE_BACKTEST') ? 'LIVE_BACKTEST' : 'LIVE_FORWARD',
        strategyType: m?.[4] || 'MANUAL',
        hasResumeState: resumableSet.has(s.id),
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    });

    return res.json({ ok: true, sessions: items });
  } catch (error: any) {
    return res.status(500).json({ ok: false, error: error.message || 'Gagal memuat daftar sesi Live.' });
  }
});

// GET /api/live-terminal/drawings/:symbol — Persisted chart drawings per symbol
router.get('/drawings/:symbol', async (req: Request, res: Response) => {
  try {
    const symbol = String(req.params.symbol || '').trim().toUpperCase();
    if (!symbol) return res.status(400).json({ ok: false, error: 'symbol required' });
    const row = await prisma.systemSetting.findUnique({ where: { key: `live_drawings:${symbol}` } });
    if (!row) return res.json({ ok: true, symbol, drawings: [] });
    let drawings: any[] = [];
    try {
      const parsed = JSON.parse(row.value);
      if (Array.isArray(parsed)) drawings = parsed;
    } catch {
      drawings = [];
    }
    return res.json({ ok: true, symbol, drawings });
  } catch (error: any) {
    return res.status(500).json({ ok: false, error: error.message || 'Gagal memuat drawing.' });
  }
});

// PUT /api/live-terminal/drawings/:symbol — Save chart drawings per symbol
router.put('/drawings/:symbol', async (req: Request, res: Response) => {
  try {
    const symbol = String(req.params.symbol || '').trim().toUpperCase();
    if (!symbol) return res.status(400).json({ ok: false, error: 'symbol required' });
    const drawings = Array.isArray(req.body?.drawings) ? req.body.drawings.slice(0, 300) : [];
    const key = `live_drawings:${symbol}`;
    await prisma.systemSetting.upsert({
      where: { key },
      update: { value: JSON.stringify(drawings) },
      create: { key, value: JSON.stringify(drawings) },
    });
    return res.json({ ok: true, symbol, count: drawings.length });
  } catch (error: any) {
    return res.status(500).json({ ok: false, error: error.message || 'Gagal menyimpan drawing.' });
  }
});

export default router;
