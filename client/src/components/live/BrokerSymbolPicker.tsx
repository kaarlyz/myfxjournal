import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, RefreshCw, Search, Radio, X } from 'lucide-react';
import { apiFetch, apiUrl } from '../../utils/api';

export interface CatalogSymbolItem {
  symbol: string;
  path: string;
  category: string;
  description: string;
  digits: number;
  pointSize: number;
  contractSize: number;
  currencyProfit: string;
  currencyBase: string;
  spreadPoints: number;
  tradeMode: number;
  visible: boolean;
  streaming: boolean;
  subscribed: boolean;
  liveSpreadPoints: number;
  liveBid: number | null;
  liveAsk: number | null;
}

export interface FallbackLiveSymbol {
  symbol: string;
  source: 'mt5' | 'simulator';
  connected: boolean;
  spreadPoints: number;
  digits: number;
  bid: number;
  ask: number;
}

interface BrokerSymbolPickerProps {
  selectedSymbol: string;
  fallbackSymbols: FallbackLiveSymbol[];
  catalogCount: number;
  catalogUpdatedAt: number | null;
  brokerServer: string | null;
  syncSignal: number;
  onSelectSymbol: (symbol: string, sourceHint: 'mt5' | 'simulator') => void;
}

export const BrokerSymbolPicker: React.FC<BrokerSymbolPickerProps> = ({
  selectedSymbol,
  fallbackSymbols,
  catalogCount,
  catalogUpdatedAt,
  brokerServer,
  syncSignal,
  onSelectSymbol,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('ALL');
  const [catalog, setCatalog] = useState<CatalogSymbolItem[]>([]);
  const [categories, setCategories] = useState<Record<string, number>>({});
  const [total, setTotal] = useState<number>(catalogCount);
  const [syncing, setSyncing] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const lastUpdatedAtRef = useRef<number | null>(catalogUpdatedAt);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Auto-focus search input when opened
  useEffect(() => {
    if (open) {
      setTimeout(() => searchRef.current?.focus(), 20);
    }
  }, [open]);

  // Stop spinning once new catalogUpdatedAt arrives from MT5 EA
  useEffect(() => {
    if (catalogUpdatedAt && catalogUpdatedAt !== lastUpdatedAtRef.current) {
      lastUpdatedAtRef.current = catalogUpdatedAt;
      setSyncing(false);
      setSyncMessage(null);
    }
  }, [catalogUpdatedAt]);

  const fetchCatalog = async () => {
    setLoadingList(true);
    try {
      const res = await apiFetch(apiUrl('/live-quotes/catalog'));
      if (!res.ok) return;
      const json = await res.json();
      if (!json.ok) return;
      const rows: CatalogSymbolItem[] = Array.isArray(json.symbols) ? json.symbols : [];
      setCatalog(rows);
      setCategories(json.categories || {});
      setTotal(Number(json.total || rows.length));
      if (json.catalogUpdatedAt && json.catalogUpdatedAt !== lastUpdatedAtRef.current) {
        lastUpdatedAtRef.current = json.catalogUpdatedAt;
        setSyncing(false);
        setSyncMessage(null);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (open || syncSignal > 0) {
      void fetchCatalog();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, syncSignal]);

  const handleRequestSync = async () => {
    setSyncing(true);
    setSyncMessage('Meminta EA v2.00 memindai seluruh pair broker...');
    try {
      const res = await apiFetch(apiUrl('/live-quotes/catalog/request'), { method: 'POST' });
      if (!res.ok) {
        setSyncing(false);
        setSyncMessage('Gagal meminta sync.');
        return;
      }
      // If EA hasn't responded in 6s (e.g. still v1.10 or offline), stop spinner honestly
      setTimeout(() => {
        setSyncing((cur) => {
          if (cur) {
            setSyncMessage('Belum ada respon catalog — pastikan EA v2.00 sudah di-compile (F7) & aktif di 1 chart MT5.');
          }
          return false;
        });
      }, 6000);
    } catch {
      setSyncing(false);
      setSyncMessage('Koneksi backend gagal.');
    }
  };

  // Merge fallback live symbols (like simulator BTCUSDc) when catalog is empty or missing them
  const combinedItems = useMemo(() => {
    const map = new Map<string, CatalogSymbolItem & { sourceHint: 'mt5' | 'simulator' }>();
    for (const item of catalog) {
      map.set(item.symbol.toLowerCase(), { ...item, sourceHint: 'mt5' });
    }
    for (const fb of fallbackSymbols) {
      const k = fb.symbol.toLowerCase();
      if (!map.has(k)) {
        map.set(k, {
          symbol: fb.symbol,
          path: fb.source === 'simulator' ? 'Simulator' : 'Live Feed',
          category: fb.symbol.toUpperCase().includes('BTC') ? 'Crypto' : 'Other',
          description: fb.source === 'simulator' ? 'Test Feed (Simulated)' : 'Active MT5 stream',
          digits: fb.digits,
          pointSize: Math.pow(10, -fb.digits),
          contractSize: 0.01,
          currencyProfit: 'USD',
          currencyBase: '',
          spreadPoints: fb.spreadPoints,
          tradeMode: 4,
          visible: true,
          streaming: fb.connected,
          subscribed: true,
          liveSpreadPoints: fb.spreadPoints,
          liveBid: fb.bid,
          liveAsk: fb.ask,
          sourceHint: fb.source,
        });
      }
    }
    return Array.from(map.values());
  }, [catalog, fallbackSymbols]);

  const categoryOptions = useMemo(() => {
    const ordered = ['Forex', 'Metals', 'Crypto', 'Indices', 'Energies', 'Stocks', 'Other'];
    return [
      { id: 'ALL', label: 'Semua', count: combinedItems.length },
      { id: 'LIVE', label: 'Live', count: combinedItems.filter((x) => x.streaming || x.subscribed).length },
      ...ordered
        .filter((c) => (categories[c] || 0) > 0)
        .map((c) => ({ id: c, label: c, count: categories[c] })),
    ];
  }, [categories, combinedItems]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return combinedItems
      .filter((item) => {
        if (category === 'LIVE' && !item.streaming && !item.subscribed) return false;
        if (category !== 'ALL' && category !== 'LIVE' && item.category !== category) return false;
        if (q) {
          const hay = `${item.symbol} ${item.description} ${item.path} ${item.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, 200);
  }, [combinedItems, category, query]);

  const activeFallback = fallbackSymbols.find((s) => s.symbol === selectedSymbol);
  const badgeCount = Math.max(total, catalogCount);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="h-7 sm:h-8 px-1.5 sm:px-2.5 flex items-center gap-1 sm:gap-1.5 font-mono text-[11px] sm:text-xs font-black bg-white hover:bg-[#FFFDEB] border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] cursor-pointer max-w-[140px] sm:max-w-[220px]"
        title="Pilih dari semua pair broker MT5 (otomatis tanpa attach ulang)"
      >
        <span
          className={`inline-block w-2 h-2 rounded-full shrink-0 ${
            activeFallback?.connected
              ? activeFallback.source === 'mt5'
                ? 'bg-[#089981]'
                : 'bg-[#F59E0B]'
              : 'bg-[#A3A3A3]'
          }`}
        />
        <span className="truncate">{selectedSymbol || 'Pilih Pair'}</span>
        {badgeCount > 0 && (
          <span className="text-[9px] px-1 py-0.5 bg-[#EBF2FF] text-[#1040C0] border border-[#1040C0] font-bold shrink-0">
            {badgeCount}
          </span>
        )}
        <ChevronDown className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
      </button>

      {open && (
        <>
          {/* Mobile backdrop to prevent overlap with chart/header */}
          <div
            className="fixed inset-0 z-40 bg-black/40 sm:hidden"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label="Pilih Pair Broker MT5"
            className="fixed inset-x-2 top-12 max-h-[80dvh] sm:inset-x-auto sm:absolute sm:left-0 sm:top-10 sm:w-[400px] sm:max-h-[480px] z-50 bg-white border-2 border-[#121212] shadow-[4px_4px_0px_0px_#121212] flex flex-col overflow-hidden"
          >
            {/* Search + Sync Header */}
            <div className="p-2 bg-[#121212] flex items-center gap-1.5 shrink-0">
              <div className="flex-1 min-w-0 flex items-center gap-1.5 bg-white px-2 h-8 border border-[#121212]">
                <Search className="w-3.5 h-3.5 text-[#525252] shrink-0" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari pair... XAU, EUR, BTC"
                  className="w-full min-w-0 text-xs font-mono font-bold bg-transparent focus:outline-none text-[#121212]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="text-[#737373] hover:text-[#121212] cursor-pointer shrink-0"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleRequestSync}
                disabled={syncing}
                className="h-8 px-2.5 flex items-center gap-1 bg-[#FFD000] hover:bg-[#F59E0B] text-[#121212] text-[10px] font-black uppercase border border-white/20 cursor-pointer disabled:opacity-60 shrink-0"
                title="Minta EA MT5 scan ulang semua pair broker"
              >
                <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup daftar pair"
                className="sm:hidden h-8 w-8 flex items-center justify-center bg-white/10 text-white border border-white/20 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Categories — wrapped cleanly so scrollbar never overlaps pills */}
            <div className="p-2 bg-[#FAF9F5] border-b border-[#121212] flex flex-wrap items-center gap-1 shrink-0">
              {categoryOptions.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`px-1.5 py-0.5 text-[9px] font-mono font-black uppercase border border-[#121212] whitespace-nowrap cursor-pointer transition-colors ${
                    category === cat.id ? 'bg-[#121212] text-white' : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
                  }`}
                >
                  {cat.label} ({cat.count})
                </button>
              ))}
            </div>

            {/* Info strip */}
            <div className="px-2.5 py-1.5 bg-[#F4F4F0] border-b border-[#121212] flex items-center justify-between gap-2 text-[9px] font-mono text-[#525252] shrink-0">
              <span className="truncate">
                {badgeCount > 0
                  ? `${badgeCount} pair terdeteksi${brokerServer ? ` • ${brokerServer}` : ''}`
                  : 'Katalog broker belum masuk (butuh EA v2.00)'}
              </span>
              {loadingList && <span className="shrink-0">loading...</span>}
            </div>

            {syncMessage && (
              <div className="px-2.5 py-1.5 bg-[#FEF3C7] border-b border-[#B45309] text-[9px] font-mono text-[#92400E] shrink-0">
                {syncMessage}
              </div>
            )}

            {/* Symbol List */}
            <div className="overflow-y-auto overscroll-contain flex-1 min-h-0 divide-y divide-[#E5E5E5]">
              {filteredItems.length === 0 ? (
                <div className="p-4 text-center text-[10px] font-mono text-[#525252]">
                  Tidak ada pair cocok dengan filter.
                </div>
              ) : (
                filteredItems.map((item) => {
                  const isSelected = item.symbol.toLowerCase() === selectedSymbol.toLowerCase();
                  const isDisabled = item.tradeMode === 0;
                  return (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => {
                        onSelectSymbol(item.symbol, item.sourceHint);
                        setOpen(false);
                      }}
                      className={`w-full px-2.5 py-2 flex items-center justify-between text-left gap-2 cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#EBF2FF]' : 'bg-white hover:bg-[#FFFDEB]'
                      } ${isDisabled ? 'opacity-60' : ''}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {item.streaming ? (
                            <Radio className="w-3 h-3 text-[#089981] shrink-0" />
                          ) : (
                            <span className="inline-block w-2 h-2 rounded-full bg-[#D4D4D4] shrink-0" />
                          )}
                          <span className="font-mono text-xs font-black text-[#121212]">{item.symbol}</span>
                          <span className="text-[8px] font-mono font-bold uppercase px-1 bg-[#F4F4F0] border border-[#A3A3A3] text-[#525252]">
                            {item.category}
                          </span>
                          {item.sourceHint === 'simulator' ? (
                            <span className="text-[8px] font-mono font-bold uppercase px-1 bg-[#FEF3C7] text-[#B45309] border border-[#B45309]">
                              SIM
                            </span>
                          ) : item.visible ? (
                            <span className="text-[8px] font-mono font-bold uppercase px-1 bg-[#E7F9F0] text-[#059669]">
                              MW
                            </span>
                          ) : (
                            <span className="text-[8px] font-mono uppercase px-1 text-[#737373]">
                              AUTO
                            </span>
                          )}
                          {isDisabled && (
                            <span className="text-[8px] font-mono font-bold uppercase px-1 bg-[#FDECEC] text-[#DC2626]">
                              OFF
                            </span>
                          )}
                        </div>
                        {item.description && (
                          <div className="text-[9px] text-[#525252] truncate pl-4 mt-0.5">{item.description}</div>
                        )}
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        {item.streaming && item.liveBid !== null ? (
                          <div className="text-[10px] font-bold text-[#121212]">
                            {item.liveBid.toFixed(item.digits)}
                          </div>
                        ) : (
                          <div className="text-[9px] text-[#737373]">klik = stream</div>
                        )}
                        <div className="text-[9px] text-[#525252]">
                          {item.liveSpreadPoints} pts
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-2.5 py-1.5 bg-[#FAF9F5] border-t border-[#121212] text-[9px] font-mono text-[#525252] shrink-0">
              Klik pair mana pun untuk otomatis aktif di MT5 &amp; stream live tanpa attach EA ulang.
            </div>
          </div>
        </>
      )}
    </div>
  );
};
