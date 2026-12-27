// Progresso e configurações salvos no aparelho (localStorage, com fallback em memória).
import { XH_DEFAULT } from './xhair.js';

const KEY = 'ultimazona.save.v1';

const defaults = () => ({
  coins: 250,
  name: 'Jogador',
  char: 0,
  outfit: 0,
  chute: 0,
  ownedOutfits: [0],
  ownedChutes: [0],
  daily: 0,
  // v0.7.0: economia (Ouro = coins), diamantes, inventário, passe, eventos, recompensas
  gems: 0,
  ownedChars: [0, 1, 2, 3],
  ownedWskins: [0],
  ownedPacks: [0],
  ownedEmotes: ['dance', 'wave', 'cheer', 'flex'],
  emoteSlots: ['dance', 'wave', 'cheer', 'flex'],
  wskin: 0,
  pack: 0,
  cxp: {},
  pass: { season: 0, xp: 0, premium: false, free: [], prem: [] },
  login: { streak: 0, last: '' },
  mail: [],
  codes: {},
  weekly: null,
  special: {},
  ev: { key: '', tok: 0, earned: 0, claimed: [], ch: [], prog: {}, bought: {}, offers: {} },
  bundles: {},
  freeGot: {},
  firstWin: '',
  welcomed: false,
  matchSize: 10,
  mode: 'br',
  ach: {},
  board: { br: [], squad: [], zombie: [] },
  crateAt: 0,
  xp: 0,
  history: [],
  missions: null,
  stats: { matches: 0, wins: 0, kills: 0, best: 0, dmg: 0, time: 0, nades: 0, big: 0, shots: 0, hits: 0, heads: 0, chests: 0, vaults: 0, drops: 0, emotes: 0, zkills: 0, bestWave: 0, modes: {} },
  settings: { quality: 'auto', ctrl: 'auto', sens: 1, volume: 0.8, music: true, fps: false, aim: true, invertY: false, camDist: 1, fire2: true, bossTest: false, hud: {}, gfx: { shadows: 'auto', detail: 'auto', res: 1, parts: 1, view: 1, fps: 0, dynRes: 'off' }, ...XH_DEFAULT },
});

function load() {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      const out = { ...d, ...s, stats: { ...d.stats, ...(s.stats || {}) }, settings: { ...d.settings, ...(s.settings || {}), gfx: { ...d.settings.gfx, ...((s.settings || {}).gfx || {}) } } };
      // campos novos de objetos aninhados (saves antigos)
      out.pass = { ...d.pass, ...(s.pass || {}) }; out.login = { ...d.login, ...(s.login || {}) }; out.ev = { ...d.ev, ...(s.ev || {}) };
      for (const k of ['ownedChars', 'ownedWskins', 'ownedPacks', 'ownedEmotes', 'emoteSlots', 'mail']) if (!Array.isArray(out[k])) out[k] = d[k];
      for (const k of ['ownedChars', 'ownedWskins', 'ownedPacks']) if (!out[k].includes(0)) out[k].unshift(0);
      for (const c of [0, 1, 2, 3]) if (!out.ownedChars.includes(c)) out.ownedChars.push(c); // personagens originais continuam seus
      return out;
    }
  } catch (e) { /* sem armazenamento disponível */ }
  return d;
}

export const SAVE = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(SAVE)); } catch (e) { /* ignora */ }
}

export function resetSave() {
  const d = defaults();
  for (const k of Object.keys(SAVE)) delete SAVE[k];
  Object.assign(SAVE, d);
  save();
}
