/* Səs effektləri: hamısı Web Audio ilə yerindəcə sintez olunur, heç bir səs faylı yoxdur.
   Brauzer səsi yalnız istifadəçi toxunuşundan sonra açmağa icazə verir, ona görə kontekst ilk səsdə yaranır. */

export type Sfx = 'key' | 'tap' | 'tick' | 'back' | 'open' | 'close' | 'success' | 'delete' | 'error' | 'hoot';

const PREF = 'bayqush.sound';
function readPref(): boolean {
  try { return localStorage.getItem(PREF) !== 'off'; } catch { return true; }
}
let on = readPref();
let ctx: AudioContext | null = null;

export const soundOn = (): boolean => on;
export function setSound(v: boolean): void {
  on = v;
  try { localStorage.setItem(PREF, v ? 'on' : 'off'); } catch { /* yaddaş bağlıdırsa seçim yalnız bu sessiya üçün qalır */ }
  if (v) play('tick');
}

function audio(): AudioContext | null {
  if (!on) return null;
  try {
    if (!ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

type Tone = { f: number; to?: number; at?: number; dur: number; vol: number; type?: OscillatorType; attack?: number };

function tone(c: AudioContext, t: Tone): void {
  const start = c.currentTime + (t.at ?? 0);
  const attack = t.attack ?? 0.004;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = t.type ?? 'sine';
  osc.frequency.setValueAtTime(t.f, start);
  if (t.to) osc.frequency.exponentialRampToValueAtTime(t.to, start + t.dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(t.vol, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + t.dur);
  osc.connect(g).connect(c.destination);
  osc.start(start);
  osc.stop(start + t.dur + 0.02);
}

/** Qısa «klik» səs-küyü: düymənin plastik zərbəsi. */
function click(c: AudioContext, at: number, dur: number, vol: number, hz: number): void {
  const start = c.currentTime + at;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = c.createBufferSource();
  src.buffer = buf;
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = hz;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(hp).connect(g).connect(c.destination);
  src.start(start);
}

/** İlk toxunuşda çağırılır: brauzer səs kontekstini yalnız istifadəçi hərəkəti içində açır. */
export function unlockAudio(): void {
  audio();
}

export function play(name: Sfx): void {
  const c = audio();
  if (!c) return;
  switch (name) {
    case 'key': // böyük düymə: qalın «tok» və plastik klik
      tone(c, { f: 190, to: 62, dur: 0.11, vol: 0.55 });
      click(c, 0, 0.025, 0.3, 1500);
      try { navigator.vibrate?.(12); } catch { /* dəstəklənmir */ }
      break;
    case 'tap': tone(c, { f: 880, to: 700, dur: 0.04, vol: 0.12, type: 'triangle' }); break;
    case 'tick': tone(c, { f: 1250, to: 1100, dur: 0.03, vol: 0.1, type: 'triangle' }); break;
    case 'back': tone(c, { f: 560, to: 330, dur: 0.1, vol: 0.14, type: 'triangle' }); break;
    case 'open': tone(c, { f: 480, to: 760, dur: 0.13, vol: 0.13 }); break;
    case 'close': tone(c, { f: 720, to: 420, dur: 0.1, vol: 0.11 }); break;
    case 'success':
      tone(c, { f: 660, dur: 0.1, vol: 0.15 });
      tone(c, { f: 990, at: 0.085, dur: 0.2, vol: 0.15 });
      break;
    case 'delete':
      tone(c, { f: 320, to: 100, dur: 0.2, vol: 0.18, type: 'triangle' });
      click(c, 0, 0.04, 0.12, 900);
      break;
    case 'error':
      tone(c, { f: 190, dur: 0.1, vol: 0.14, type: 'square' });
      tone(c, { f: 150, at: 0.13, dur: 0.16, vol: 0.14, type: 'square' });
      break;
    case 'hoot': // bayquşun «hu-huuu» səsi
      tone(c, { f: 310, to: 270, dur: 0.26, vol: 0.28, attack: 0.05 });
      tone(c, { f: 620, to: 540, dur: 0.26, vol: 0.06, attack: 0.05 });
      tone(c, { f: 320, to: 235, at: 0.34, dur: 0.42, vol: 0.3, attack: 0.06 });
      tone(c, { f: 640, to: 470, at: 0.34, dur: 0.42, vol: 0.07, attack: 0.06 });
      break;
  }
}
