// Protocolo do multiplayer: usado pelo jogo e pelo servidor (sem Three.js nem DOM).
export const PROTO = 2;
export const MAX_PLAYERS = 50;
export const ONLINE_MODES = { solo: { id: 'solo', name: 'Solo', team: 1 }, duo: { id: 'duo', name: 'Duplas', team: 2 }, squad: { id: 'squad', name: 'Esquadrão', team: 4 } };
export const STATES = ['plane', 'fall', 'chute', 'ground', 'dead', 'mount']; // 'mount' = torreta, caça ou jipe na Guerra do Dragão
export const WIDS = ['viper', 'zumbido', 'aurora', 'trovao', 'pioneiro', 'corvo', 'ceifador', 'falcao'];
export const F = { crouch: 1, prone: 2, reload: 4, slide: 8, heal: 16, air: 32, away: 64 };

const REC = 13;
const i16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));
// foto do instante: [1][n][tempo u32] + 13 bytes por jogador
export function encodeSnap(time, list) {
  const b = new ArrayBuffer(6 + list.length * REC), d = new DataView(b);
  d.setUint8(0, 1); d.setUint8(1, list.length); d.setUint32(2, time >>> 0);
  list.forEach((p, i) => {
    const o = 6 + i * REC;
    d.setUint8(o, p.id); d.setInt16(o + 1, i16(p.x * 10)); d.setInt16(o + 3, i16(p.y * 20)); d.setInt16(o + 5, i16(p.z * 10));
    d.setUint8(o + 7, Math.round((((p.yaw % 6.283185) + 6.283185) % 6.283185) / 6.283185 * 256) & 255); d.setInt8(o + 8, Math.max(-127, Math.min(127, Math.round(p.pitch * 50))));
    d.setUint8(o + 9, p.st); d.setUint8(o + 10, p.fl); d.setUint8(o + 11, p.w); d.setUint8(o + 12, Math.max(0, Math.min(255, Math.round(p.spd * 10))));
  });
  return b;
}
export function decodeSnap(buf) {
  const d = new DataView(buf); if (d.getUint8(0) !== 1) return null;
  const n = d.getUint8(1), out = { time: d.getUint32(2), list: [] };
  for (let i = 0; i < n; i++) {
    const o = 6 + i * REC;
    out.list.push({ id: d.getUint8(o), x: d.getInt16(o + 1) / 10, y: d.getInt16(o + 3) / 20, z: d.getInt16(o + 5) / 10, yaw: (d.getUint8(o + 7) / 256) * 6.283185, pitch: d.getInt8(o + 8) / 50, st: d.getUint8(o + 9), fl: d.getUint8(o + 10), w: d.getUint8(o + 11), spd: d.getUint8(o + 12) / 10 });
  }
  return out;
}
