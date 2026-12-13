// Construtor de geometria para cidades: camadas "fachada" (janelas) e "liso", paredes com porta, telhados, props.
import * as THREE from 'three';

const _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Color();

export class Layer {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; this.n = 0; }

  quad(p0, p1, p2, p3, color, uvs, hint) {
    _a.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); _b.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]); _n.crossVectors(_a, _b).normalize();
    if (hint && _n.x * hint[0] + _n.y * hint[1] + _n.z * hint[2] < 0) { const t = p1; p1 = p3; p3 = t; _n.negate(); if (uvs) uvs = [uvs[0], uvs[1], uvs[6], uvs[7], uvs[4], uvs[5], uvs[2], uvs[3]]; }
    _c.set(color);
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
    _c.set(color);
    for (const p of [p0, p1, p2]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(_n.x, _n.y, _n.z); this.col.push(_c.r, _c.g, _c.b); this.uv.push((p[0] + p[2]) * 0.25, (p[1] + p[0] - p[2]) * 0.25); }
    this.idx.push(this.n, this.n + 1, this.n + 2); this.n += 3;
  }

  // faces alinhadas aos eixos (normal sign * eixo)
  fx(x, y0, y1, z0, z1, s, color, fac) {
    const u = fac ? [z1 / 7, y0 / 6.8, z0 / 7, y0 / 6.8, z0 / 7, y1 / 6.8, z1 / 7, y1 / 6.8] : null;
    if (s > 0) this.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], color, u);
    else this.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], color, u && [u[2], u[3], u[0], u[1], u[6], u[7], u[4], u[5]]);
  }
  fz(z, y0, y1, x0, x1, s, color, fac) {
    const u = fac ? [x0 / 7, y0 / 6.8, x1 / 7, y0 / 6.8, x1 / 7, y1 / 6.8, x0 / 7, y1 / 6.8] : null;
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

  mesh(material, shadows = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.n > 65000 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.castShadow = shadows; m.receiveShadow = shadows;
    return m;
  }
}

const T = 0.4, DH = 2.6, FLOOR_H = 3.4;
const rnd = (r, a, b) => a + r() * (b - a);

// Constrói um prédio oco (térreo acessível) com porta, telhado e colisores. side: 0=N(-z) 1=L(+x) 2=S(+z) 3=O(-x)
export function addBuilding(F, P, col, r, s) {
  const { x0, z0, x1, z1, gy, floors } = s;
  const H = floors * FLOOR_H + (s.roof === 'gable' ? 0 : 0), top = gy + H;
  const side = s.side, dw = s.doorW || 2.2;
  const alongX = side === 0 || side === 2;
  const len = alongX ? x1 - x0 : z1 - z0, dpos = (s.doorPos != null ? s.doorPos : rnd(r, 0.25, 0.75));
  const dc = (alongX ? x0 : z0) + Math.max(dw / 2 + 1.0, Math.min(len - dw / 2 - 1.0, len * dpos)), d0 = dc - dw / 2, d1 = dc + dw / 2;
  const wc = s.color, ic = s.inner || '#b8b4aa';
  const iy = gy + Math.min(H, FLOOR_H);
  const c = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
  // paredes (cada uma é uma faixa; porta recorta a parede do lado `side`)
  const wall = (ax, across, outSign, a0, a1, hasDoor) => {
    const segs = hasDoor ? [[a0, d0, 0], [d1, a1, 0]] : [[a0, a1, 0]];
    const inner = across + -outSign * T;
    for (const [s0, s1] of segs) {
      if (s1 - s0 < 0.05) continue;
      if (ax) { F.fz(across, gy, top, s0, s1, outSign, wc, true); P.fz(inner, gy, iy, s0, s1, -outSign, ic); P.fy(top, s0, s1, Math.min(across, inner), Math.max(across, inner), 1, wc); col.addBox(s0, Math.min(across, inner), s1, Math.max(across, inner), gy, top); }
      else { F.fx(across, gy, top, s0, s1, outSign, wc, true); P.fx(inner, gy, iy, s0, s1, -outSign, ic); P.fy(top, Math.min(across, inner), Math.max(across, inner), s0, s1, 1, wc); col.addBox(Math.min(across, inner), s0, Math.max(across, inner), s1, gy, top); }
    }
    if (hasDoor) {
      const lo = Math.min(across, inner), hi = Math.max(across, inner);
      if (ax) { F.fz(across, gy + DH, top, d0, d1, outSign, wc, true); P.fz(inner, gy + DH, iy, d0, d1, -outSign, ic); P.fy(gy + DH, d0, d1, lo, hi, -1, ic); P.fx(d0, gy, gy + DH, lo, hi, 1, ic); P.fx(d1, gy, gy + DH, lo, hi, -1, ic); col.addBox(d0, lo, d1, hi, gy + DH, top); }
      else { F.fx(across, gy + DH, top, d0, d1, outSign, wc, true); P.fx(inner, gy + DH, iy, d0, d1, -outSign, ic); P.fy(gy + DH, lo, hi, d0, d1, -1, ic); P.fz(d0, gy, gy + DH, lo, hi, 1, ic); P.fz(d1, gy, gy + DH, lo, hi, -1, ic); col.addBox(lo, d0, hi, d1, gy + DH, top); }
    }
  };
  wall(true, z0, -1, x0, x1, side === 0);
  wall(true, z1, 1, x0, x1, side === 2);
  wall(false, x1, 1, z0 + T, z1 - T, side === 1);
  wall(false, x0, -1, z0 + T, z1 - T, side === 3);
  // piso e teto interno
  P.fy(gy + 0.06, x0 + T, x1 - T, z0 + T, z1 - T, 1, s.floor || '#5d5a52');
  P.fy(iy, x0 + T, x1 - T, z0 + T, z1 - T, -1, '#cfcbc0');
  // volume do teto/andares superiores (para balas e para impedir passagem por cima)
  let rh = 0;
  if (s.roof === 'gable') {
    const wide = x1 - x0 >= z1 - z0, ov = 0.5; rh = Math.min(x1 - x0, z1 - z0) * 0.32;
    const ye = top - 0.1, yr = top + rh, rc = s.roofColor;
    if (wide) {
      const zc = c.z;
      P.quad([x0 - ov, ye, z0 - ov], [x1 + ov, ye, z0 - ov], [x1 + ov, yr, zc], [x0 - ov, yr, zc], rc, null, [0, 1, -1]);
      P.quad([x0 - ov, ye, z1 + ov], [x1 + ov, ye, z1 + ov], [x1 + ov, yr, zc], [x0 - ov, yr, zc], rc, null, [0, 1, 1]);
      P.tri([x0, top, z0], [x0, top, z1], [x0, yr, zc], wc, [-1, 0, 0]); P.tri([x1, top, z0], [x1, top, z1], [x1, yr, zc], wc, [1, 0, 0]);
    } else {
      const xc = c.x;
      P.quad([x0 - ov, ye, z0 - ov], [x0 - ov, ye, z1 + ov], [xc, yr, z1 + ov], [xc, yr, z0 - ov], rc, null, [-1, 1, 0]);
      P.quad([x1 + ov, ye, z0 - ov], [x1 + ov, ye, z1 + ov], [xc, yr, z1 + ov], [xc, yr, z0 - ov], rc, null, [1, 1, 0]);
      P.tri([x0, top, z0], [x1, top, z0], [xc, yr, z0], wc, [0, 0, -1]); P.tri([x0, top, z1], [x1, top, z1], [xc, yr, z1], wc, [0, 0, 1]);
    }
    P.fy(top, x0, x1, z0, z1, 1, '#3a3631');
  } else {
    P.fy(top, x0, x1, z0, z1, 1, s.roofColor || '#46464a');
    const pc = wc, pt = 0.35;
    P.box(x0, top, z0, x1, top + 0.5, z0 + pt, pc); P.box(x0, top, z1 - pt, x1, top + 0.5, z1, pc);
    P.box(x0, top, z0 + pt, x0 + pt, top + 0.5, z1 - pt, pc); P.box(x1 - pt, top, z0 + pt, x1, top + 0.5, z1 - pt, pc);
    if (floors > 1 && r() < 0.6) P.box(c.x - 1.5, top, c.z - 1.5, c.x + 1.5, top + 1.8, c.z + 1.5, '#6f6d68');
  }
  col.addBox(x0, z0, x1, z1, gy + FLOOR_H, top + rh + 0.5);
  // porta: pontos de acesso (fora/dentro) para a IA
  const out = 1.8, inn = T + 1.4;
  const door = alongX ? { cx: dc, cz: side === 0 ? z0 : z1, out: { x: dc, z: side === 0 ? z0 - out : z1 + out }, in: { x: dc, z: side === 0 ? z0 + inn : z1 - inn } }
    : { cx: side === 3 ? x0 : x1, cz: dc, out: { x: side === 3 ? x0 - out : x1 + out, z: dc }, in: { x: side === 3 ? x0 + inn : x1 - inn, z: dc } };
  // pontos de loot internos
  const loot = [], area = (x1 - x0) * (z1 - z0), nl = Math.min(5, 1 + Math.floor(area / 110));
  for (let i = 0; i < nl; i++) loot.push({ x: rnd(r, x0 + T + 1.3, x1 - T - 1.3), z: rnd(r, z0 + T + 1.3, z1 - T - 1.3) });
  // caixote interno (cobertura) em prédios grandes
  if (area > 180 && r() < 0.7) {
    const bx = rnd(r, x0 + 2.5, x1 - 2.5), bz = rnd(r, z0 + 2.5, z1 - 2.5);
    if (Math.hypot(bx - door.in.x, bz - door.in.z) > 3.2) { P.box(bx - 0.7, gy, bz - 0.7, bx + 0.7, gy + 1.2, bz + 0.7, '#7a5a38'); col.addBox(bx - 0.7, bz - 0.7, bx + 0.7, bz + 0.7, gy, gy + 1.2); }
  }
  return { x0, z0, x1, z1, gy, H, door, loot, side, name: s.name };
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
