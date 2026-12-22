export type TradeSoundKind = 'TP' | 'SL' | 'ENTRY' | 'CLOSE' | 'ERROR' | 'INFO' | 'AI';

const SOUND_STORAGE_KEY = 'replayfx_sound_enabled';
const NOTIF_STORAGE_KEY = 'replayfx_browser_notif_enabled';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockTradeAudio() {
  getAudioContext();
}

export function isTradeSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setTradeSoundEnabled(enabled: boolean) {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, enabled ? '1' : '0');
  } catch {}
}

export function isBrowserNotifEnabled(): boolean {
  try {
    const raw = localStorage.getItem(NOTIF_STORAGE_KEY);
    return raw === '1';
  } catch {
    return false;
  }
}

export async function requestBrowserNotifPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission === 'granted') {
    try {
      localStorage.setItem(NOTIF_STORAGE_KEY, '1');
    } catch {}
    return true;
  }
  if (Notification.permission === 'denied') return false;
  try {
    const perm = await Notification.requestPermission();
    const ok = perm === 'granted';
    localStorage.setItem(NOTIF_STORAGE_KEY, ok ? '1' : '0');
    return ok;
  } catch {
    return false;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playTradeSound(kind: TradeSoundKind, force = false) {
  if (!force && !isTradeSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (kind) {
      case 'TP':
        // Bright ascending major arpeggio (C5 -> E5 -> G5 -> C6)
        playTone(ctx, 523.25, 0.0, 0.14, 'triangle', 0.16);
        playTone(ctx, 659.25, 0.07, 0.16, 'triangle', 0.17);
        playTone(ctx, 783.99, 0.14, 0.18, 'triangle', 0.18);
        playTone(ctx, 1046.5, 0.21, 0.34, 'sine', 0.18);
        break;
      case 'SL':
        // Soft unmistakable descending two-tone alert (F4 -> C#4)
        playTone(ctx, 349.23, 0.0, 0.19, 'sawtooth', 0.08);
        playTone(ctx, 277.18, 0.16, 0.32, 'triangle', 0.14);
        break;
      case 'ENTRY':
        // Crisp single order ping
        playTone(ctx, 880, 0.0, 0.09, 'sine', 0.11);
        playTone(ctx, 1174.66, 0.06, 0.11, 'sine', 0.07);
        break;
      case 'CLOSE':
        playTone(ctx, 587.33, 0.0, 0.11, 'triangle', 0.1);
        playTone(ctx, 783.99, 0.08, 0.15, 'triangle', 0.09);
        break;
      case 'AI':
        playTone(ctx, 587.33, 0.0, 0.08, 'sine', 0.09);
        playTone(ctx, 880, 0.06, 0.12, 'sine', 0.09);
        break;
      case 'ERROR':
        playTone(ctx, 220, 0.0, 0.12, 'square', 0.05);
        break;
      default:
        break;
    }
  } catch {
    // non-fatal audio context restriction
  }
}

export function maybeShowBrowserNotification(opts: {
  title: string;
  body: string;
  tag?: string;
}) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (!isBrowserNotifEnabled() || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible') return; // In-app toast + chime already visible
  try {
    new Notification(opts.title, {
      body: opts.body,
      tag: opts.tag,
    });
  } catch {
    // ignore browser notif error
  }
}
