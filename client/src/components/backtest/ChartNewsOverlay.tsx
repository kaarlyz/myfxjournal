import React, { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, Newspaper, RefreshCw, X, Eye, EyeOff } from 'lucide-react';
import {
  countryToFlag,
  EconomicNewsCluster,
  EconomicNewsEvent,
  formatNewsRelative,
  formatNewsWib,
  impactColor,
  impactRank,
} from '../../utils/economicNews';
import { SNAP_SPRING } from '../../utils/motionPresets';

interface ChartNewsOverlayProps {
  symbol: string;
  events: EconomicNewsEvent[];
  currencies: string[];
  loading: boolean;
  stale: boolean;
  fetchedAt: number;
  visibleClusters: EconomicNewsCluster[];
  selectedCluster: EconomicNewsCluster | null;
  onSelectCluster: (cluster: EconomicNewsCluster | null) => void;
  onHoverNewsX: (x: number | null) => void;
  newsEnabled: boolean;
  onToggleNewsEnabled: () => void;
  timerEnabled: boolean;
  onToggleTimerEnabled: () => void;
  impactFilter: 'all' | 'medium' | 'high';
  onChangeImpactFilter: (f: 'all' | 'medium' | 'high') => void;
  showAllCurrencies: boolean;
  onToggleShowAllCurrencies: () => void;
  isDrawerOpen: boolean;
  onToggleDrawer: (open: boolean) => void;
  onRefresh: () => void;
  refNowMs: number;
  plotWidth: number;
  activeTool: string;
  bottomOffsetPx?: number;
}

export const ChartNewsOverlay: React.FC<ChartNewsOverlayProps> = ({
  symbol,
  events,
  currencies,
  loading,
  stale,
  fetchedAt,
  visibleClusters,
  selectedCluster,
  onSelectCluster,
  onHoverNewsX,
  newsEnabled,
  onToggleNewsEnabled,
  timerEnabled,
  onToggleTimerEnabled,
  impactFilter,
  onChangeImpactFilter,
  showAllCurrencies,
  onToggleShowAllCurrencies,
  isDrawerOpen,
  onToggleDrawer,
  onRefresh,
  refNowMs,
  plotWidth,
  activeTool,
  bottomOffsetPx = 28,
}) => {
  const highUpcomingCount = useMemo(() => {
    const windowEnd = refNowMs + 24 * 60 * 60 * 1000;
    const windowStart = refNowMs - 15 * 60 * 1000;
    return events.filter(
      (ev) => ev.impact === 'High' && ev.timeMs >= windowStart && ev.timeMs <= windowEnd,
    ).length;
  }, [events, refNowMs]);

  // Sort upcoming first, then most recent past events for quick trader scanning
  const drawerEvents = useMemo(() => {
    const upcoming = events
      .filter((e) => e.timeMs >= refNowMs - 30 * 60 * 1000)
      .sort((a, b) => a.timeMs - b.timeMs)
      .slice(0, 12);
    if (upcoming.length >= 6) return upcoming;
    const recent = events
      .filter((e) => e.timeMs < refNowMs - 30 * 60 * 1000)
      .sort((a, b) => b.timeMs - a.timeMs)
      .slice(0, 8);
    return [...upcoming, ...recent];
  }, [events, refNowMs]);

  const stop = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <>
      {/* Top-Left Compact HUD: News Calendar + Candle Timer toggles */}
      <div
        className={`absolute top-2 left-2 z-30 items-center gap-1 pointer-events-auto ${
          activeTool !== 'cursor' && activeTool !== 'crosshair' ? 'hidden md:flex' : 'flex'
        }`}
        onPointerDown={stop}
        onMouseDown={stop}
        onTouchStart={stop}
      >
        <button
          type="button"
          onClick={() => onToggleDrawer(!isDrawerOpen)}
          title="Kalender Berita Ekonomi (TradingView-style)"
          aria-label="Kalender berita ekonomi"
          className={`h-6 px-1.5 inline-flex items-center gap-1 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] font-mono text-[9.5px] font-black uppercase cursor-pointer transition-colors ${
            isDrawerOpen
              ? 'bg-[#121212] text-[#FFD000]'
              : newsEnabled
                ? 'bg-white/95 hover:bg-[#FFFDEB] text-[#121212]'
                : 'bg-[#F1F5F9]/90 text-[#64748B]'
          }`}
        >
          <Newspaper className="w-3 h-3 shrink-0" />
          <span>News</span>
          {highUpcomingCount > 0 && (
            <span className="px-1 min-w-[14px] h-[14px] rounded-full bg-[#DC2626] text-white text-[8px] font-black inline-flex items-center justify-center leading-none">
              {highUpcomingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTimerEnabled}
          title={timerEnabled ? 'Sembunyikan timer tutup candle' : 'Tampilkan timer tutup candle'}
          aria-label={timerEnabled ? 'Sembunyikan timer candle' : 'Tampilkan timer candle'}
          aria-pressed={timerEnabled}
          className={`h-6 w-6 inline-flex items-center justify-center border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] cursor-pointer transition-colors ${
            timerEnabled
              ? 'bg-[#E7F9F0]/95 text-[#059669] hover:bg-[#D1FAE5]'
              : 'bg-white/90 text-[#64748B] hover:bg-[#FFFDEB]'
          }`}
        >
          <Clock className="w-3 h-3 stroke-[2.5]" />
        </button>
      </div>

      {/* Economic News Drawer Dropdown */}
      <AnimatePresence>
        {isDrawerOpen && (
          <motion.div
            key="chart-news-drawer"
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={SNAP_SPRING}
            onPointerDown={stop}
            onMouseDown={stop}
            onTouchStart={stop}
            className="absolute top-9 left-2 z-40 w-[min(320px,calc(100%-16px))] max-h-[min(380px,68%)] flex flex-col bg-white border-2 border-[#121212] shadow-[4px_4px_0px_0px_#121212] font-mono text-[10px] overflow-hidden pointer-events-auto"
          >
            {/* Header */}
            <div className="px-2.5 py-1.5 bg-[#121212] text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <Newspaper className="w-3.5 h-3.5 text-[#FFD000] shrink-0" />
                <span className="font-black uppercase truncate">
                  News • {showAllCurrencies ? 'ALL' : currencies.join('/') || symbol}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={loading}
                  title="Refresh kalender ekonomi"
                  className="p-0.5 hover:bg-white/20 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onToggleNewsEnabled}
                  title={newsEnabled ? 'Sembunyikan pin di chart' : 'Tampilkan pin di chart'}
                  className="p-0.5 hover:bg-white/20 cursor-pointer"
                >
                  {newsEnabled ? <Eye className="w-3 h-3 text-[#34D399]" /> : <EyeOff className="w-3 h-3 text-white/60" />}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleDrawer(false)}
                  aria-label="Tutup panel news"
                  className="p-0.5 hover:bg-white/20 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Filter strip */}
            <div className="px-2 py-1.5 bg-[#FAF9F5] border-b border-[#121212]/20 flex flex-wrap items-center justify-between gap-1 shrink-0">
              <div className="inline-flex border border-[#121212] bg-white">
                {([
                  { id: 'all', label: 'All' },
                  { id: 'medium', label: 'Med+' },
                  { id: 'high', label: 'High' },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onChangeImpactFilter(f.id)}
                    className={`px-1.5 py-0.5 text-[9px] font-black uppercase cursor-pointer ${
                      impactFilter === f.id
                        ? f.id === 'high'
                          ? 'bg-[#DC2626] text-white'
                          : 'bg-[#121212] text-white'
                        : 'text-[#121212] hover:bg-[#FFFDEB]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onToggleShowAllCurrencies}
                className={`px-1.5 py-0.5 text-[9px] font-black uppercase border border-[#121212] cursor-pointer ${
                  showAllCurrencies ? 'bg-[#1040C0] text-white' : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
                }`}
              >
                {showAllCurrencies ? 'Semua Mata Uang' : `Filter ${symbol.slice(0, 6)}`}
              </button>
            </div>

            {/* Event List */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#121212]/10">
              {loading && events.length === 0 ? (
                <div className="p-4 text-center text-[#525252]">Memuat kalender Forex Factory...</div>
              ) : drawerEvents.length === 0 ? (
                <div className="p-4 text-center text-[#525252]">
                  Tidak ada jadwal news {impactFilter !== 'all' ? `(${impactFilter})` : ''} minggu ini.
                </div>
              ) : (
                drawerEvents.map((ev) => {
                  const col = impactColor(ev.impact);
                  const isPast = ev.timeMs < refNowMs;
                  return (
                    <div
                      key={ev.id}
                      className={`p-2 space-y-0.5 ${isPast ? 'opacity-70 bg-[#FAF9F5]' : 'bg-white'}`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className={`px-1 py-0.2 text-[8px] font-black uppercase rounded-sm shrink-0 ${col.badge}`}>
                            {ev.impact === 'Medium' ? 'MED' : ev.impact}
                          </span>
                          <span className="font-black text-[#121212] shrink-0">
                            {countryToFlag(ev.country)} {ev.country}
                          </span>
                        </div>
                        <span className={`text-[9px] font-bold shrink-0 ${isPast ? 'text-[#64748B]' : 'text-[#059669]'}`}>
                          {formatNewsRelative(ev.timeMs, refNowMs)}
                        </span>
                      </div>
                      <div className="font-bold text-[#121212] leading-snug text-[10.5px]">{ev.title}</div>
                      <div className="flex flex-wrap items-center justify-between gap-x-2 text-[9px] text-[#525252]">
                        <span>{formatNewsWib(ev.timeMs)}</span>
                        {(ev.forecast || ev.previous || ev.actual) && (
                          <span className="tabular-nums">
                            {ev.actual ? <strong className="text-[#121212]">Act:{ev.actual} </strong> : null}
                            {ev.forecast ? `F:${ev.forecast} ` : ''}
                            {ev.previous ? `P:${ev.previous}` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-2 py-1 bg-[#FAF9F5] border-t border-[#121212]/15 flex items-center justify-between text-[8.5px] text-[#64748B] shrink-0">
              <span>Sumber: Forex Factory</span>
              <span>
                {stale ? 'Cache offline' : fetchedAt ? `Update ${new Date(fetchedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : '—'}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Time-Axis Circular News Pins (TradingView-style) */}
      {newsEnabled && visibleClusters.length > 0 && (
        <div
          className="absolute left-0 right-0 pointer-events-none z-[28] overflow-hidden"
          style={{
            zIndex: 28,
            bottom: `${bottomOffsetPx}px`,
            height: '28px',
            width: `${Math.max(40, plotWidth)}px`,
          }}
        >
          {visibleClusters.map((cluster) => {
            const col = impactColor(cluster.highestImpact);
            const isSelected = selectedCluster?.key === cluster.key;
            const lead = [...cluster.events].sort((a, b) => impactRank(b.impact) - impactRank(a.impact))[0];
            return (
              <button
                key={cluster.key}
                type="button"
                onPointerDown={stop}
                onMouseDown={stop}
                onTouchStart={stop}
                onMouseEnter={() => onHoverNewsX(cluster.x)}
                onMouseLeave={() => onHoverNewsX(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleDrawer(false);
                  onSelectCluster(isSelected ? null : cluster);
                }}
                title={`${lead.country} • ${lead.title} (${formatNewsWib(lead.timeMs)})`}
                aria-label={`Berita ${lead.country}: ${lead.title}`}
                style={{
                  left: `${cluster.x}px`,
                  borderColor: col.border,
                  backgroundColor: isSelected ? col.border : col.bg,
                  color: isSelected ? '#FFFFFF' : col.text,
                }}
                className={`pointer-events-auto absolute bottom-0.5 -translate-x-1/2 w-[22px] h-[22px] rounded-full border-2 shadow-[1px_1px_0px_0px_#121212] flex items-center justify-center text-[10px] leading-none cursor-pointer transition-transform hover:scale-110 active:scale-95 ${
                  cluster.highestImpact === 'High' ? 'ring-1 ring-[#DC2626]/30' : ''
                }`}
              >
                <span className="select-none">{countryToFlag(lead.country)}</span>
                {cluster.events.length > 1 && (
                  <span className="absolute -top-1 -right-1 min-w-[12px] h-[12px] px-0.5 rounded-full bg-[#121212] text-white text-[7.5px] font-mono font-black flex items-center justify-center">
                    {cluster.events.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Selected News Pin Popover Card */}
      <AnimatePresence>
        {selectedCluster && (
          <motion.div
            key={selectedCluster.key}
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={SNAP_SPRING}
            onPointerDown={stop}
            onMouseDown={stop}
            onTouchStart={stop}
            style={{
              left: `${Math.max(8, Math.min(Math.max(8, plotWidth - 268), selectedCluster.x - 130))}px`,
              bottom: `${bottomOffsetPx + 30}px`,
            }}
            className="absolute z-40 w-[min(264px,calc(100%-16px))] max-h-[240px] flex flex-col bg-white border-2 border-[#121212] shadow-[4px_4px_0px_0px_#121212] font-mono text-[10px] overflow-hidden pointer-events-auto"
          >
            <div className="px-2 py-1 bg-[#121212] text-white flex items-center justify-between gap-2 shrink-0">
              <span className="text-[9.5px] font-black uppercase truncate">
                {formatNewsWib(selectedCluster.events[0].timeMs)}
              </span>
              <button
                type="button"
                onClick={() => onSelectCluster(null)}
                aria-label="Tutup detail berita"
                className="p-0.5 hover:bg-white/20 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#121212]/10">
              {selectedCluster.events.map((ev) => {
                const col = impactColor(ev.impact);
                return (
                  <div key={ev.id} className="p-2 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className={`px-1 py-0.2 text-[8px] font-black uppercase rounded-sm ${col.badge}`}>
                        {ev.impact}
                      </span>
                      <span className="text-[9px] font-bold text-[#525252]">
                        {countryToFlag(ev.country)} {ev.country} • {formatNewsRelative(ev.timeMs, refNowMs)}
                      </span>
                    </div>
                    <div className="font-bold text-[#121212] text-[10.5px] leading-snug">{ev.title}</div>
                    {(ev.forecast || ev.previous || ev.actual) && (
                      <div className="grid grid-cols-3 gap-1 pt-0.5 text-[8.5px] text-center">
                        <div className="bg-[#FAF9F5] border border-[#121212]/20 py-0.5">
                          <div className="text-[#64748B] uppercase">Act</div>
                          <div className="font-black text-[#121212]">{ev.actual || '—'}</div>
                        </div>
                        <div className="bg-[#FAF9F5] border border-[#121212]/20 py-0.5">
                          <div className="text-[#64748B] uppercase">Fcst</div>
                          <div className="font-black text-[#121212]">{ev.forecast || '—'}</div>
                        </div>
                        <div className="bg-[#FAF9F5] border border-[#121212]/20 py-0.5">
                          <div className="text-[#64748B] uppercase">Prev</div>
                          <div className="font-black text-[#121212]">{ev.previous || '—'}</div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
