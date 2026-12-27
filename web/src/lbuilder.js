// Construtor de geometria para cidades: camadas "fachada" (janelas) e "liso", paredes com porta, telhados, props.
import * as THREE from 'three';

const _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Color();

// cor (texto ou número) convertida uma vez só: montar o mapa chama isso dezenas de milhares de vezes
const _cols = new Map();
function setColor(c) {
  if (typeof c === 'object') return _c.copy(c);
  let v = _cols.get(c); if (!v) _cols.set(c, (v = new THREE.Color(c)));
  return _c.copy(v);
}

// sombreamento assado dos interiores (materiais sem luz): teto/faces laterais um pouco mais escuros
const shadeOf = (n) => (n.y > 0.5 ? 1 : n.y < -0.5 ? 0.62 : Math.abs(n.x) > 0.5 ? 0.7 : 0.86);

export class Layer {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; this.n = 0; this.uo = 0; this.us = 1 / 7; this.vo = 0; this.shade = false; }

  quad(p0, p1, p2, p3, color, uvs, hint) {
    _a.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); _b.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]); _n.crossVectors(_a, _b).normalize();
    if (hint && _n.x * hint[0] + _n.y * hint[1] + _n.z * hint[2] < 0) { const t = p1; p1 = p3; p3 = t; _n.negate(); if (uvs) uvs = [uvs[0], uvs[1], uvs[6], uvs[7], uvs[4], uvs[5], uvs[2], uvs[3]]; }
    setColor(color); if (this.shade) _c.multiplyScalar(shadeOf(_n));
    const P = [p0, p1, p2, p3];
    for (let i = 0; i < 4; i++) {
      const p = P[i];
      this.pos.push(p[0], p[1], p[2]); this.nor.push(_n.x, _n.y, _n.z); this.col.push(_c.r, _c.g, _c.b);
      if (uvs) this.uv.push(uvs[i * 2], uvs[i * 2 + 1]); else this.uv.push((p[0] + p[2]) * 0.25, (p[1] + p[0] - p[2]) * 0.25);
    }
    this.idx.push(this.n, this.n + 1, this.n + 2, this.n, this.n + 2, this.n + 3); this.n += 4;
  }

  tri(p0, p1, p2, color, hint) {
    _a.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); _b.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]); _n.crossVectors(_a, _b).normalize();
    if (hint && _n.x * hint[0] + _n.y * hint[1] + _n.z * hint[2] < 0) { const t = p1; p1 = p2; p2 = t; _n.negate(); }
    setColor(color); if (this.shade) _c.multiplyScalar(shadeOf(_n));
    for (const p of [p0, p1, p2]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(_n.x, _n.y, _n.z); this.col.push(_c.r, _c.g, _c.b); this.uv.push((p[0] + p[2]) * 0.25, (p[1] + p[0] - p[2]) * 0.25); }
    this.idx.push(this.n, this.n + 1, this.n + 2); this.n += 3;
  }

  // faces alinhadas aos eixos (normal sign * eixo). UV da fachada: relativo à origem da parede (uo/us) e ao piso (vo)
  fx(x, y0, y1, z0, z1, s, color, fac) {
    const U = (z) => (z - this.uo) * this.us, V = (y) => (y - this.vo) / 6.8;
    const u = fac ? [U(z1), V(y0), U(z0), V(y0), U(z0), V(y1), U(z1), V(y1)] : null;
    if (s > 0) this.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], color, u);
    else this.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], color, u && [u[2], u[3], u[0], u[1], u[6], u[7], u[4], u[5]]);
  }
  fz(z, y0, y1, x0, x1, s, color, fac) {
    const U = (x) => (x - this.uo) * this.us, V = (y) => (y - this.vo) / 6.8;
    const u = fac ? [U(x0), V(y0), U(x1), V(y0), U(x1), V(y1), U(x0), V(y1)] : null;
    if (s > 0) this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], color, u);
    else this.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], color, u && [u[2], u[3], u[0], u[1], u[6], u[7], u[4], u[5]]);
  }
  fy(y, x0, x1, z0, z1, s, color) {
    if (s > 0) this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], color);
    else this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], color);
  }

  // caixa lisa (sem fundo)
  box(x0, y0, z0, x1, y1, z1, color) {
    this.fx(x0, y0, y1, z0, z1, -1, color); this.fx(x1, y0, y1, z0, z1, 1, color);
    this.fz(z0, y0, y1, x0, x1, -1, color); this.fz(z1, y0, y1, x0, x1, 1, color); this.fy(y1, x0, x1, z0, z1, 1, color);
  }

  cylinder(cx, cz, r, y0, y1, seg, color) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      this.quad([cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r], [cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r], [cx + Math.cos(a1) * r, y1, cz + Math.sin(a1) * r], [cx + Math.cos(a0) * r, y1, cz + Math.sin(a0) * r], color, null, [Math.cos(am), 0, Math.sin(am)]);
      this.tri([cx, y1, cz], [cx + Math.cos(a0) * r, y1, cz + Math.sin(a0) * r], [cx + Math.cos(a1) * r, y1, cz + Math.sin(a1) * r], color, [0, 1, 0]);
    }
  }

  // Formatos compactos (memória de celular simples): cor em 16 bits, normal em 8 bits.
  // lean = materiais sem luz e sem textura (interiores): só posição e cor, com a posição quantizada em 16 bits.
  mesh(material, shadows = true, lean = false) {
    const g = new THREE.BufferGeometry(), nv = this.n;
    const col = new Uint16Array(nv * 3); for (let i = 0; i < col.length; i++) col[i] = Math.min(1, this.col[i]) * 65535 + 0.5;
    g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    // posição em 16 bits (metade da memória). Com luz a escala é igual nos três eixos, para não distorcer as normais.
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], p = this.pos;
    for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; }
    const mid = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
    let half = [0, 1, 2].map((k) => Math.max(0.001, (hi[k] - lo[k]) / 2));
    if (!lean) half = half.map(() => Math.max(...half));
    const q = new Int16Array(nv * 3); for (let i = 0; i < p.length; i++) { const k = i % 3; q[i] = Math.round(((p[i] - mid[k]) / half[k]) * 32767); }
    g.setAttribute('position', new THREE.BufferAttribute(q, 3, true));
    if (!lean) {
      const nr = new Int8Array(nv * 4); for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) nr[i * 4 + k] = Math.round(this.nor[i * 3 + k] * 127);
      g.setAttribute('normal', new THREE.BufferAttribute(nr, 4, true));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    }
    g.setIndex(nv > 65000 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.castShadow = shadows; m.receiveShadow = shadows;
    m.position.set(...mid); m.scale.set(...half); m.updateMatrix();
    return m;
  }
}

export const T = 0.4, DH = 2.6, FLOOR_H = 3.4, LINTEL = 2.95;
const rnd = (r, a, b) => a + r() * (b - a);

// Constrói o exterior de um prédio oco (térreo acessível): paredes com porta, telhado, molduras e detalhes. side: 0=N(-z) 1=L(+x) 2=S(+z) 3=O(-x)
// s.color = cor da parede (partes lisas), s.tint = multiplicador da textura de fachada, s.trim = molduras, s.RL = camada do telhado.
// O interior (cômodos, móveis, piso, forro e faces internas) é montado por interiors.js.
export function addBuilding(F, P, col, r, s) {
  const { x0, z0, x1, z1, gy, floors } = s;
  const H = floors * FLOOR_H, top = gy + H, RL = s.RL || P;
  const side = s.side, dw = s.doorW || 2.2;
  const alongX = side === 0 || side === 2;
  const len = alongX ? x1 - x0 : z1 - z0, dpos = (s.doorPos != null ? s.doorPos : rnd(r, 0.25, 0.75));
  const dc = (alongX ? x0 : z0) + Math.max(dw / 2 + 1.0, Math.min(len - dw / 2 - 1.0, len * dpos)), d0 = dc - dw / 2, d1 = dc + dw / 2;
  const wc = s.color, fc = s.tint || '#ffffff', trim = s.trim || '#fff4e4', dark = s.plinth || '#6b5846', jamb = '#e9e2d4';
  const c = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
  F.vo = gy;
  const wall = (ax, across, outSign, a0, a1, hasDoor) => {
    const segs = hasDoor ? [[a0, d0, 0], [d1, a1, 0]] : [[a0, a1, 0]];
    const inner = across + -outSign * T, wl = a1 - a0;
    F.uo = a0; F.us = Math.max(1, Math.round(wl / 7)) / wl; // nº inteiro de repetições por parede
    for (const [s0, s1] of segs) {
      if (s1 - s0 < 0.05) continue;
      if (ax) { F.fz(across, gy, top, s0, s1, outSign, fc, true); P.fy(top, s0, s1, Math.min(across, inner), Math.max(across, inner), 1, wc); col.addBox(s0, Math.min(across, inner), s1, Math.max(across, inner), gy, top); }
      else { F.fx(across, gy, top, s0, s1, outSign, fc, true); P.fy(top, Math.min(across, inner), Math.max(across, inner), s0, s1, 1, wc); col.addBox(Math.min(across, inner), s0, Math.max(across, inner), s1, gy, top); }
    }
    if (hasDoor) {
      const lo = Math.min(across, inner), hi = Math.max(across, inner);
      // o colisor da verga fica um pouco acima do vão visível para dar para pular passando pela porta
      if (ax) { F.fz(across, gy + DH, top, d0, d1, outSign, fc, true); P.fy(gy + DH, d0, d1, lo, hi, -1, jamb); P.fx(d0, gy, gy + DH, lo, hi, 1, jamb); P.fx(d1, gy, gy + DH, lo, hi, -1, jamb); col.addBox(d0, lo, d1, hi, gy + LINTEL, top); }
      else { F.fx(across, gy + DH, top, d0, d1, outSign, fc, true); P.fy(gy + DH, lo, hi, d0, d1, -1, jamb); P.fz(d0, gy, gy + DH, lo, hi, 1, jamb); P.fz(d1, gy, gy + DH, lo, hi, -1, jamb); col.addBox(lo, d0, hi, d1, gy + LINTEL, top); }
    }
  };
  wall(true, z0, -1, x0, x1, side === 0);
  wall(true, z1, 1, x0, x1, side === 2);
  wall(false, x1, 1, z0 + T, z1 - T, side === 1);
  wall(false, x0, -1, z0 + T, z1 - T, side === 3);
  // molduras externas: rodapé, cornija e quinas
  const ring = (p, y0, y1, color) => {
    P.box(x0 - p, y0, z0 - p, x1 + p, y1, z0, color); P.box(x0 - p, y0, z1, x1 + p, y1, z1 + p, color);
    P.box(x0 - p, y0, z0, x0, y1, z1, color); P.box(x1, y0, z0, x1 + p, y1, z1, color);
  };
  ring(0.1, gy, gy + 0.55, dark);
  ring(0.16, top - 0.3, top + 0.05, trim);
  if (floors > 1) for (let f = 1; f < floors; f++) ring(0.05, gy + f * FLOOR_H - 0.1, gy + f * FLOOR_H + 0.1, trim);
  for (const [qx, qz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) P.box(qx - 0.18, gy, qz - 0.18, qx + 0.18, top, qz + 0.18, trim);
  // moldura da porta
  const fr = (u0, u1, v0, v1, y0, y1, color) => { // coordenadas locais da porta: u ao longo da parede, v para fora
    const A = side === 0 ? [u0, z0 - v1, u1, z0 - v0] : side === 2 ? [u0, z1 + v0, u1, z1 + v1] : side === 1 ? [x1 + v0, u0, x1 + v1, u1] : [x0 - v1, u0, x0 - v0, u1];
    const bx0 = Math.min(A[0], A[2]), bx1 = Math.max(A[0], A[2]), bz0 = Math.min(A[1], A[3]), bz1 = Math.max(A[1], A[3]);
    P.box(bx0, y0, bz0, bx1, y1, bz1, color);
  };
  fr(d0 - 0.22, d0, 0, 0.14, gy, gy + DH + 0.2, s.doorColor || trim); fr(d1, d1 + 0.22, 0, 0.14, gy, gy + DH + 0.2, s.doorColor || trim); fr(d0 - 0.22, d1 + 0.22, 0, 0.14, gy + DH, gy + DH + 0.22, s.doorColor || trim);
  // varanda (casas térreas)
  if (s.porch && floors === 1) {
    const pw = dw + 2.6, pd = 2.0, pu0 = dc - pw / 2, pu1 = dc + pw / 2;
    fr(pu0, pu1, 0, pd, gy, gy + 0.1, '#d9d0c0');
    fr(pu0, pu1, 0, pd + 0.2, gy + 2.85, gy + 3.1, s.roofColor || trim);
    for (const u of [pu0 + 0.12, pu1 - 0.12]) fr(u - 0.1, u + 0.1, pd - 0.2, pd, gy + 0.1, gy + 2.85, trim);
  }
  // arbustos ao lado da porta
  if (s.bush) for (const sg of [-1, 1]) {
    const u = dc + sg * (dw / 2 + 1.6), v = 0.9, bx = side === 0 ? u : side === 2 ? u : side === 1 ? x1 + v : x0 - v, bz = side === 0 ? z0 - v : side === 2 ? z1 + v : u;
    P.cylinder(bx, bz, 0.55, gy, gy + 0.8, 7, '#2fa23a'); P.cylinder(bx, bz, 0.34, gy + 0.8, gy + 1.15, 7, '#52c24a');
  }
  let rh = 0;
  const kind = s.roof || 'flat';
  if (kind === 'gable' || kind === 'hip') {
    const wide = x1 - x0 >= z1 - z0, ov = 0.55; rh = Math.min(x1 - x0, z1 - z0) * (kind === 'hip' ? 0.26 : 0.32);
    const ye = top - 0.1, yr = top + rh, rc = s.roofColor;
    if (kind === 'hip') hipRoof(RL, x0, z0, x1, z1, ye, yr, ov, rc);
    else if (wide) {
      const zc = c.z;
      RL.quad([x0 - ov, ye, z0 - ov], [x1 + ov, ye, z0 - ov], [x1 + ov, yr, zc], [x0 - ov, yr, zc], rc, null, [0, 1, -1]);
      RL.quad([x0 - ov, ye, z1 + ov], [x1 + ov, ye, z1 + ov], [x1 + ov, yr, zc], [x0 - ov, yr, zc], rc, null, [0, 1, 1]);
      P.tri([x0, top, z0], [x0, top, z1], [x0, yr, zc], wc, [-1, 0, 0]); P.tri([x1, top, z0], [x1, top, z1], [x1, yr, zc], wc, [1, 0, 0]);
      P.box(x0 - ov, yr - 0.08, zc - 0.14, x1 + ov, yr + 0.12, zc + 0.14, trim);
    } else {
      const xc = c.x;
      RL.quad([x0 - ov, ye, z0 - ov], [x0 - ov, ye, z1 + ov], [xc, yr, z1 + ov], [xc, yr, z0 - ov], rc, null, [-1, 1, 0]);
      RL.quad([x1 + ov, ye, z0 - ov], [x1 + ov, ye, z1 + ov], [xc, yr, z1 + ov], [xc, yr, z0 - ov], rc, null, [1, 1, 0]);
      P.tri([x0, top, z0], [x1, top, z0], [xc, yr, z0], wc, [0, 0, -1]); P.tri([x0, top, z1], [x1, top, z1], [xc, yr, z1], wc, [0, 0, 1]);
      P.box(xc - 0.14, yr - 0.08, z0 - ov, xc + 0.14, yr + 0.12, z1 + ov, trim);
    }
    P.fy(top, x0, x1, z0, z1, 1, '#3a3631');
    if (s.chimney) { const cx = wide ? x0 + (x1 - x0) * 0.28 : c.x, cz = wide ? c.z : z0 + (z1 - z0) * 0.28; P.box(cx - 0.4, top - 0.2, cz - 0.4, cx + 0.4, yr + 0.9, cz + 0.4, '#b5533a'); P.box(cx - 0.5, yr + 0.9, cz - 0.5, cx + 0.5, yr + 1.05, cz + 0.5, '#6d6d70'); }
  } else if (kind === 'shed') {
    const rise = Math.min(x1 - x0, z1 - z0) * 0.26, ov = 0.5, ye = top - 0.1;
    rh = rise;
    if (alongX) { // porta em z0 (side 0) ou z1 (side 2): lado alto fica oposto à porta
      const hz = side === 0 ? z1 : z0, lz = side === 0 ? z0 : z1, sg = side === 0 ? 1 : -1;
      RL.quad([x0 - ov, ye, lz - sg * ov], [x1 + ov, ye, lz - sg * ov], [x1 + ov, top + rise, hz + sg * ov], [x0 - ov, top + rise, hz + sg * ov], s.roofColor, null, [0, 1, -sg * 0.3]);
      P.tri([x0, top, lz], [x0, top, hz], [x0, top + rise, hz], wc, [-1, 0, 0]); P.tri([x1, top, lz], [x1, top, hz], [x1, top + rise, hz], wc, [1, 0, 0]);
      P.fz(hz, top, top + rise, x0, x1, sg, wc);
    } else {
      const hx = side === 3 ? x1 : x0, lx = side === 3 ? x0 : x1, sg = side === 3 ? 1 : -1;
      RL.quad([lx - sg * ov, ye, z0 - ov], [lx - sg * ov, ye, z1 + ov], [hx + sg * ov, top + rise, z1 + ov], [hx + sg * ov, top + rise, z0 - ov], s.roofColor, null, [-sg * 0.3, 1, 0]);
      P.tri([lx, top, z0], [hx, top, z0], [hx, top + rise, z0], wc, [0, 0, -1]); P.tri([lx, top, z1], [hx, top, z1], [hx, top + rise, z1], wc, [0, 0, 1]);
      P.fx(hx, top, top + rise, z0, z1, sg, wc);
    }
    P.fy(top, x0, x1, z0, z1, 1, '#3a3631');
  } else { // laje plana com platibanda, caixa d'água, antenas, ar-condicionado
    P.fy(top, x0, x1, z0, z1, 1, s.roofColor || '#8a8d92');
    const pt = 0.35;
    P.box(x0, top, z0, x1, top + 0.55, z0 + pt, trim); P.box(x0, top, z1 - pt, x1, top + 0.55, z1, trim);
    P.box(x0, top, z0 + pt, x0 + pt, top + 0.55, z1 - pt, trim); P.box(x1 - pt, top, z0 + pt, x1, top + 0.55, z1 - pt, trim);
    if (floors > 1 && r() < 0.6) P.box(c.x - 1.5, top, c.z - 1.5, c.x + 1.5, top + 1.9, c.z + 1.5, trim);
    if (s.tank !== false && r() < 0.65) addTank(P, x1 - 2.2, top, z0 + 2.2);
    if (r() < 0.5) P.box(x0 + 1.4, top, z1 - 2.4, x0 + 2.4, top + 0.75, z1 - 1.4, '#c9ced4');
    if (r() < 0.4) { P.box(x0 + 2.8, top, z0 + 2.8, x0 + 2.9, top + 3.4, z0 + 2.9, '#4a4f55'); P.box(x0 + 2.2, top + 2.6, z0 + 2.84, x0 + 3.5, top + 2.7, z0 + 2.9, '#4a4f55'); }
    if (floors >= 6) { P.box(x0 + 2.5, top, z0 + 2.5, x1 - 2.5, top + 2.2, z1 - 2.5, wc); P.box(x0 + 2.4, top + 2.2, z0 + 2.4, x1 - 2.4, top + 2.45, z1 - 2.4, trim); P.box(c.x - 0.1, top + 2.45, c.z - 0.1, c.x + 0.1, top + 8, c.z + 0.1, '#d23b3b'); }
  }
  col.addBox(x0, z0, x1, z1, gy + FLOOR_H, top + rh + 0.5);
  const out = 1.8, inn = T + 1.4;
  const door = alongX ? { cx: dc, cz: side === 0 ? z0 : z1, out: { x: dc, z: side === 0 ? z0 - out : z1 + out }, in: { x: dc, z: side === 0 ? z0 + inn : z1 - inn } }
    : { cx: side === 3 ? x0 : x1, cz: dc, out: { x: side === 3 ? x0 - out : x1 + out, z: dc }, in: { x: side === 3 ? x0 + inn : x1 - inn, z: dc } };
  return { x0, z0, x1, z1, gy, H, door, side, name: s.name, floors, dc, dw, roofY: top + rh };
}

function hipRoof(L, x0, z0, x1, z1, ye, yr, ov, color) {
  const wide = x1 - x0 >= z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hd = Math.min(x1 - x0, z1 - z0) / 2;
  const X0 = x0 - ov, X1 = x1 + ov, Z0 = z0 - ov, Z1 = z1 + ov;
  if (wide) {
    const xa = Math.min(cx, x0 + hd), xb = Math.max(cx, x1 - hd);
    L.quad([X0, ye, Z0], [X1, ye, Z0], [xb, yr, cz], [xa, yr, cz], color, null, [0, 1, -1]); L.quad([X0, ye, Z1], [X1, ye, Z1], [xb, yr, cz], [xa, yr, cz], color, null, [0, 1, 1]);
    L.tri([X0, ye, Z0], [X0, ye, Z1], [xa, yr, cz], color, [-1, 1, 0]); L.tri([X1, ye, Z0], [X1, ye, Z1], [xb, yr, cz], color, [1, 1, 0]);
  } else {
    const za = Math.min(cz, z0 + hd), zb = Math.max(cz, z1 - hd);
    L.quad([X0, ye, Z0], [X0, ye, Z1], [cx, yr, zb], [cx, yr, za], color, null, [-1, 1, 0]); L.quad([X1, ye, Z0], [X1, ye, Z1], [cx, yr, zb], [cx, yr, za], color, null, [1, 1, 0]);
    L.tri([X0, ye, Z0], [X1, ye, Z0], [cx, yr, za], color, [0, 1, -1]); L.tri([X0, ye, Z1], [X1, ye, Z1], [cx, yr, zb], color, [0, 1, 1]);
  }
}

// caixa d'água (azul) sobre a laje
export function addTank(P, x, y, z) {
  P.box(x - 0.7, y, z - 0.7, x + 0.7, y + 0.35, z + 0.7, '#9aa0a8');
  P.cylinder(x, z, 0.85, y + 0.35, y + 1.7, 10, '#2f9be0'); P.cylinder(x, z, 0.5, y + 1.7, y + 1.85, 10, '#1d6fb0');
}

// cerca baixa colorida (sem colisão): segmento de (x,z) a (x2,z2)
export function addFence(P, x, z, x2, z2, gy, color) {
  const dx = x2 - x, dz = z2 - z, n = Math.max(1, Math.round(Math.hypot(dx, dz) / 1.4));
  for (let i = 0; i <= n; i++) { const px = x + (dx * i) / n, pz = z + (dz * i) / n; P.box(px - 0.07, gy, pz - 0.07, px + 0.07, gy + 0.95, pz + 0.07, color); }
  P.box(Math.min(x, x2) - 0.05, gy + 0.55, Math.min(z, z2) - 0.05, Math.max(x, x2) + 0.05, gy + 0.68, Math.max(z, z2) + 0.05, color);
}

export function addCar(P, col, x, z, gy, alongX, color) {
  const L = 2.1, W = 0.95, ex = alongX ? L : W, ez = alongX ? W : L;
  P.box(x - ex, gy + 0.3, z - ez, x + ex, gy + 0.95, z + ez, color);
  const cl = alongX ? [x - 1.0, z - 0.85, x + 1.1, z + 0.85] : [x - 0.85, z - 1.0, x + 0.85, z + 1.1];
  P.box(cl[0], gy + 0.95, cl[1], cl[2], gy + 1.5, cl[3], '#2b3640');
  P.box(x - ex + 0.1, gy + 0.05, z - ez + 0.1, x + ex - 0.1, gy + 0.32, z + ez - 0.1, '#161616');
  col.addBox(x - ex, z - ez, x + ex, z + ez, gy, gy + 1.5);
}

export function addCrate(P, col, x, z, gy, w, h, d, color) {
  P.box(x - w / 2, gy, z - d / 2, x + w / 2, gy + h, z + d / 2, color); col.addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2, gy, gy + h);
}

export function addLamp(P, col, x, z, gy) {
  P.box(x - 0.08, gy, z - 0.08, x + 0.08, gy + 5.5, z + 0.08, '#2f3234'); P.box(x - 0.1, gy + 5.4, z - 0.5, x + 0.1, gy + 5.55, z + 0.1, '#2f3234');
  col.addCircle(x, z, 0.18, gy, gy + 5.5);
}
