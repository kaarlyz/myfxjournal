import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import * as parquetProvider from '../integrations/mt5-sync/parquetDataProvider';
import { invalidateSymbolsCache } from '../routes/backtest';

export interface ArchiveImportStatus {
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
  startedAt: string | null;
  updatedAt: string | null;
}

const SERVER_ROOT = path.resolve(__dirname, '../..');
const IMPORTER_SCRIPT = path.join(SERVER_ROOT, 'src', 'services', 'exness_archive_importer.py');
const MARKET_DATA_DIR = path.join(SERVER_ROOT, 'data', 'market-data');

function resolvePythonBin(): string {
  if (process.env.PYTHON_BIN && fs.existsSync(process.env.PYTHON_BIN)) return process.env.PYTHON_BIN;
  const candidates = [
    path.join(SERVER_ROOT, '..', '.venv', 'bin', 'python3'),
    path.join(SERVER_ROOT, '..', '.venv', 'bin', 'python'),
    path.join(SERVER_ROOT, '.venv', 'bin', 'python3'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

function isValidYm(s: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

function isValidSymbol(s: string): boolean {
  return /^[A-Za-z0-9._-]{2,24}$/.test(s);
}

class ExnessArchiveService {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private status: ArchiveImportStatus = {
    id: null,
    state: 'idle',
    symbol: '',
    outSymbol: '',
    dateFrom: '',
    dateTo: '',
    doneMonths: 0,
    totalMonths: 0,
    currentMonth: null,
    downloadedNew: 0,
    skippedCached: 0,
    notFound: 0,
    totalRows: 0,
    sizeMb: 0,
    actualDateFrom: null,
    actualDateTo: null,
    message: 'Siap import arsip publik Exness (2016–2026) ke Parquet.',
    errors: [],
    startedAt: null,
    updatedAt: null,
  };

  getStatus(): ArchiveImportStatus {
    return { ...this.status, errors: [...this.status.errors] };
  }

  startImport(opts: { symbol: string; dateFrom: string; dateTo: string; force?: boolean }): ArchiveImportStatus {
    if (this.proc && this.status.state === 'running') {
      throw Object.assign(new Error('Import arsip sedang berjalan. Batalkan dulu atau tunggu selesai.'), { statusCode: 409 });
    }
    const symbol = opts.symbol.trim();
    const dateFrom = opts.dateFrom.trim();
    const dateTo = opts.dateTo.trim();
    if (!isValidSymbol(symbol)) {
      throw Object.assign(new Error('Symbol tidak valid.'), { statusCode: 400 });
    }
    if (!isValidYm(dateFrom) || !isValidYm(dateTo) || dateFrom > dateTo) {
      throw Object.assign(new Error('Rentang bulan harus berformat YYYY-MM dan From <= To.'), { statusCode: 400 });
    }

    const now = new Date().toISOString();
    const jobId = `exn_${Date.now()}`;
    this.status = {
      id: jobId,
      state: 'running',
      symbol,
      outSymbol: symbol.toUpperCase(),
      dateFrom,
      dateTo,
      doneMonths: 0,
      totalMonths: 0,
      currentMonth: null,
      downloadedNew: 0,
      skippedCached: 0,
      notFound: 0,
      totalRows: 0,
      sizeMb: 0,
      actualDateFrom: null,
      actualDateTo: null,
      message: `Memulai import ${symbol} (${dateFrom} → ${dateTo})...`,
      errors: [],
      startedAt: now,
      updatedAt: now,
    };

    const args = [
      IMPORTER_SCRIPT,
      '--symbol', symbol,
      '--from', dateFrom,
      '--to', dateTo,
      '--data-dir', MARKET_DATA_DIR,
      '--json-progress',
      '--merge-every', '6',
    ];
    if (opts.force) args.push('--force');

    const child = spawn(resolvePythonBin(), args, {
      cwd: SERVER_ROOT,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc = child;

    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      if (!line.trim()) return;
      try {
        const ev = JSON.parse(line);
        this.status.updatedAt = new Date().toISOString();
        if (typeof ev.done === 'number') this.status.doneMonths = ev.done;
        if (typeof ev.total === 'number') this.status.totalMonths = ev.total;
        if (typeof ev.month === 'string') this.status.currentMonth = ev.month;
        if (typeof ev.message === 'string') this.status.message = ev.message;

        if (ev.event === 'month_done') {
          this.status.downloadedNew += 1;
        } else if (ev.event === 'month_cached') {
          this.status.skippedCached += 1;
        } else if (ev.event === 'month_missing') {
          this.status.notFound += 1;
        } else if (ev.event === 'month_error' && typeof ev.error === 'string') {
          this.status.errors = [...this.status.errors.slice(-19), `${ev.month || ''}: ${ev.error}`];
        } else if (ev.event === 'merged_partial') {
          if (typeof ev.totalRows === 'number') this.status.totalRows = ev.totalRows;
          if (typeof ev.dateFrom === 'string') this.status.actualDateFrom = ev.dateFrom;
          if (typeof ev.dateTo === 'string') this.status.actualDateTo = ev.dateTo;
          void parquetProvider.invalidateCache().catch(() => {});
          try { invalidateSymbolsCache(); } catch {}
        } else if (ev.event === 'complete') {
          if (typeof ev.totalRows === 'number') this.status.totalRows = ev.totalRows;
          if (typeof ev.sizeMb === 'number') this.status.sizeMb = ev.sizeMb;
          if (typeof ev.dateFrom === 'string' && ev.dateFrom) this.status.actualDateFrom = ev.dateFrom;
          if (typeof ev.dateTo === 'string' && ev.dateTo) this.status.actualDateTo = ev.dateTo;
          if (Array.isArray(ev.errors)) this.status.errors = ev.errors.slice(-20);
        }
      } catch {
        // ignore non-JSON line
      }
    });

    let stderrBuf = '';
    child.stderr.on('data', (chunk) => {
      stderrBuf += String(chunk);
      if (stderrBuf.length > 4000) stderrBuf = stderrBuf.slice(-4000);
    });

    child.on('close', (code) => {
      if (this.proc === child) this.proc = null;
      this.status.updatedAt = new Date().toISOString();
      if (this.status.state === 'cancelled') {
        void parquetProvider.invalidateCache().catch(() => {});
        try { invalidateSymbolsCache(); } catch {}
        return;
      }
      if (code === 0) {
        this.status.state = 'complete';
      } else {
        this.status.state = 'error';
        if (stderrBuf.trim()) {
          this.status.message = `Import gagal (exit ${code}): ${stderrBuf.trim().slice(0, 200)}`;
        }
      }
      void parquetProvider.invalidateCache().catch(() => {});
      try { invalidateSymbolsCache(); } catch {}
    });

    child.on('error', (err) => {
      if (this.proc === child) this.proc = null;
      this.status.state = 'error';
      this.status.message = err.message || 'Gagal menjalankan python importer.';
      this.status.updatedAt = new Date().toISOString();
    });

    return this.getStatus();
  }

  cancelImport(): ArchiveImportStatus {
    if (this.proc && this.status.state === 'running') {
      this.status.state = 'cancelled';
      this.status.message = 'Import dibatalkan — bulan yang sudah selesai tetap tersimpan & bisa dilanjutkan.';
      this.status.updatedAt = new Date().toISOString();
      try {
        this.proc.kill('SIGTERM');
      } catch {}
    }
    return this.getStatus();
  }
}

export const exnessArchiveService = new ExnessArchiveService();
