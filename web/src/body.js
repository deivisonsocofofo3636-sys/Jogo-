// Modelo do personagem (v0.8.1): formas arredondadas no lugar das caixas. O esqueleto é o mesmo de antes,
// então skins, heróis, mochilas, armadura e emotes continuam valendo. Cada osso vira 1 malha (cor por vértice).
// Há duas versões: completa (perto) e leve (bots distantes).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { part, paint, box, cyl, merge } from './geo.js';
import { CHARACTERS, OUTFITS, BACKPACKS } from './config.js';

const tone = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
const TAU = Math.PI * 2;

export function makeGeos(ci, oi, bi = 0, lo = false) {
  const C = CHARACTERS[ci], O = OUTFITS[oi], B = BACKPACKS[bi] || BACKPACKS[0];
  const SEG = lo ? 7 : 12, hi = !lo;

  // "loft": anéis elípticos [y, raioX, raioZ, centroZ, centroX] de baixo para cima, com sombreamento suave
  const loft = (rings, color, capB = true, capT = true, seg = SEG) => {
    const pos = [], idx = [];
    for (const [y, rx, rz, cz = 0, cx = 0] of rings) for (let j = 0; j < seg; j++) { const a = (j / seg) * TAU; pos.push(cx + rx * Math.cos(a), y, cz + rz * Math.sin(a)); }
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + ((j + 1) % seg), c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
    const side = new THREE.BufferGeometry(); side.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); side.setIndex(idx); side.computeVertexNormals();
    const list = [side.toNonIndexed()]; side.dispose();
    const cp = [];
    const cap = (ring, top) => {
      const [y, rx, rz, cz = 0, cx = 0] = ring;
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * TAU, b = ((j + 1) / seg) * TAU, p = [cx + rx * Math.cos(a), y, cz + rz * Math.sin(a)], q = [cx + rx * Math.cos(b), y, cz + rz * Math.sin(b)];
        if (top) cp.push(cx, y, cz, ...q, ...p); else cp.push(cx, y, cz, ...p, ...q);
      }
    };
    if (capB) cap(rings[0], false); if (capT) cap(rings[rings.length - 1], true);
    if (cp.length) { const c = new THREE.BufferGeometry(); c.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); c.computeVertexNormals(); list.push(c); }
    const g = list.length > 1 ? mergeGeometries(list, false) : list[0];
    if (list.length > 1) list.forEach((x) => x.dispose());
    return paint(g, color);
  };
  // caixa de cantos arredondados (na versão leve vira caixa simples)
  // (peças muito finas ficam caixas simples: ninguém vê o arredondado e economiza triângulos)
  const rb = (w, h, d, r, color, x, y, z, rx, ry, rz) => part(hi && Math.min(w, h, d) >= 0.024 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(r, Math.min(w, h, d) * 0.49)) : new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  const ball = (r, color, x, y, z, sx = 1, sy = 1, sz = 1, small = false) => part(new THREE.SphereGeometry(r, lo ? 6 : small ? 7 : 12, lo ? 4 : small ? 5 : 8), color, x, y, z, 0, 0, 0, sx, sy, sz);

  const jk = O.jacket, jd = tone(O.jacket, 0.7), jl = tone(O.jacket, 1.18), pn = O.pants, pd = tone(O.pants, 0.68), ac = O.accent, ad = tone(O.accent, 0.75);
  const sk = C.skin, skd = tone(C.skin, 0.88), hair = C.hair, hl = tone(C.hair, 1.25);
  const gear = '#2c3036', gear2 = '#3b414a', glove = '#24262b', boot = '#4e3424', sole = '#2a241f';

  // ---------------- cabeça ----------------
  const head = [loft([[-0.115, 0.03, 0.03, -0.045], [-0.098, 0.062, 0.064, -0.022], [-0.07, 0.081, 0.087, -0.01], [-0.035, 0.093, 0.099, -0.003], [0.005, 0.1, 0.106], [0.045, 0.101, 0.108, 0.003], [0.082, 0.09, 0.097, 0.006], [0.108, 0.065, 0.072, 0.008], [0.122, 0.028, 0.032, 0.008]], sk)];
  head.push(ball(0.026, sk, -0.099, -0.002, 0.012, 0.45, 1.1, 0.78, true), ball(0.026, sk, 0.099, -0.002, 0.012, 0.45, 1.1, 0.78, true));
  for (const s of [-1, 1]) {
    if (hi) head.push(ball(0.019, '#fbfaf6', s * 0.036, 0.01, -0.094, 1.15, 0.7, 0.6, true), ball(0.0092, '#2a1a12', s * 0.035, 0.009, -0.105, 1, 1.05, 0.55, true), ball(0.0028, '#ffffff', s * 0.035 - 0.003, 0.013, -0.1105, 1, 1, 1, true),
      rb(0.046, 0.011, 0.016, 0.005, tone(hair, 0.8), s * 0.038, 0.037, -0.1, 0, 0, s * -0.1), rb(0.038, 0.007, 0.012, 0.003, skd, s * 0.036, 0.024, -0.102));
    else head.push(box(0.022, 0.016, 0.012, '#231a14', s * 0.035, 0.01, -0.103));
  }
  head.push(ball(0.017, skd, 0, -0.018, -0.103, 0.85, 1.05, 0.95, true), rb(0.014, 0.04, 0.016, 0.006, sk, 0, 0.0, -0.1, -0.22, 0, 0));
  if (hi) head.push(rb(0.042, 0.01, 0.012, 0.004, '#a0564a', 0, -0.053, -0.097), rb(0.03, 0.008, 0.01, 0.003, '#b86a5c', 0, -0.061, -0.0945));
  // cabelo
  const dome = (k) => loft([[0.02, 0.102 * k, 0.103 * k, 0.022], [0.056, 0.108 * k, 0.116 * k, 0.008], [0.09, 0.098 * k, 0.108 * k, 0.01], [0.117, 0.073 * k, 0.081 * k, 0.011], [0.133, 0.034 * k, 0.038 * k, 0.012]], hair, false, true);
  const nape = () => ball(0.096, hair, 0, -0.004, 0.028, 1.07, 0.95, 0.96);
  if (C.style === 'buzz') head.push(dome(0.985), ball(0.093, hair, 0, -0.002, 0.026, 1.07, 0.9, 0.96));
  else if (C.style === 'bob') {
    head.push(loft([[-0.095, 0.1, 0.066, 0.05], [-0.035, 0.117, 0.086, 0.036], [0.035, 0.117, 0.108, 0.018], [0.09, 0.104, 0.112, 0.01], [0.122, 0.074, 0.082, 0.011], [0.14, 0.034, 0.038, 0.012]], hair),
      rb(0.15, 0.036, 0.034, 0.014, hair, 0.018, 0.068, -0.093, 0, 0, -0.14), rb(0.03, 0.13, 0.05, 0.014, hair, -0.104, -0.018, -0.045, 0, 0, -0.08), rb(0.03, 0.13, 0.05, 0.014, hair, 0.104, -0.018, -0.045, 0, 0, 0.08));
  } else {
    head.push(dome(1), nape(), rb(0.13, 0.026, 0.03, 0.012, hl, -0.012, 0.074, -0.09, 0.2, 0, 0.1));
    if (C.style === 'pony') head.push(loft([[-0.17, 0.008, 0.008, 0.158], [-0.11, 0.028, 0.026, 0.168], [-0.03, 0.04, 0.036, 0.158], [0.035, 0.032, 0.032, 0.132], [0.065, 0.024, 0.024, 0.1]], hair), ball(0.028, ac, 0, 0.056, 0.116, 1, 1, 0.8, true));
    if (C.style === 'spiky') for (let i = 0; i < 9; i++) { const x = ((i % 5) - 2) * 0.042 + (i > 4 ? 0.021 : 0), z = i > 4 ? 0.04 : -0.022; head.push(part(new THREE.ConeGeometry(0.03, 0.095, 6), i % 3 ? hair : hl, x, 0.14 - Math.abs(x) * 0.22, z, z > 0 ? 0.35 : -0.3, 0, -x * 3.4)); }
  }
  if (O.crown) { // coroa da skin do ADM
    head.push(loft([[0.112, 0.096, 0.104, 0.012], [0.152, 0.104, 0.112, 0.012]], '#ffd700', false, false));
    for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU - Math.PI / 2; head.push(part(new THREE.ConeGeometry(0.022, 0.07, lo ? 4 : 6), '#ffd700', 0.101 * Math.cos(a), 0.185, 0.012 + 0.109 * Math.sin(a), 0, 0, 0)); }
    head.push(ball(0.018, '#ff2d55', 0, 0.133, -0.098, 1, 1, 0.6, true));
  }
  // acessório do herói
  if (C.acc === 'cap') head.push(loft([[0.05, 0.112, 0.122, 0.006], [0.085, 0.107, 0.116, 0.008], [0.122, 0.08, 0.088, 0.01], [0.145, 0.034, 0.038, 0.012]], ac, false, true), rb(0.15, 0.016, 0.1, 0.007, ad, 0, 0.056, -0.15, -0.06, 0, 0), ball(0.014, '#ffffff', 0, 0.148, 0.012, 1, 0.6, 1, true), rb(0.04, 0.03, 0.008, 0.004, '#ffffff', 0, 0.09, -0.11, -0.2, 0, 0));
  if (C.acc === 'goggles') { head.push(loft([[0.048, 0.112, 0.122, 0.006], [0.078, 0.108, 0.118, 0.008]], '#1c1f24', false, false)); for (const s of [-1, 1]) head.push(cyl(0.036, 0.036, 0.03, lo ? 7 : 12, '#1c1f24', s * 0.043, 0.064, -0.114, Math.PI / 2, 0, 0), cyl(0.028, 0.028, 0.008, lo ? 7 : 12, '#5fe8ff', s * 0.043, 0.064, -0.131, Math.PI / 2, 0, 0)); head.push(box(0.02, 0.012, 0.012, '#1c1f24', 0, 0.064, -0.118)); }
  if (C.acc === 'bandana') head.push(loft([[0.042, 0.11, 0.121, 0.006], [0.084, 0.106, 0.117, 0.008]], ac, false, false), ball(0.025, ac, 0.02, 0.05, 0.128, 1, 0.9, 0.8, true), rb(0.04, 0.12, 0.014, 0.006, ac, 0.042, -0.0, 0.14, -0.25, 0, 0.3), rb(0.034, 0.1, 0.012, 0.005, ad, -0.008, -0.004, 0.142, -0.25, 0, -0.15));
  if (C.acc === 'beanie') head.push(loft([[0.04, 0.112, 0.122, 0.006], [0.09, 0.11, 0.119, 0.009], [0.135, 0.085, 0.094, 0.012], [0.162, 0.042, 0.048, 0.014]], ac, false, true), loft([[0.03, 0.116, 0.127, 0.005], [0.062, 0.115, 0.126, 0.006]], ad, false, false), ball(0.032, '#f2f2f2', 0, 0.178, 0.014, 1, 1, 1, true));
  if (C.acc === 'medic') head.push(loft([[0.05, 0.111, 0.122, 0.006], [0.086, 0.106, 0.117, 0.008]], '#f4f4f4', false, false), rb(0.05, 0.017, 0.012, 0.004, '#d62a2a', 0, 0.068, -0.116), rb(0.017, 0.05, 0.012, 0.004, '#d62a2a', 0, 0.068, -0.116));
  if (C.acc === 'visor') head.push(loft([[0.05, 0.111, 0.122, 0.006], [0.084, 0.107, 0.118, 0.008]], '#202328', false, false), rb(0.17, 0.044, 0.018, 0.008, '#3fe0ff', 0, 0.014, -0.121), rb(0.18, 0.012, 0.022, 0.005, ac, 0, 0.04, -0.119), box(0.012, 0.03, 0.11, '#202328', -0.1, 0.02, -0.065), box(0.012, 0.03, 0.11, '#202328', 0.1, 0.02, -0.065));
  if (C.acc === 'headset') { head.push(part(new THREE.TorusGeometry(0.128, 0.012, lo ? 4 : 6, lo ? 8 : 16, Math.PI), '#25282e', 0, 0.01, 0.01)); for (const s of [-1, 1]) head.push(cyl(0.046, 0.046, 0.042, lo ? 7 : 12, '#2a2d33', s * 0.12, 0.0, 0.01, 0, 0, Math.PI / 2), cyl(0.028, 0.028, 0.012, lo ? 7 : 10, ac, s * 0.145, 0.0, 0.01, 0, 0, Math.PI / 2)); head.push(rb(0.012, 0.012, 0.11, 0.005, '#2a2d33', -0.108, -0.042, -0.055, 0, -0.35, 0), ball(0.016, '#ff5a3a', -0.082, -0.05, -0.108, 1, 1, 1, true)); }

  // ---------------- tronco ----------------
  // perfil [y, rx, rz, cz]; a função surf() devolve a superfície para encaixar bolsos, zíper e alças
  const T = [[0.07, 0.146, 0.099, 0], [0.14, 0.141, 0.095, 0], [0.22, 0.147, 0.1, 0], [0.3, 0.166, 0.112, -0.004], [0.38, 0.188, 0.126, -0.008], [0.45, 0.201, 0.125, -0.006], [0.52, 0.198, 0.11, 0], [0.565, 0.146, 0.088, 0.004], [0.6, 0.072, 0.063, 0.006]];
  const at = (y) => { let i = 0; while (i < T.length - 2 && T[i + 1][0] < y) i++; const a = T[i], b = T[i + 1], k = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k]; };
  const surf = (y, x, front = true) => { const [rx, rz, cz] = at(y), q = Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)); return cz + (front ? -rz : rz) * q; };
  // fita que acompanha o corpo (alças e zíper)
  const ribbon = (x, ys, w, color, front = true, off = 0.006) => {
    const pos = [], o = front ? -off : off;
    for (let i = 0; i < ys.length - 1; i++) {
      const y0 = ys[i], y1 = ys[i + 1], za = surf(y0, x - w / 2, front) + o, zb = surf(y0, x + w / 2, front) + o, zc = surf(y1, x - w / 2, front) + o, zd = surf(y1, x + w / 2, front) + o;
      const a = [x - w / 2, y0, za], b = [x + w / 2, y0, zb], c = [x - w / 2, y1, zc], d = [x + w / 2, y1, zd];
      if (front) pos.push(...a, ...c, ...b, ...b, ...c, ...d); else pos.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return paint(g, color);
  };
  const torso = [loft(T, jk),
    loft([[0.07, 0.149, 0.104], [0.115, 0.146, 0.101]], '#22242a', false, false),
    loft([[0.452, ...at(0.452).map((v, i) => v + (i < 2 ? 0.0035 : 0))], [0.49, ...at(0.49).map((v, i) => v + (i < 2 ? 0.0035 : 0))]], ac, false, false),
    loft([[0.572, 0.092, 0.082, 0.004], [0.622, 0.068, 0.062, 0.008]], jl, false, false),
    loft([[0.56, 0.054, 0.052, 0.004], [0.665, 0.047, 0.047, 0]], sk, false, false),
    rb(0.055, 0.042, 0.02, 0.007, '#e0b84a', 0, 0.093, surf(0.093, 0) - 0.008)];
  // alças do colete tático
  const YS = [0.115, 0.22, 0.3, 0.38, 0.45, 0.52, 0.565];
  torso.push(ribbon(-0.1, YS, 0.036, '#23262c'), ribbon(0.1, YS, 0.036, '#23262c'), ribbon(-0.1, YS, 0.036, '#23262c', false), ribbon(0.1, YS, 0.036, '#23262c', false));
  if (hi) {
    torso.push(ribbon(0, YS, 0.012, '#e6e6e6', true, 0.004), ribbon(0, [0.115, 0.2], 0.02, jd, true, 0.0035));
    for (const s of [-1, 1]) {
      const x = s * 0.074;
      torso.push(rb(0.07, 0.066, 0.02, 0.008, jd, x, 0.33, surf(0.33, x) - 0.006), rb(0.074, 0.022, 0.024, 0.008, ad, x, 0.368, surf(0.368, x) - 0.008), ball(0.006, '#e8e8e8', x, 0.364, surf(0.364, x) - 0.022, 1, 1, 0.6, true));
      torso.push(rb(0.062, 0.078, 0.048, 0.015, gear2, s * 0.085, 0.1, surf(0.1, s * 0.085) - 0.018), rb(0.064, 0.022, 0.052, 0.009, gear, s * 0.085, 0.138, surf(0.138, s * 0.085) - 0.019));
    }
    torso.push(rb(0.042, 0.082, 0.03, 0.01, '#1d2026', 0.1, 0.43, surf(0.43, 0.1) - 0.018), cyl(0.0045, 0.0045, 0.11, 5, '#15161a', 0.115, 0.52, surf(0.45, 0.115) - 0.014), ball(0.01, ac, 0.115, 0.578, surf(0.45, 0.115) - 0.014, 1, 1, 1, true),
      rb(0.035, 0.028, 0.008, 0.003, '#e0b84a', -0.052, 0.415, surf(0.415, 0.052) - 0.005));
  }
  torso.push(rb(0.055, 0.09, 0.07, 0.02, gear2, -0.155, 0.085, 0.01), rb(0.055, 0.09, 0.07, 0.02, gear2, 0.155, 0.085, 0.01), rb(0.12, 0.07, 0.042, 0.015, gear, 0, 0.09, 0.115));
  // mochila (índice 0 segue a roupa)
  const pm = B.main || ad, pt = B.trim || ac, ps = B.strap || jd;
  if (B.shape === 'big') torso.push(rb(0.32, 0.44, 0.18, 0.06, pm, 0, 0.33, 0.21), rb(0.33, 0.1, 0.2, 0.04, pt, 0, 0.55, 0.21), rb(0.075, 0.2, 0.1, 0.028, ps, -0.185, 0.27, 0.21), rb(0.075, 0.2, 0.1, 0.028, ps, 0.185, 0.27, 0.21), cyl(0.062, 0.062, 0.34, lo ? 7 : 12, pt, 0, 0.07, 0.22, 0, 0, Math.PI / 2), rb(0.18, 0.13, 0.05, 0.022, tone(pm, 0.8), 0, 0.27, 0.305));
  else if (B.shape === 'round') torso.push(ball(0.19, pm, 0, 0.33, 0.21, 1.02, 1.15, 0.72), loft([[0.335, 0.198, 0.144, 0.21], [0.375, 0.198, 0.144, 0.21]], pt, false, false), ball(0.045, pt, 0, 0.45, 0.33, 1, 1, 0.6, true), rb(0.07, 0.18, 0.09, 0.025, ps, -0.18, 0.28, 0.18), rb(0.07, 0.18, 0.09, 0.025, ps, 0.18, 0.28, 0.18));
  else if (B.shape === 'wings') {
    torso.push(rb(0.24, 0.32, 0.12, 0.045, pm, 0, 0.32, 0.17), rb(0.12, 0.14, 0.04, 0.018, pt, 0, 0.34, 0.235));
    for (let i = 0; i < 3; i++) for (const sd of [-1, 1]) torso.push(rb(0.24 - i * 0.02, 0.058, 0.018, 0.008, i % 2 ? pt : pm, sd * (0.26 + i * 0.062), 0.54 - i * 0.088, 0.25, 0, sd * 0.25, sd * (-0.3 - i * 0.2)));
  } else torso.push(rb(0.27, 0.34, 0.135, 0.055, pm, 0, 0.33, 0.185), rb(0.28, 0.09, 0.15, 0.035, pt, 0, 0.485, 0.185), rb(0.06, 0.17, 0.085, 0.022, ps, -0.16, 0.28, 0.175), rb(0.06, 0.17, 0.085, 0.022, ps, 0.16, 0.28, 0.175), rb(0.17, 0.12, 0.045, 0.02, tone(pm, 0.82), 0, 0.27, 0.262), cyl(0.052, 0.052, 0.28, lo ? 7 : 12, B.main ? pt : '#d9d0b8', 0, 0.13, 0.2, 0, 0, Math.PI / 2));

  // ---------------- quadril ----------------
  const pelvis = [loft([[-0.07, 0.085, 0.062], [-0.035, 0.145, 0.096], [0.0, 0.16, 0.106], [0.06, 0.15, 0.102], [0.1, 0.142, 0.096]], pn)];

  // ---------------- colete e capacete ----------------
  const vest = [loft([[0.16, 0.157, 0.114, -0.002], [0.24, 0.163, 0.122, -0.003], [0.38, 0.199, 0.148, -0.008], [0.47, 0.207, 0.146, -0.005], [0.535, 0.19, 0.124, 0.001]], gear, false, false),
    loft([[0.49, 0.211, 0.148, -0.004], [0.512, 0.205, 0.141, -0.003]], '#ff7a1f', false, false),
    rb(0.19, 0.16, 0.04, 0.018, '#4a525c', 0, 0.375, -0.153), rb(0.1, 0.05, 0.02, 0.008, ac, 0, 0.415, -0.172),
    rb(0.068, 0.085, 0.045, 0.015, gear2, -0.082, 0.228, -0.136), rb(0.068, 0.085, 0.045, 0.015, gear2, 0, 0.228, -0.14), rb(0.068, 0.085, 0.045, 0.015, gear2, 0.082, 0.228, -0.136),
    rb(0.09, 0.05, 0.2, 0.022, gear, -0.135, 0.548, 0), rb(0.09, 0.05, 0.2, 0.022, gear, 0.135, 0.548, 0), rb(0.2, 0.2, 0.04, 0.018, '#3a414a', 0, 0.38, 0.135)];
  const helmet = [loft([[0.034, 0.128, 0.142, 0.01], [0.075, 0.127, 0.139, 0.012], [0.122, 0.104, 0.115, 0.013], [0.156, 0.062, 0.07, 0.013], [0.17, 0.022, 0.026, 0.013]], '#4c5c40', false, true),
    loft([[0.03, 0.137, 0.152, 0.008], [0.048, 0.135, 0.149, 0.009]], '#2c3529', false, false),
    rb(0.05, 0.045, 0.03, 0.01, '#20261e', 0, 0.098, -0.122, -0.5, 0, 0), rb(0.02, 0.02, 0.012, 0.004, ac, 0, 0.1, -0.142),
    rb(0.022, 0.05, 0.07, 0.009, '#20261e', -0.128, 0.052, 0.01), rb(0.022, 0.05, 0.07, 0.009, '#20261e', 0.128, 0.052, 0.01),
    box(0.01, 0.12, 0.018, '#2a3228', -0.112, -0.03, -0.012, 0, 0, -0.14), box(0.01, 0.12, 0.018, '#2a3228', 0.112, -0.03, -0.012, 0, 0, 0.14)];

  // ---------------- braços e mãos ----------------
  const uarm = [ball(0.064, jk, 0, -0.014, 0),
    loft([[-0.3, 0.046, 0.047], [-0.23, 0.05, 0.053], [-0.14, 0.057, 0.06], [-0.07, 0.063, 0.064], [-0.012, 0.066, 0.064]], jk, false, false),
    loft([[-0.1, 0.0635, 0.0652], [-0.07, 0.066, 0.067]], ac, false, false),
    ball(0.066, jd, 0, 0.003, 0, 1.03, 0.64, 1.05)];
  if (hi) uarm.push(rb(0.02, 0.06, 0.07, 0.008, jd, 0, -0.17, -0.052, 0, Math.PI / 2, 0));
  const farm = [ball(0.048, jk, 0, 0, 0),
    loft([[-0.235, 0.034, 0.036], [-0.17, 0.041, 0.044], [-0.08, 0.051, 0.054], [0, 0.047, 0.048]], jk, false, false),
    rb(0.07, 0.085, 0.036, 0.016, gear, 0, -0.012, 0.038),
    loft([[-0.256, 0.038, 0.041], [-0.222, 0.039, 0.042]], ac, true, true),
    loft([[-0.286, 0.028, 0.03], [-0.25, 0.031, 0.033]], sk, false, false),
    rb(0.064, 0.074, 0.042, 0.018, glove, 0, -0.312, 0), rb(0.06, 0.036, 0.056, 0.016, glove, 0, -0.354, -0.009),
    rb(0.022, 0.05, 0.024, 0.01, skd, 0, -0.318, -0.031, 0.38, 0, 0)];
  if (hi) farm.push(rb(0.056, 0.022, 0.03, 0.009, skd, 0, -0.368, -0.022), rb(0.05, 0.016, 0.03, 0.007, gear2, 0, -0.29, 0.022));

  // ---------------- pernas e botas ----------------
  const thigh = [loft([[-0.47, 0.063, 0.067], [-0.4, 0.069, 0.073], [-0.28, 0.083, 0.089], [-0.14, 0.096, 0.101], [-0.02, 0.095, 0.098], [0.04, 0.07, 0.076]], pn),
    rb(0.032, 0.125, 0.092, 0.012, pd, -0.086, -0.225, 0), rb(0.032, 0.125, 0.092, 0.012, pd, 0.086, -0.225, 0)];
  if (hi) thigh.push(rb(0.036, 0.028, 0.098, 0.01, ad, -0.09, -0.165, 0), rb(0.036, 0.028, 0.098, 0.01, ad, 0.09, -0.165, 0), loft([[-0.15, 0.0975, 0.1025], [-0.125, 0.098, 0.103]], '#25272d', false, false));
  const shin = [ball(0.06, pn, 0, 0, 0),
    loft([[-0.375, 0.049, 0.053], [-0.29, 0.058, 0.064, 0.006], [-0.17, 0.071, 0.077, 0.012], [-0.07, 0.067, 0.072, 0.004], [0, 0.063, 0.067]], pn, false, false),
    rb(0.092, 0.105, 0.042, 0.02, gear, 0, -0.022, -0.062), loft([[-0.062, 0.07, 0.075, 0.002], [-0.042, 0.07, 0.075, 0.002]], glove, false, false)];
  if (hi) shin.push(rb(0.05, 0.055, 0.016, 0.007, gear2, 0, -0.022, -0.086));
  // bota (origem no tornozelo; a sola fica a 9 cm abaixo)
  const foot = [loft([[-0.04, 0.056, 0.064], [0.03, 0.054, 0.058], [0.05, 0.057, 0.061]], boot),
    rb(0.112, 0.074, 0.18, 0.03, boot, 0, -0.038, -0.028), rb(0.108, 0.058, 0.11, 0.028, boot, 0, -0.046, -0.122),
    rb(0.122, 0.03, 0.272, 0.012, sole, 0, -0.075, -0.048)];
  if (hi) foot.push(rb(0.05, 0.012, 0.09, 0.005, ac, 0, 0.0, -0.088, 0.22, 0, 0), loft([[0.038, 0.06, 0.065], [0.056, 0.06, 0.065]], gear, false, false), rb(0.096, 0.02, 0.05, 0.008, tone(boot, 0.7), 0, -0.052, -0.17));

  const G = { head, torso, pelvis, vest, helmet, uarm, farm, thigh, shin, foot };
  for (const k in G) G[k] = merge(G[k]);
  return G;
}
