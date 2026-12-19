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
  matchSize: 10,
  mode: 'br',
  ach: {},
  board: { br: [], squad: [], zombie: [] },
  crateAt: 0,
  xp: 0,
  history: [],
  missions: null,
  stats: { matches: 0, wins: 0, kills: 0, best: 0, dmg: 0, time: 0, nades: 0, big: 0, shots: 0, hits: 0, heads: 0, chests: 0, vaults: 0, drops: 0, emotes: 0, zkills: 0, bestWave: 0, modes: {} },
  settings: { quality: 'auto', ctrl: 'auto', sens: 1, volume: 0.8, music: true, fps: false, aim: true, invertY: false, ...XH_DEFAULT },
});

function load() {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return { ...d, ...s, stats: { ...d.stats, ...(s.stats || {}) }, settings: { ...d.settings, ...(s.settings || {}) } };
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
