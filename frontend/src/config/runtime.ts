const API_OVERRIDE_KEY = 'workpilot_api_base_url';
const DEFAULT_ANDROID_EMULATOR_API = 'http://10.0.2.2:8000/api/v1';

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
}

export const isNativeAndroidApp = (): boolean => {
  if (typeof window === 'undefined') return false;
  const cap = (window as CapacitorWindow).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'android');
};

export const isNativeMobileApp = (): boolean => {
  if (typeof window === 'undefined') return false;
  const cap = (window as CapacitorWindow).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
};

const normalizeBaseUrl = (raw: string): string => {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed.endsWith('/api/v1') ? trimmed : `${trimmed}/api/v1`;
};

export const getStoredApiBaseOverride = (): string => {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(API_OVERRIDE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
};

export const setStoredApiBaseOverride = (url: string): void => {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = url.trim();
    if (!cleaned) {
      window.localStorage.removeItem(API_OVERRIDE_KEY);
    } else {
      window.localStorage.setItem(API_OVERRIDE_KEY, normalizeBaseUrl(cleaned));
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
};

export const resolveApiBaseUrl = (): string => {
  const storedOverride = getStoredApiBaseOverride();
  if (storedOverride) {
    return normalizeBaseUrl(storedOverride);
  }

  const envBase = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL;
  if (envBase && envBase.trim()) {
    return normalizeBaseUrl(envBase);
  }

  if (isNativeMobileApp()) {
    return DEFAULT_ANDROID_EMULATOR_API;
  }

  return '/api/v1';
};

export const resolveRealtimeWsUrl = (token: string): string => {
  const base = resolveApiBaseUrl();
  const encodedToken = encodeURIComponent(token);

  if (base.startsWith('http://') || base.startsWith('https://')) {
    const wsBase = base.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
    return `${wsBase}/ws/sync?token=${encodedToken}`;
  }

  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}${base}/ws/sync?token=${encodedToken}`;
  }

  return `ws://127.0.0.1:8000/api/v1/ws/sync?token=${encodedToken}`;
};
