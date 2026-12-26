import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { 
  Database, 
  Download, 
  RefreshCw, 
  Layers, 
  Clock, 
  CheckCircle2, 
  Play, 
  Pause, 
  XCircle, 
  Search, 
  BarChart2, 
  FileText 
} from 'lucide-react';
import { PageHeader, SectionLabel } from '../components/ui/SectionLabel';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Card, CardBody } from '../components/ui/Card';
import { Input, Select } from '../components/ui/Input';
import { apiUrl, apiFetch, defaultHeaders } from '../utils/api';

interface CatalogItem {
  id: string;
  provider: string;
  symbol: string;
  dataType: string;
  timeframe?: string;
  dateFrom: string;
  dateTo: string;
  tickCount: number;
  candleCount: number;
  lastSyncedAt: string;
  downloadStatus: string;
}

interface SyncJob {
  id: string;
  symbol: string;
  dataType: string;
  timeframe?: string;
  dateFrom: string;
  dateTo: string;
  status: string;
  progressPct: number;
  downloadedItems: number;
  errorMessage?: string;
  createdAt: string;
}

interface ArchiveImportStatus {
  id: string | null;
  state: 'idle' | 'running' | 'complete' | 'cancelled' | 'error';
  symbol: string;
  outSymbol: string;
  dateFrom: string;
  dateTo: string;
  doneMonths: number;
  totalMonths: number;
  currentMonth: string | null;
  downloadedNew: number;
  skippedCached: number;
  notFound: number;
  totalRows: number;
  sizeMb: number;
  actualDateFrom: string | null;
  actualDateTo: string | null;
  message: string;
  errors: string[];
}

export default function MarketData() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [jobs, setJobs] = useState<SyncJob[]>([]);
  const [loading, setLoading] = useState(false);

  // Exness Public Archive -> M1 Parquet Importer State
  const [archSymbol, setArchSymbol] = useState(() => searchParams.get('symbol') || 'XAUUSDc');
  const [archFrom, setArchFrom] = useState('2016-01');
  const [archTo, setArchTo] = useState(() => new Date().toISOString().slice(0, 7));
  const [archStatus, setArchStatus] = useState<ArchiveImportStatus | null>(null);
  const [archBusy, setArchBusy] = useState(false);
  
  // Download Form State — pre-filled from URL params if coming from RR Lab
  const [symbol, setSymbol] = useState(() => searchParams.get('symbol') || 'XAUUSD');
  const [dataType, setDataType] = useState<'TICK' | 'CANDLE'>('CANDLE');
  const [timeframe, setTimeframe] = useState('H1');
  const [dateFrom, setDateFrom] = useState(() => {
    const fromParam = searchParams.get('from');
    if (fromParam) return fromParam;
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState(() => {
    const toParam = searchParams.get('to');
    if (toParam) return toParam;
    return new Date().toISOString().slice(0, 10);
  });
  const [submitting, setSubmitting] = useState(false);

  // Show a highlight banner if we were redirected from RR Lab
  const fromRRLab = searchParams.get('symbol') !== null;

  const fetchData = async () => {
    setLoading(true);
    try {
      const [catRes, jobsRes, pqRes, archRes] = await Promise.all([
        apiFetch(apiUrl('/mt5/catalog'), { headers: defaultHeaders() }),
        apiFetch(apiUrl('/mt5/jobs'), { headers: defaultHeaders() }),
        apiFetch(apiUrl('/backtest/symbols?refresh=true'), { headers: defaultHeaders() }),
        apiFetch(apiUrl('/mt5/archive/status'), { headers: defaultHeaders() }),
      ]);

      const mergedCatalog: CatalogItem[] = [];
      if (catRes.ok) {
        const data = await catRes.json();
        if (Array.isArray(data.catalog)) mergedCatalog.push(...data.catalog);
      }
      if (pqRes.ok) {
        const pqData = await pqRes.json();
        const pqSymbols: any[] = Array.isArray(pqData?.data) ? pqData.data : [];
        for (const s of pqSymbols) {
          const sym = String(s.symbol || '').toUpperCase();
          const alreadyListed = mergedCatalog.some(
            (c) => c.symbol.toUpperCase() === sym && String(c.provider).toUpperCase() === String(s.provider || 'PARQUET').toUpperCase(),
          );
          if (!alreadyListed && sym) {
            mergedCatalog.push({
              id: `parquet_${sym}`,
              provider: String(s.provider || 'PARQUET'),
              symbol: sym,
              dataType: 'CANDLE',
              timeframe: 'M1',
              dateFrom: String(s.dateFrom || new Date().toISOString()),
              dateTo: String(s.dateTo || new Date().toISOString()),
              tickCount: 0,
              candleCount: Number(s.candleCount || 0),
              lastSyncedAt: String(s.dateTo || new Date().toISOString()),
              downloadStatus: 'COMPLETE',
            });
          }
        }
      }
      setCatalog(mergedCatalog);
      if (jobsRes.ok) {
        const data = await jobsRes.json();
        setJobs(data.jobs || []);
      }
      if (archRes.ok) {
        const archData = await archRes.json();
        if (archData?.status) setArchStatus(archData.status);
      }
    } catch (err) {
      console.error('Failed to fetch market data catalog:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 4000);
    return () => clearInterval(interval);
  }, []);

  const handleStartArchiveImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setArchBusy(true);
    try {
      const res = await apiFetch(apiUrl('/mt5/archive/import'), {
        method: 'POST',
        headers: defaultHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          symbol: archSymbol.trim(),
          from: archFrom,
          to: archTo,
        }),
      });
      const json = await res.json();
      if (json?.status) setArchStatus(json.status);
      if (!res.ok) alert(`Gagal mulai import arsip: ${json?.error || res.status}`);
    } catch (err) {
      console.error(err);
    } finally {
      setArchBusy(false);
    }
  };

  const handleCancelArchiveImport = async () => {
    try {
      const res = await apiFetch(apiUrl('/mt5/archive/cancel'), {
        method: 'POST',
        headers: defaultHeaders(),
      });
      const json = await res.json();
      if (json?.status) setArchStatus(json.status);
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch(apiUrl('/mt5/jobs/create'), {
        method: 'POST',
        headers: defaultHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          symbol: symbol.toUpperCase(),
          dataType,
          timeframe: dataType === 'CANDLE' ? timeframe : undefined,
          dateFrom: new Date(dateFrom).toISOString(),
          dateTo: new Date(dateTo).toISOString(),
        }),
      });

      if (res.ok) {
        fetchData();
      } else {
        const data = await res.json();
        alert(`Failed to create job: ${data.error}`);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleJobAction = async (id: string, action: 'PAUSE' | 'RESUME' | 'CANCEL') => {
    try {
      await apiFetch(apiUrl(`/mt5/jobs/${id}/action`), {
        method: 'POST',
        headers: defaultHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action }),
      });
      fetchData();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        label="DATA ENGINE"
        labelColor="yellow"
        title="Market Data Platform"
        subtitle="Provider-abstracted tick & candle storage engine with gap detection and resume support."
        actions={
          <Button variant="secondary" onClick={fetchData} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh Catalog
          </Button>
        }
      />

      {/* Banner: redirected from RR Lab */}
      {fromRRLab && (
        <div className="flex items-center gap-3 p-3 bg-amber-50 border-2 border-amber-400 text-amber-800 text-[12px] font-bold">
          <Download className="w-4 h-4 shrink-0" />
          Form di bawah sudah diisi otomatis sesuai kebutuhan RR Lab kamu. Pilih timeframe lalu klik <strong>Start Download</strong>.
        </div>
      )}

      {/* Exness Public Archive -> M1 Parquet (Hybrid 2016–Live) */}
      <Card className="border-2 border-[#121212] bg-[#FAF9F5]">
        <CardBody className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-[#059669]" />
                <h3 className="font-extrabold text-lg text-[#121212]">Exness Public Archive → Parquet (2016–Live)</h3>
              </div>
              <p className="text-xs text-[#525252] mt-0.5">
                Tarik arsip resmi tick Exness (<code>ticks.ex2archive.com</code>) lalu rangkum otomatis ke M1 Parquet (DuckDB). <strong>Chart Replay</strong> otomatis menyambungkan Parquet ini dengan data terbaru dari <strong>EA MT5</strong> menjadi dataset <strong>HYBRID</strong>.
              </p>
            </div>
            {archStatus && archStatus.state !== 'idle' && (
              <Badge variant={archStatus.state === 'complete' ? 'profit' : archStatus.state === 'running' ? 'blue' : archStatus.state === 'error' ? 'loss' : 'warning'}>
                {archStatus.state.toUpperCase()}
              </Badge>
            )}
          </div>

          <form onSubmit={handleStartArchiveImport} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#717182] mb-1">
                Symbol Exness
              </label>
              <Input
                type="text"
                value={archSymbol}
                onChange={(e) => setArchSymbol(e.target.value)}
                placeholder="XAUUSDc"
                list="exness-symbol-presets"
                required
              />
              <datalist id="exness-symbol-presets">
                <option value="XAUUSDc" />
                <option value="XAUUSD" />
                <option value="BTCUSDc" />
                <option value="USTECc" />
                <option value="EURUSD" />
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#717182] mb-1">
                Dari Bulan (YYYY-MM)
              </label>
              <Input
                type="month"
                value={archFrom}
                onChange={(e) => setArchFrom(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#717182] mb-1">
                Sampai Bulan (YYYY-MM)
              </label>
              <Input
                type="month"
                value={archTo}
                onChange={(e) => setArchTo(e.target.value)}
                required
              />
            </div>
            <div className="flex items-center gap-2">
              {archStatus?.state === 'running' ? (
                <Button variant="secondary" type="button" onClick={handleCancelArchiveImport} className="w-full">
                  <XCircle className="w-4 h-4 mr-1.5 text-red-600" />
                  Batalkan
                </Button>
              ) : (
                <Button variant="primary" type="submit" disabled={archBusy} className="w-full">
                  <Download className="w-4 h-4 mr-1.5" />
                  {archBusy ? 'Memulai...' : 'Import → Parquet'}
                </Button>
              )}
            </div>
          </form>

          {archStatus && archStatus.state !== 'idle' && (
            <div className="p-3 bg-white border-2 border-[#121212] space-y-2 text-xs font-mono">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#121212]">
                  {archStatus.symbol} ({archStatus.dateFrom} → {archStatus.dateTo})
                </span>
                <span className="font-black tabular-nums">
                  {archStatus.doneMonths}/{archStatus.totalMonths || '?'} bulan
                  {archStatus.totalRows > 0 ? ` • ${archStatus.totalRows.toLocaleString()} M1 bar` : ''}
                  {archStatus.sizeMb > 0 ? ` (${archStatus.sizeMb} MB)` : ''}
                </span>
              </div>
              <div className="w-full h-2 bg-[#E5E5E5] border border-[#121212] overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${archStatus.state === 'complete' ? 'bg-[#059669]' : archStatus.state === 'error' ? 'bg-[#DC2626]' : 'bg-[#1040C0]'}`}
                  style={{
                    width: `${archStatus.totalMonths > 0 ? Math.min(100, Math.round((archStatus.doneMonths / archStatus.totalMonths) * 100)) : 5}%`,
                  }}
                />
              </div>
              <div className="text-[11px] text-[#525252] flex flex-wrap items-center justify-between gap-2">
                <span>{archStatus.message}</span>
                {archStatus.state === 'complete' && archStatus.outSymbol && (
                  <button
                    type="button"
                    onClick={() => navigate(`/backtest?symbol=${encodeURIComponent(archStatus.outSymbol)}&timeframe=M5`)}
                    className="px-2 py-0.5 bg-[#1040C0] text-white border border-[#121212] font-black uppercase text-[10px] cursor-pointer"
                  >
                    Buka di Chart Replay →
                  </button>
                )}
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Create Download Job Card */}
        <Card className="lg:col-span-1 border-2 border-[#121212] bg-white">
          <CardBody className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Download className="w-5 h-5 text-indigo-600" />
              <h3 className="font-extrabold text-lg text-[#121212]">Download Market Data</h3>
            </div>

            <form onSubmit={handleCreateJob} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#717182] mb-1">
                  Symbol
                </label>
                <Input
                  type="text"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  placeholder="e.g. XAUUSD, EURUSD"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#717182] mb-1">
                  Data Type
                </label>
                <Select
                  value={dataType}
                  onChange={(e) => setDataType(e.target.value as any)}
                >
                  <option value="CANDLE">Candles (OHLCV)</option>
                  <option value="TICK">High-Density Ticks</option>
                </Select>
              </div>

              {dataType === 'CANDLE' && (
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#717182] mb-1">
                    Timeframe
                  </label>
                  <Select
                    value={timeframe}
                    onChange={(e) => setTimeframe(e.target.value)}
                  >
                    <option value="M1">M1 (1 Minute)</option>
                    <option value="M5">M5 (5 Minutes)</option>
                    <option value="M15">M15 (15 Minutes)</option>
                    <option value="M30">M30 (30 Minutes)</option>
                    <option value="H1">H1 (1 Hour)</option>
                    <option value="H4">H4 (4 Hours)</option>
                    <option value="D1">D1 (Daily)</option>
                  </Select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#717182] mb-1">
                    Date From
                  </label>
                  <Input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#717182] mb-1">
                    Date To
                  </label>
                  <Input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="pt-2">
                <Button variant="primary" className="w-full" type="submit" disabled={submitting}>
                  <Download className="w-4 h-4 mr-2" />
                  {submitting ? 'Creating Job...' : 'Start Download Job'}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        {/* Active Sync Jobs & Progress */}
        <Card className="lg:col-span-2 border-2 border-[#121212] bg-white">
          <CardBody className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-indigo-600" />
                <h3 className="font-extrabold text-lg text-[#121212]">Sync Jobs</h3>
              </div>
              <Badge variant="neutral">{jobs.length} Total Jobs</Badge>
            </div>

            {jobs.length === 0 ? (
              <div className="p-8 text-center border-2 border-dashed border-[#121212]/20 rounded space-y-2">
                <Clock className="w-8 h-8 text-[#717182] mx-auto opacity-50" />
                <p className="text-xs text-[#717182]">No active background download jobs.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {jobs.slice(0, 5).map((job) => (
                  <div key={job.id} className="p-4 border-2 border-[#121212] bg-[#FCFCFC] space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-[#121212]">{job.symbol}</span>
                        <Badge variant={job.dataType === 'TICK' ? 'warning' : 'blue'}>
                          {job.dataType} {job.timeframe ? `(${job.timeframe})` : ''}
                        </Badge>
                        <Badge
                          variant={
                            job.status === 'FINISHED' ? 'profit' :
                            job.status === 'RUNNING' ? 'blue' :
                            job.status === 'QUEUED' || job.status === 'PENDING' ? 'yellow' :
                            'loss'
                          }
                        >
                          {job.status === 'PENDING' || job.status === 'QUEUED' ? 'QUEUED (MT5 Sync)' : job.status}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2">
                        {job.status === 'RUNNING' && (
                          <button
                            onClick={() => handleJobAction(job.id, 'PAUSE')}
                            className="p-1 hover:bg-[#E5E5E5] text-[#121212]"
                            title="Pause"
                          >
                            <Pause className="w-4 h-4" />
                          </button>
                        )}
                        {job.status === 'PAUSED' && (
                          <button
                            onClick={() => handleJobAction(job.id, 'RESUME')}
                            className="p-1 hover:bg-[#E5E5E5] text-[#121212]"
                            title="Resume"
                          >
                            <Play className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => handleJobAction(job.id, 'CANCEL')}
                          className="p-1 hover:bg-[#E5E5E5] text-red-600"
                          title="Cancel / Clear Job"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1">
                      <div className="w-full bg-[#E5E5E5] h-2 rounded overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${job.status === 'FINISHED' ? 'bg-emerald-600' : job.status === 'RUNNING' ? 'bg-indigo-600' : 'bg-amber-500'}`}
                          style={{ width: `${Math.max(job.progressPct, job.status === 'FINISHED' ? 100 : 5)}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] font-bold text-[#717182]">
                        <span>{job.downloadedItems.toLocaleString()} items downloaded</span>
                        <span>{job.status === 'FINISHED' ? 100 : job.progressPct}%</span>
                      </div>
                      {job.status === 'FINISHED' && (
                        <div className="mt-2 text-[10px] text-emerald-700 bg-emerald-50 p-1.5 rounded border border-emerald-100">
                          <span className="font-bold">✓ Successfully cached to SQLite database (dev.db)</span>
                          <p className="mt-0.5 opacity-80">Data is instantly available for Replay & Backtesting. No external files needed.</p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Catalog Inventory Table */}
      <Card className="border-2 border-[#121212] bg-white">
        <CardBody className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-indigo-600" />
              <h3 className="font-extrabold text-lg text-[#121212]">Market Data Inventory Catalog</h3>
            </div>
            <Badge variant="profit">{catalog.length} Datasets Cached</Badge>
          </div>

          <div className="overflow-x-auto border-2 border-[#121212]">
            <table className="w-full text-left text-xs font-semibold text-[#121212]">
              <thead className="bg-[#121212] text-white font-extrabold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Symbol</th>
                  <th className="px-4 py-3">Data Type</th>
                  <th className="px-4 py-3">Timeframe</th>
                  <th className="px-4 py-3">Coverage Range</th>
                  <th className="px-4 py-3">Record Count</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#121212]/10 bg-white">
                {catalog.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[#717182] italic">
                      No market data cached in catalog yet. Start a download job above.
                    </td>
                  </tr>
                ) : (
                  catalog.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8F9FA]">
                      <td className="px-4 py-3 font-mono font-bold">
                        <Badge
                          variant={
                            c.provider === 'HYBRID'
                              ? 'profit'
                              : c.provider === 'MT5_LIVE'
                                ? 'yellow'
                                : 'blue'
                          }
                        >
                          {c.provider}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-black text-[#121212]">{c.symbol}</td>
                      <td className="px-4 py-3">
                        <Badge variant={c.dataType === 'TICK' ? 'warning' : 'blue'}>{c.dataType}</Badge>
                      </td>
                      <td className="px-4 py-3 text-[#121212] whitespace-nowrap">{c.timeframe || '—'}</td>
                      <td className="px-4 py-3 text-[11px] font-mono text-[#525252] whitespace-nowrap">
                        {new Date(c.dateFrom).toISOString().slice(0, 10)} &rarr; {new Date(c.dateTo).toISOString().slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 font-bold font-mono text-[#121212] tabular-nums whitespace-nowrap">
                        {(c.dataType === 'TICK' ? c.tickCount : c.candleCount).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={c.downloadStatus === 'COMPLETE' ? 'profit' : 'warning'}>
                          {c.downloadStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => navigate(`/backtest?symbol=${encodeURIComponent(c.symbol)}&timeframe=M5`)}
                          className="px-2.5 py-1 bg-[#1040C0] hover:bg-[#0D3399] text-white border border-[#121212] text-[10px] font-mono font-black uppercase cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                        >
                          Replay →
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
