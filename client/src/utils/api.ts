export const FALLBACK_NGROK_URL = 'https://college-actors-collectables-grants.trycloudflare.com/api';

export const getApiBaseUrl = () => {
  if (typeof window !== 'undefined') {
    const custom = window.localStorage.getItem('VITE_API_URL');
    if (custom && custom.trim() !== '') {
      const clean = custom.trim().replace(/\/$/, '');
      return clean.endsWith('/api') ? clean : `${clean}/api`;
    }
  }
  const envUrl = (import.meta as any).env?.VITE_API_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim() !== '') {
    const clean = envUrl.trim().replace(/\/$/, '');
    return clean.endsWith('/api') ? clean : `${clean}/api`;
  }
  // Always use same-origin /api proxy for localhost, private LAN/Wi-Fi IPs, mDNS .local, and tunnels
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const hostname = window.location.hostname;
    const isLocalOrLan =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname.endsWith('.local') ||
      hostname.includes('trycloudflare.com') ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname);
    if (isLocalOrLan) {
      return '/api';
    }
    return FALLBACK_NGROK_URL;
  }
  return '/api';
};

export const API_BASE_URL = String(getApiBaseUrl()).replace(/\/$/, '');

export function apiUrl(path: string): string {
  if (!path) return getApiBaseUrl().replace(/\/$/, '');
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  let cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (cleanPath === '/api') {
    cleanPath = '';
  } else if (cleanPath.startsWith('/api/')) {
    cleanPath = cleanPath.slice(4);
  }
  const base = getApiBaseUrl().replace(/\/$/, '');
  return `${base}${cleanPath}`;
}

export function defaultHeaders(customHeaders: Record<string, string> | HeadersInit = {}): Record<string, string> {
  const base: Record<string, string> = {
    'ngrok-skip-browser-warning': 'true',
  };

  if (typeof window !== 'undefined') {
    const token = window.localStorage.getItem('myfxjournal_jwt');
    if (token) {
      base['Authorization'] = `Bearer ${token}`;
    }
  }

  if (typeof Headers !== 'undefined' && customHeaders instanceof Headers) {
    customHeaders.forEach((value, key) => {
      base[key] = value;
    });
  } else if (Array.isArray(customHeaders)) {
    customHeaders.forEach(([key, value]) => {
      base[key] = value;
    });
  } else if (customHeaders && typeof customHeaders === 'object') {
    Object.assign(base, customHeaders);
  }

  return base;
}

export const apiFetch = async (url: string | URL | Request, options?: RequestInit): Promise<Response> => {
  const finalOptions: RequestInit = { ...options };
  finalOptions.headers = defaultHeaders(finalOptions.headers);
  return fetch(url, finalOptions);
};
