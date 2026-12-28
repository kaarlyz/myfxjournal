import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';

export interface EconomicNewsItem {
  id: string;
  title: string;
  country: string;
  date: string;
  timeMs: number;
  timeSec: number;
  impact: 'High' | 'Medium' | 'Low' | 'Holiday';
  forecast: string;
  previous: string;
  actual: string;
}

interface CachePayload {
  fetchedAt: number;
  items: EconomicNewsItem[];
}

const router = Router();

const UPSTREAM_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MANUAL_REFRESH_COOLDOWN_MS = 60 * 1000; // 60 seconds
const RETENTION_MS = 60 * 24 * 60 * 60 * 1000; // Keep ~60 days of past events for replay pins
const CACHE_FILE = path.resolve(process.cwd(), 'data', 'economic-news-cache.json');

let memoryCache: CachePayload | null = null;
let lastManualRefreshAt = 0;
let inflightFetch: Promise<CachePayload> | null = null;

function loadDiskCache(): CachePayload | null {
  try {
    if (!fs.existsSync(CACHE_FILE)) return null;
    const raw = fs.readFileSync(CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.fetchedAt === 'number' && Array.isArray(parsed.items)) {
      return parsed as CachePayload;
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function saveDiskCache(payload: CachePayload): void {
  try {
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(payload), 'utf8');
  } catch {
    // ignore disk write errors
  }
}

function normalizeImpact(raw: unknown): EconomicNewsItem['impact'] {
  const s = String(raw || '').toLowerCase();
  if (s === 'high') return 'High';
  if (s === 'medium') return 'Medium';
  if (s === 'holiday') return 'Holiday';
  return 'Low';
}

function normalizeItems(rawList: unknown[]): EconomicNewsItem[] {
  const out: EconomicNewsItem[] = [];
  for (const row of rawList) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const title = String(r.title || '').trim();
    const country = String(r.country || '').trim().toUpperCase();
    const date = String(r.date || '').trim();
    if (!title || !country || !date) continue;
    const timeMs = Date.parse(date);
    if (!Number.isFinite(timeMs)) continue;
    const id = `${country}|${date}|${title}`.toLowerCase().replace(/\s+/g, '_').slice(0, 140);
    out.push({
      id,
      title,
      country,
      date,
      timeMs,
      timeSec: Math.floor(timeMs / 1000),
      impact: normalizeImpact(r.impact),
      forecast: String(r.forecast ?? '').trim(),
      previous: String(r.previous ?? '').trim(),
      actual: String(r.actual ?? '').trim(),
    });
  }
  return out;
}

function mergeItems(existing: EconomicNewsItem[], incoming: EconomicNewsItem[]): EconomicNewsItem[] {
  const cutoff = Date.now() - RETENTION_MS;
  const map = new Map<string, EconomicNewsItem>();
  for (const item of existing) {
    if (item.timeMs >= cutoff) map.set(item.id, item);
  }
  for (const item of incoming) {
    map.set(item.id, item);
  }
  return Array.from(map.values()).sort((a, b) => a.timeMs - b.timeMs);
}

async function fetchUpstreamCalendar(): Promise<CachePayload> {
  if (inflightFetch) return inflightFetch;
  inflightFetch = (async () => {
    const base = memoryCache || loadDiskCache() || { fetchedAt: 0, items: [] };
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(UPSTREAM_URL, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'ReplayFX-Journal/1.0 (+local-terminal)',
          Accept: 'application/json',
        },
      });
      clearTimeout(timeout);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (!Array.isArray(data)) {
        throw new Error('Unexpected calendar JSON format');
      }
      const incoming = normalizeItems(data);
      const merged = mergeItems(base.items, incoming);
      const next: CachePayload = { fetchedAt: Date.now(), items: merged };
      memoryCache = next;
      saveDiskCache(next);
      return next;
    } catch (err) {
      if (base.items.length > 0) {
        memoryCache = base;
        return base;
      }
      throw err;
    } finally {
      inflightFetch = null;
    }
  })();
  return inflightFetch;
}

const KNOWN_CURRENCIES = new Set(['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD', 'CNY']);

export function mapSymbolToCurrencies(rawSymbol: string): string[] {
  const s = rawSymbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!s) return [];

  // Indices & regional proxies
  if (s.includes('DAX') || s.includes('DE40') || s.includes('GER40') || s.includes('EUSTX')) return ['EUR'];
  if (s.includes('UK100') || s.includes('FTSE')) return ['GBP'];
  if (s.includes('JP225') || s.includes('NI225') || s.includes('NIKKEI')) return ['JPY'];
  if (s.includes('AU200') || s.includes('ASX')) return ['AUD'];
  if (s.includes('HK50') || s.includes('CHINA') || s.includes('CN50')) return ['CNY'];
  if (
    s.includes('USTEC') ||
    s.includes('US100') ||
    s.includes('NAS') ||
    s.includes('NDX') ||
    s.includes('NSX') ||
    s.includes('US30') ||
    s.includes('DJ30') ||
    s.includes('US500') ||
    s.includes('SPX') ||
    s.includes('DXY') ||
    s.includes('OIL') ||
    s.includes('WTI') ||
    s.includes('BRENT')
  ) {
    return ['USD'];
  }

  // Crypto quoted vs USD
  if (s.startsWith('BTC') || s.startsWith('ETH') || s.startsWith('SOL') || s.startsWith('XRP')) {
    return ['USD'];
  }

  // Metals (XAUUSDc, XAGUSD, XAUEUR...)
  if (s.startsWith('XAU') || s.startsWith('XAG')) {
    const quote = s.slice(3, 6);
    if (KNOWN_CURRENCIES.has(quote)) return [quote];
    return ['USD'];
  }

  // Standard FX pairs (EURUSDc, GBPJPYm, AUDNZD...)
  if (s.length >= 6) {
    const base = s.slice(0, 3);
    const quote = s.slice(3, 6);
    const set = new Set<string>();
    if (KNOWN_CURRENCIES.has(base)) set.add(base);
    if (KNOWN_CURRENCIES.has(quote)) set.add(quote);
    if (set.size > 0) return Array.from(set);
  }

  return ['USD'];
}

// GET /api/market-news?symbol=USTECc&impact=all&all=0&refresh=0
router.get('/', async (req: Request, res: Response) => {
  try {
    if (!memoryCache) {
      memoryCache = loadDiskCache();
    }
    const now = Date.now();
    const wantsRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const isStale = !memoryCache || now - memoryCache.fetchedAt > CACHE_TTL_MS;
    const canManualRefresh = wantsRefresh && now - lastManualRefreshAt > MANUAL_REFRESH_COOLDOWN_MS;

    let cache = memoryCache;
    let staleFallback = false;

    if (isStale || canManualRefresh) {
      if (canManualRefresh) lastManualRefreshAt = now;
      try {
        cache = await fetchUpstreamCalendar();
      } catch (err: any) {
        if (cache && cache.items.length > 0) {
          staleFallback = true;
        } else {
          return res.status(502).json({
            ok: false,
            error: err?.message || 'Gagal mengambil kalender ekonomi.',
            events: [],
          });
        }
      }
    }

    const symbol = String(req.query.symbol || '');
    const showAll = req.query.all === '1' || req.query.all === 'true' || !symbol;
    const impactFilter = String(req.query.impact || 'all').toLowerCase();
    const currencies = showAll ? [] : mapSymbolToCurrencies(symbol);

    let events = cache ? cache.items : [];
    if (!showAll && currencies.length > 0) {
      const cSet = new Set(currencies);
      events = events.filter((ev) => cSet.has(ev.country));
    }
    if (impactFilter === 'high') {
      events = events.filter((ev) => ev.impact === 'High');
    } else if (impactFilter === 'medium') {
      events = events.filter((ev) => ev.impact === 'High' || ev.impact === 'Medium');
    }

    res.setHeader('Cache-Control', 'private, max-age=120');
    return res.json({
      ok: true,
      source: 'Forex Factory (Faireconomy)',
      fetchedAt: cache?.fetchedAt ?? 0,
      stale: staleFallback || (cache ? now - cache.fetchedAt > CACHE_TTL_MS : true),
      currencies,
      totalCached: cache?.items.length ?? 0,
      events,
    });
  } catch (err: any) {
    return res.status(500).json({
      ok: false,
      error: err?.message || 'Internal news error',
      events: [],
    });
  }
});

export default router;
