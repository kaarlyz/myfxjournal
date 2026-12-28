import { apiFetch, apiUrl } from './api';
import { ChartTimeframe } from '../shared/backtestEngine';

export interface EconomicNewsEvent {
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

export interface EconomicNewsResponse {
  ok: boolean;
  source?: string;
  fetchedAt?: number;
  stale?: boolean;
  currencies?: string[];
  totalCached?: number;
  events: EconomicNewsEvent[];
}

export interface EconomicNewsCluster {
  key: string;
  bucketSec: number;
  x: number;
  highestImpact: EconomicNewsEvent['impact'];
  events: EconomicNewsEvent[];
}

const FLAG_MAP: Record<string, string> = {
  USD: '🇺🇸',
  EUR: '🇪🇺',
  GBP: '🇬🇧',
  JPY: '🇯🇵',
  AUD: '🇦🇺',
  CAD: '🇨🇦',
  CHF: '🇨🇭',
  NZD: '🇳🇿',
  CNY: '🇨🇳',
};

export function countryToFlag(country: string): string {
  return FLAG_MAP[(country || '').toUpperCase()] || '🌐';
}

export function impactRank(impact: EconomicNewsEvent['impact']): number {
  if (impact === 'High') return 3;
  if (impact === 'Medium') return 2;
  if (impact === 'Low') return 1;
  return 0;
}

export function impactColor(impact: EconomicNewsEvent['impact']): {
  border: string;
  bg: string;
  text: string;
  badge: string;
} {
  if (impact === 'High') {
    return {
      border: '#DC2626',
      bg: '#FEF2F2',
      text: '#991B1B',
      badge: 'bg-[#DC2626] text-white',
    };
  }
  if (impact === 'Medium') {
    return {
      border: '#D97706',
      bg: '#FFFBEB',
      text: '#92400E',
      badge: 'bg-[#D97706] text-white',
    };
  }
  if (impact === 'Holiday') {
    return {
      border: '#7C3AED',
      bg: '#F5F3FF',
      text: '#5B21B6',
      badge: 'bg-[#7C3AED] text-white',
    };
  }
  return {
    border: '#64748B',
    bg: '#F8FAFC',
    text: '#334155',
    badge: 'bg-[#64748B] text-white',
  };
}

export function getTimeframeSecondsSafe(tf: ChartTimeframe | string): number {
  switch (tf) {
    case 'M1':
      return 60;
    case 'M5':
      return 300;
    case 'M15':
      return 900;
    case 'M30':
      return 1800;
    case 'H1':
      return 3600;
    case 'H4':
      return 14400;
    case 'D1':
      return 86400;
    default:
      return 60;
  }
}

export function formatCandleCountdown(remainingSec: number, tfSec: number): string {
  const safe = Math.max(0, Math.floor(remainingSec));
  const pad = (n: number) => String(n).padStart(2, '0');
  if (tfSec >= 3600) {
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${pad(m)}:${pad(s)}`;
}

export function formatNewsWib(timeMs: number): string {
  try {
    const d = new Date(timeMs);
    return `${d.toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })} WIB`;
  } catch {
    return new Date(timeMs).toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function formatNewsRelative(eventTimeMs: number, refNowMs: number): string {
  const diffSec = Math.round((eventTimeMs - refNowMs) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 60) return diffSec >= 0 ? 'sebentar lagi' : 'baru saja';
  const mins = Math.floor(abs / 60);
  if (mins < 60) return diffSec >= 0 ? `dalam ${mins}m` : `${mins}m lalu`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  if (hrs < 48) {
    const txt = remM > 0 ? `${hrs}j ${remM}m` : `${hrs}j`;
    return diffSec >= 0 ? `dalam ${txt}` : `${txt} lalu`;
  }
  const days = Math.floor(hrs / 24);
  return diffSec >= 0 ? `dalam ${days}h` : `${days}h lalu`;
}

export async function fetchEconomicNews(
  symbol: string,
  options?: { all?: boolean; impact?: 'all' | 'medium' | 'high'; refresh?: boolean },
): Promise<EconomicNewsResponse> {
  const params = new URLSearchParams();
  if (symbol) params.set('symbol', symbol);
  if (options?.all) params.set('all', '1');
  if (options?.impact && options.impact !== 'all') params.set('impact', options.impact);
  if (options?.refresh) params.set('refresh', '1');
  const res = await apiFetch(apiUrl(`/market-news?${params.toString()}`));
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as EconomicNewsResponse;
}
