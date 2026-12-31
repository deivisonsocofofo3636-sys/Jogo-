// Áudio 100% sintetizado (WebAudio): sem arquivos, funciona offline. Só inicia após um toque do usuário.
import { SAVE } from './storage.js';

let ctx = null, master = null, musicG = null, noiseBuf = null, engine = null, musicTimer = null, musicOn = false, windG = null, rainG = null;

function ensure() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
  try {
    ctx = new AC(); master = ctx.createGain(); master.gain.value = SAVE.settings.volume; master.connect(ctx.destination);
    musicG = ctx.createGain(); musicG.gain.value = 0.16; musicG.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; return false; }
  return true;
}

function noise(dur, vol, f0, f1, type = 'lowpass', q = 1, t0 = 0) {
  const t = ctx.currentTime + t0, s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(freq, dur, vol, type = 'sine', f1 = null, t0 = 0, dest = null) {
  const t = ctx.currentTime + t0, o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(dest || master); o.start(t); o.stop(t + dur + 0.05);
}

const SND = {
  click: () => tone(620, 0.07, 0.12, 'triangle', 420),
  back: () => tone(380, 0.09, 0.12, 'triangle', 260),
  buy: () => { tone(660, 0.1, 0.14, 'square', null, 0); tone(990, 0.18, 0.12, 'square', null, 0.09); },
  deny: () => tone(150, 0.2, 0.18, 'sawtooth', 90),
  pistol: (v) => { noise(0.14, 0.5 * v, 3800, 500, 'bandpass', 0.8); tone(180, 0.1, 0.3 * v, 'sine', 70); },
  smg: (v) => { noise(0.11, 0.45 * v, 3200, 400, 'bandpass', 0.9); tone(150, 0.08, 0.3 * v, 'sine', 60); },
  rifle: (v) => { noise(0.2, 0.6 * v, 2600, 260, 'bandpass', 0.7); tone(120, 0.14, 0.4 * v, 'sine', 45); },
  shotgun: (v) => { noise(0.32, 0.8 * v, 1900, 150, 'lowpass', 0.7); tone(90, 0.22, 0.5 * v, 'sine', 35); },
  sniper: (v) => { noise(0.55, 0.9 * v, 2200, 90, 'lowpass', 0.6); tone(70, 0.4, 0.6 * v, 'sine', 28); },
  revolver: (v) => { noise(0.24, 0.65 * v, 3000, 280, 'bandpass', 0.7); tone(130, 0.18, 0.45 * v, 'sine', 48); },
  dmr: (v) => { noise(0.3, 0.72 * v, 2400, 200, 'bandpass', 0.7); tone(95, 0.22, 0.48 * v, 'sine', 38); },
  lmg: (v) => { noise(0.12, 0.5 * v, 2800, 350, 'bandpass', 0.8); tone(105, 0.1, 0.36 * v, 'sine', 50); },
  boom: (v) => { noise(1.0, 1.0 * v, 1100, 50, 'lowpass', 0.6); tone(62, 0.7, 0.8 * v, 'sine', 22); noise(0.25, 0.5 * v, 3500, 600, 'bandpass', 0.8); },
  throw: () => noise(0.16, 0.18, 700, 220, 'lowpass'),
  bounce: (v) => tone(900, 0.05, 0.05 * v, 'square', 500),
  hit: () => tone(1400, 0.06, 0.12, 'square', 1000),
  head: () => { tone(1900, 0.07, 0.14, 'square', 1500); tone(2400, 0.06, 0.08, 'square'); },
  kill: () => { tone(880, 0.12, 0.14, 'square'); tone(1320, 0.2, 0.14, 'square', null, 0.1); },
  hurt: () => { noise(0.12, 0.35, 700, 200, 'lowpass'); tone(110, 0.15, 0.25, 'sawtooth', 70); },
  reload: () => { noise(0.05, 0.25, 4000, 2000, 'highpass', 1, 0); noise(0.06, 0.3, 3000, 1500, 'highpass', 1, 0.45); },
  pickup: () => { tone(520, 0.08, 0.12, 'triangle', 780); tone(780, 0.1, 0.1, 'triangle', 1040, 0.06); },
  heal: () => { tone(440, 0.2, 0.1, 'sine', 660); tone(660, 0.3, 0.1, 'sine', 880, 0.12); },
  jump: () => noise(0.18, 0.18, 800, 300, 'lowpass'),
  step: () => noise(0.07, 0.07, 500, 160, 'lowpass'),
  chute: () => { noise(0.5, 0.45, 600, 200, 'lowpass'); tone(90, 0.4, 0.2, 'sine', 50); },
  icebuild: (v = 1) => { noise(0.28, 0.32 * v, 5200, 2200, 'highpass', 0.9); tone(1400, 0.22, 0.12 * v, 'triangle', 2600); tone(2100, 0.3, 0.09 * v, 'sine', 3100, 0.05); tone(180, 0.25, 0.2 * v, 'sine', 90); },
  icehit: (v = 1) => { noise(0.07, 0.2 * v, 6000, 3500, 'highpass', 1); tone(2400, 0.05, 0.07 * v, 'triangle', 1800); },
  icebreak: (v = 1) => { noise(0.5, 0.5 * v, 6500, 1400, 'highpass', 0.7); [2600, 3200, 1900, 2800].forEach((f, i) => tone(f, 0.18, 0.1 * v, 'triangle', f * 0.6, i * 0.04)); tone(120, 0.35, 0.28 * v, 'sine', 50); },
  roar: (v) => { tone(84, 1.7, 0.6 * v, 'sawtooth', 36); tone(126, 1.3, 0.3 * v, 'square', 50, 0.05); noise(1.8, 0.55 * v, 950, 80, 'lowpass', 0.8); },
  stomp: (v) => { noise(0.45, 0.7 * v, 320, 40, 'lowpass', 0.7); tone(50, 0.45, 0.65 * v, 'sine', 24); },
  fire: (v) => { noise(0.34, 0.34 * v, 1500, 380, 'bandpass', 0.6); noise(0.2, 0.16 * v, 420, 110, 'lowpass', 0.8); },
  bite: (v) => { noise(0.16, 0.5 * v, 2400, 500, 'bandpass', 1.2); tone(240, 0.16, 0.35 * v, 'sawtooth', 60); noise(0.08, 0.45 * v, 5200, 2600, 'highpass', 1, 0.3); tone(90, 0.18, 0.4 * v, 'square', 40, 0.3); },
  flap: (v) => { noise(0.42, 0.34 * v, 260, 700, 'bandpass', 0.7); noise(0.3, 0.2 * v, 500, 120, 'lowpass', 0.7, 0.12); },
  morph: (v) => { tone(55, 3.2, 0.32 * v, 'sawtooth', 220); tone(110, 3, 0.16 * v, 'triangle', 660); noise(3, 0.22 * v, 160, 2400, 'bandpass', 2); },
  land: () => { noise(0.2, 0.4, 400, 90, 'lowpass'); tone(70, 0.2, 0.3, 'sine', 40); },
  thunder: (v = 1) => { noise(2.2, 0.85 * v, 700, 40, 'lowpass', 0.5); tone(46, 1.6, 0.5 * v, 'sine', 22); noise(0.22, 0.45 * v, 5200, 900, 'highpass', 0.7); },
  zone: () => { tone(300, 0.5, 0.2, 'sawtooth', 600); tone(300, 0.5, 0.2, 'sawtooth', 600, 0.6); },
  start: () => { tone(440, 0.25, 0.18, 'triangle'); tone(660, 0.25, 0.18, 'triangle', null, 0.2); tone(880, 0.5, 0.2, 'triangle', null, 0.4); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4, 0.18, 'triangle', null, i * 0.16)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 0.16, 'triangle', null, i * 0.2)),
};

const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
const mf = (m) => 440 * Math.pow(2, (m - 69) / 12);

function musicStep(n) {
  if (!ctx || !musicOn) return;
  const ch = CHORDS[n % 4], t0 = 0;
  for (const m of ch) { // pad suave
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = mf(m - 12); f.type = 'lowpass'; f.frequency.value = 700;
    const t = ctx.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 1.6); g.gain.linearRampToValueAtTime(0.0001, t + 4.8);
    o.connect(f); f.connect(g); g.connect(musicG); o.start(t); o.stop(t + 5);
  }
  for (let i = 0; i < 4; i++) tone(mf(ch[i % 3] + 12), 0.9, 0.05, 'triangle', null, i * 1.2 + t0, musicG);
}

export const Audio = {
  unlock() { if (!ensure()) return; if (ctx.state === 'suspended') ctx.resume(); },
  setVolume(v) { if (master) master.gain.value = v; },
  play(name, vol = 1) { if (!ensure() || ctx.state !== 'running' || !SND[name]) return; try { SND[name](vol); } catch (e) { /* ignora */ } },
  // som posicional: distância em metros, pan -1..1
  playAt(name, dist, pan = 0) {
    if (!ensure() || ctx.state !== 'running') return; const v = 1 / (1 + dist / 28); if (v < 0.04) return;
    try { SND[name](Math.min(1, v * 1.4)); } catch (e) { /* ignora */ }
  },
  music(on) {
    musicOn = on && SAVE.settings.music; if (!ensure()) return;
    if (musicOn && !musicTimer) { let n = 0; musicStep(n++); musicTimer = setInterval(() => musicStep(n++), 4800); }
    if (!musicOn && musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  },
  wind(level) {
    if (!ensure() || ctx.state !== 'running') return;
    if (!windG) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; windG = ctx.createGain(); windG.gain.value = 0; s.connect(f); f.connect(windG); windG.connect(master); s.start(); }
    windG.gain.setTargetAtTime(Math.min(0.35, level * 0.35), ctx.currentTime, 0.2);
  },
  rain(level) {
    if (!ensure() || ctx.state !== 'running') return;
    if (!rainG) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2200; rainG = ctx.createGain(); rainG.gain.value = 0; s.connect(f); f.connect(rainG); rainG.connect(master); s.start(); }
    rainG.gain.setTargetAtTime(Math.min(0.12, level * 0.12), ctx.currentTime, 0.4);
  },
  engine(on, speed01) {
    if (!ensure() || ctx.state !== 'running') return;
    if (on && !engine) { const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(); o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0.0; o.connect(f); f.connect(g); g.connect(master); o.start(); engine = { o, g }; }
    if (engine) { engine.o.frequency.setTargetAtTime(48 + speed01 * 110, ctx.currentTime, 0.08); engine.g.gain.setTargetAtTime(on ? 0.1 + speed01 * 0.07 : 0, ctx.currentTime, 0.15); if (!on) { const e = engine; engine = null; setTimeout(() => { try { e.o.stop(); } catch (x) { /* ok */ } }, 500); } }
  },
};
