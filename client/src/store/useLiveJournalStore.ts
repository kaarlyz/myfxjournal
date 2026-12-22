import { create } from 'zustand';
import { apiUrl, apiFetch, defaultHeaders } from '../utils/api';

export interface TradingAccount {
  id: string;
  name: string;
  platform: string;
  broker?: string;
  brokerServer?: string;
  accountNumber?: string;
  accountType: string;
  accountModel?: string;
  centMultiplier: number;
  leverage?: string;
  currency: string;
  initialBalance: number;
  currentBalance: number;
  currentEquity: number | null;
  freeMargin: number | null;
  lastSnapshotAt: string | null;
  notes: string | null;
  source: string;
  autoCreated: boolean;
  status: string;
}

interface LiveTrade {
  id: string;
  tradingAccountId: string;
  source: string;
  symbol: string;
  side: string;
  lot: number;
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  closePrice: number | null;
  openTime: string;
  closeTime: string | null;
  profit: number | null;
  riskMoney: number | null;
  strategyTag: string | null;
  emotionTag: string | null;
  mistakeTag: string | null;
  notes: string | null;
  screenshots: string | null;
}

interface LiveJournalStore {
  accounts: TradingAccount[];
  activeAccountId: string | null;
  trades: LiveTrade[];
  summary: any | null;
  liveCharts: any | null;
  loading: boolean;
  error: string | null;
  sseStatus: 'offline' | 'connecting' | 'live';
  
  fetchAccounts: () => Promise<void>;
  createAccount: (data: any) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
  setActiveAccountId: (id: string | null) => void;
  
  fetchTrades: () => Promise<void>;
  fetchSummary: () => Promise<void>;
  addTrade: (data: any) => Promise<void>;
  deleteTrade: (id: string) => Promise<void>;
  
  listenToSSE: () => void;
}

let _sseActive = false;
let _sseAbortController: AbortController | null = null;
let _sseTimerId: ReturnType<typeof setTimeout> | null = null;

export const useLiveJournalStore = create<LiveJournalStore>((set, get) => ({
  accounts: [],
  activeAccountId: null,
  trades: [],
  summary: null,
  liveCharts: null,
  loading: false,
  error: null,
  sseStatus: 'offline',

  listenToSSE: () => {
    if (_sseActive) return;
    _sseActive = true;

    let retryCount = 0;
    const MAX_RETRIES = 20;
    const BASE_DELAY_MS = 5_000;
    const MAX_DELAY_MS = 120_000;

    async function connect() {
      if (!_sseActive) return;
      _sseAbortController?.abort();
      const controller = new AbortController();
      _sseAbortController = controller;
      set({ sseStatus: 'connecting' });

      try {
        // Use authenticated fetch + ReadableStream instead of EventSource so Bearer JWT is sent
        const res = await apiFetch(apiUrl('/events/stream'), {
          headers: defaultHeaders({ Accept: 'text/event-stream' }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (_sseActive) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let sepIdx = buffer.indexOf('\n\n');
          while (sepIdx !== -1) {
            const rawBlock = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            sepIdx = buffer.indexOf('\n\n');

            let dataStr = '';
            for (const line of rawBlock.split('\n')) {
              if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;

            try {
              const data = JSON.parse(dataStr);
              if (data.type === 'CONNECTED') {
                retryCount = 0;
                set({ sseStatus: 'live' });
              } else if (data.type === 'ACCOUNT_SNAPSHOT') {
                const { accountId, currentBalance, currentEquity, freeMargin, lastSnapshotAt } = data;
                set((state) => ({
                  accounts: state.accounts.map((acc) =>
                    acc.id === accountId
                      ? { ...acc, currentBalance, currentEquity, freeMargin: freeMargin ?? acc.freeMargin, lastSnapshotAt }
                      : acc,
                  ),
                }));
                if (get().activeAccountId === accountId) {
                  get().fetchSummary();
                }
              } else if (data.type === 'TRADE_EVENT') {
                get().fetchAccounts();
                get().fetchTrades();
                get().fetchSummary();
              }
            } catch (err) {
              console.error('SSE Error processing message', err);
            }
          }
        }
      } catch {
        // Reconnect below with backoff
      }

      if (!_sseActive) return;
      retryCount++;
      if (retryCount > MAX_RETRIES) {
        set({ sseStatus: 'offline' });
        _sseActive = false;
        return;
      }

      const delay = Math.min(BASE_DELAY_MS * Math.pow(2, retryCount - 1), MAX_DELAY_MS);
      set({ sseStatus: 'offline' });
      if (_sseTimerId) clearTimeout(_sseTimerId);
      _sseTimerId = setTimeout(() => void connect(), delay);
    }

    void connect();
  },

  fetchAccounts: async () => {
    set({ loading: true, error: null });
    try {
      const res = await apiFetch(apiUrl('/accounts'), { headers: defaultHeaders() });
      if (!res.ok) throw new Error('Failed to fetch accounts');
      const data = await res.json();
      const validAccounts = Array.isArray(data) ? data : [];
      const normalizedAccounts = validAccounts.map(acc => ({
        ...acc,
        currentBalance: acc.currentBalance ?? acc.initialBalance ?? 0,
        currentEquity: acc.currentEquity ?? acc.currentBalance ?? acc.initialBalance ?? 0,
        currency: acc.currency || "USD",
        status: acc.status || "Active"
      }));
      set({ accounts: normalizedAccounts, loading: false });
      if (normalizedAccounts.length > 0 && !get().activeAccountId) {
        const sorted = [...normalizedAccounts].sort((a, b) => new Date(b.lastSnapshotAt || 0).getTime() - new Date(a.lastSnapshotAt || 0).getTime());
        set({ activeAccountId: sorted[0].id });
        // Since activeAccountId changed, need to fetch trades and summary
        get().fetchTrades();
        get().fetchSummary();
      }
    } catch (err: any) {
      set({ error: err.message, loading: false });
    }
  },

  createAccount: async (data) => {
    set({ loading: true, error: null });
    try {
      const res = await apiFetch(apiUrl('/accounts'), {
        method: 'POST',
        headers: defaultHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(data)
      });
      if (!res.ok) throw new Error('Failed to create account');
      await get().fetchAccounts();
    } catch (err: any) {
      set({ error: err.message, loading: false });
      throw err;
    }
  },

  deleteAccount: async (id) => {
    set({ loading: true, error: null });
    try {
      const res = await apiFetch(apiUrl(`/accounts/${id}`), {
        method: 'DELETE',
        headers: defaultHeaders()
      });
      if (!res.ok) throw new Error('Failed to delete account');
      if (get().activeAccountId === id) {
        set({ activeAccountId: null });
      }
      await get().fetchAccounts();
    } catch (err: any) {
      set({ error: err.message, loading: false });
      throw err;
    }
  },

  setActiveAccountId: (id) => {
    set({ activeAccountId: id });
    get().fetchTrades();
    get().fetchSummary();
  },

  fetchTrades: async () => {
    const { activeAccountId } = get();
    set({ loading: true, error: null });
    try {
      const path = activeAccountId 
        ? `/live-trades?accountId=${activeAccountId}`
        : '/live-trades';
      const res = await apiFetch(apiUrl(path), { headers: defaultHeaders() });
      if (!res.ok) throw new Error('Failed to fetch trades');
      const data = await res.json();
      const validTrades = Array.isArray(data) ? data : [];
      const normalizedTrades = validTrades.map(trade => ({
        ...trade,
        lot: trade.lot ?? 0,
        entryPrice: trade.entryPrice ?? 0,
        closePrice: trade.closePrice ?? null,
        profit: trade.profit ?? 0,
        commission: trade.commission ?? 0,
        swap: trade.swap ?? 0,
        rMultiple: trade.rMultiple ?? 0,
        status: trade.closeTime ? 'CLOSED' : 'OPEN'
      }));
      set({ trades: normalizedTrades, loading: false });
    } catch (err: any) {
      set({ error: err.message, loading: false });
    }
  },

  fetchSummary: async () => {
    const { activeAccountId } = get();
    try {
      const path = activeAccountId 
        ? `/live-trades/summary?accountId=${activeAccountId}`
        : '/live-trades/summary';
      const res = await apiFetch(apiUrl(path), { headers: defaultHeaders() });
      if (res.ok) {
        const data = await res.json();
        set({
          summary: data.summary ? { ...data.summary, ...data, summary: undefined, charts: undefined } : data,
          liveCharts: data.charts || null,
        });
      }
    } catch (err) {
      console.error(err);
    }
  },

  addTrade: async (data) => {
    set({ loading: true, error: null });
    try {
      const res = await apiFetch(apiUrl('/live-trades'), {
        method: 'POST',
        headers: defaultHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(data)
      });
      if (!res.ok) throw new Error('Failed to save trade');
      await get().fetchTrades();
      await get().fetchSummary();
      await get().fetchAccounts(); // Update balance
    } catch (err: any) {
      set({ error: err.message, loading: false });
      throw err;
    }
  },

  deleteTrade: async (id) => {
    set({ loading: true, error: null });
    try {
      const res = await apiFetch(apiUrl(`/live-trades/${id}`), {
        method: 'DELETE',
        headers: defaultHeaders()
      });
      if (!res.ok) throw new Error('Failed to delete trade');
      await get().fetchTrades();
      await get().fetchSummary();
      await get().fetchAccounts();
    } catch (err: any) {
      set({ error: err.message, loading: false });
      throw err;
    }
  }
}));
