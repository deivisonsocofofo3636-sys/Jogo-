// Navegação: índice das construções, ligação das estradas pelos fins de rua e caminho até um ponto
// (sair do cômodo, passar pela porta, contornar casas).
const CELL = 32;
const gk = (i, j) => (i + 4096) * 8192 + j + 4096;

export function indexBuildings(list) {
  const m = new Map();
  for (const b of list) for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++) for (let j = Math.floor(b.z0 / CELL); j <= Math.floor(b.z1 / CELL); j++) { const k = gk(i, j); (m.get(k) || m.set(k, []).get(k)).push(b); }
  return m;
}

// construção que contém (x,z), com as coordenadas locais da planta e o cômodo
export function locate(index, x, z) {
  const a = index.get(gk(Math.floor(x / CELL), Math.floor(z / CELL))); if (!a) return null;
  for (const b of a) {
    if (!(x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) continue;
    const p = b.plan; if (!p || !p.toL) return { b, u: 0, v: 0, room: null };
    const l = p.toL(x, z);
    return { b, u: l.u, v: l.v, room: l.v > p.Fd + 0.02 ? p.rooms.find((q) => l.u >= q.a && l.u <= q.b) || null : null };
  }
  return null;
}

// onde o segmento entra na caixa (0..1) ou null
function segBox(ax, az, bx, bz, x0, z0, x1, z1) {
  const dx = bx - ax, dz = bz - az; let t0 = 0, t1 = 1;
  if (Math.abs(dx) < 1e-9) { if (ax < x0 || ax > x1) return null; } else { let a = (x0 - ax) / dx, b = (x1 - ax) / dx; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
  if (Math.abs(dz) < 1e-9) { if (az < z0 || az > z1) return null; } else { let a = (z0 - az) / dz, b = (z1 - az) / dz; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
  return t0 <= t1 ? t0 : null;
}

// contorna a primeira casa no caminho pela melhor quina
function around(index, from, to) {
  const dx = to.x - from.x, dz = to.z - from.z, L = Math.hypot(dx, dz); if (L < 1.5) return to;
  const look = Math.min(L, 26), ex = from.x + (dx / L) * look, ez = from.z + (dz / L) * look, P = 0.35;
  let hit = null, ht = 2;
  const i0 = Math.floor((Math.min(from.x, ex) - 1) / CELL), i1 = Math.floor((Math.max(from.x, ex) + 1) / CELL), j0 = Math.floor((Math.min(from.z, ez) - 1) / CELL), j1 = Math.floor((Math.max(from.z, ez) + 1) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const b of index.get(gk(i, j)) || []) { const t = segBox(from.x, from.z, ex, ez, b.x0 - P, b.z0 - P, b.x1 + P, b.z1 + P); if (t !== null && t < ht) { ht = t; hit = b; } }
  if (!hit) return to;
  // colado na parede: primeiro se afasta dela, senão nenhuma quina fica "visível"
  if (from.x > hit.x0 - P && from.x < hit.x1 + P && from.z > hit.z0 - P && from.z < hit.z1 + P) {
    const d = [from.x - hit.x0, hit.x1 - from.x, from.z - hit.z0, hit.z1 - from.z], k = d.indexOf(Math.min(...d));
    return k === 0 ? { x: hit.x0 - 1.3, z: from.z } : k === 1 ? { x: hit.x1 + 1.3, z: from.z } : k === 2 ? { x: from.x, z: hit.z0 - 1.3 } : { x: from.x, z: hit.z1 + 1.3 };
  }
  const m = 1.1, x0 = hit.x0 - P, z0 = hit.z0 - P, x1 = hit.x1 + P, z1 = hit.z1 + P;
  let best = null, bc = 1e9;
  for (const [x, z] of [[hit.x0 - m, hit.z0 - m], [hit.x1 + m, hit.z0 - m], [hit.x1 + m, hit.z1 + m], [hit.x0 - m, hit.z1 + m]]) {
    const d = Math.hypot(x - from.x, z - from.z);
    if (d < 0.8 || segBox(from.x, from.z, x, z, x0, z0, x1, z1) !== null) continue;
    const c = d + Math.hypot(to.x - x, to.z - z) + (segBox(x, z, to.x, to.z, x0, z0, x1, z1) !== null ? 7 : 0);
    if (c < bc) { bc = c; best = { x, z }; }
  }
  return best || to;
}

const W = (p, u, v) => { const [x, z] = p.toW(u, v); return { x, z }; };

// caminho dentro da mesma construção
function inside(A, B, to) {
  const p = A.b.plan, du = p.du, ra = A.room, rb = B.room;
  if (!p.rooms.length) { // galpão: corredor central e faixa livre na frente
    if (Math.abs(A.u - B.u) < 1.3) return to;
    return A.v > 2 ? W(p, Math.abs(A.u - du) < 1.3 ? du : A.u, 1.5) : W(p, B.u, 1.5);
  }
  const Fd = p.Fd, hall = Fd - 0.68;
  if (ra) {
    if (rb === ra) return to;
    return Math.abs(A.u - ra.doorU) > 0.22 ? W(p, ra.doorU, Fd + 0.95) : W(p, ra.doorU, hall);
  }
  if (rb) { // entrar no cômodo: corredor, depois a porta
    if (Math.abs(A.u - rb.doorU) < 0.22 && A.v > Fd - 1.25) return W(p, rb.doorU, Fd + 0.95);
    if (A.v > Fd - 1.25) return W(p, rb.doorU, hall);
    return Math.abs(A.u - du) > 0.6 ? W(p, du, A.v) : W(p, du, hall);
  }
  const ha = A.v > Fd - 1.25, hb = B.v > Fd - 1.25;
  if (ha === hb) return to;
  if (ha) return Math.abs(A.u - du) > 0.45 ? W(p, du, hall) : to;
  return Math.abs(A.u - du) > 0.6 ? W(p, du, A.v) : W(p, du, hall);
}

// sair da construção pela porta da frente
function exit(A) {
  const b = A.b, p = b.plan, du = p.du;
  if (A.v < 0.7 && Math.abs(A.u - du) < 0.6) return b.door.out;
  if (A.room) return inside(A, { u: du, v: 0.9, room: null }, W(p, du, 0.9));
  const front = W(p, du, 0.5);
  if (!p.rooms.length) return inside(A, { u: du, v: 0.6, room: null }, front);
  if (Math.abs(A.u - du) <= 0.45) return front;
  return A.v > p.Fd - 1.25 ? W(p, du, p.Fd - 0.68) : W(p, du, Math.max(0.6, A.v));
}

export function navStep(index, from, to) {
  const A = locate(index, from.x, from.z), B = locate(index, to.x, to.z);
  if (!A && !B) return around(index, from, to);
  if (A && B && A.b === B.b) return inside(A, B, to);
  if (A) return exit(A);
  const b = B.b, p = b.plan, l = p.toL(from.x, from.z);
  if (Math.abs(l.u - p.du) < 0.55 && l.v < 0.3 && l.v > -3) return W(p, p.du, 0.9); // já de frente para a porta: entra
  return around(index, from, b.door.out);
}

// estrada entre duas localidades: curva suave do fim de uma rua ao fim de outra
export function gateLink(A, B) {
  const gate = (s, t) => {
    const dx = t.def.x - s.def.x, dz = t.def.z - s.def.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    let best = null, bs = 0.25;
    // só portais com o caminho à frente livre de casas
    const clear = (g) => !s.buildings.some((q) => segBox(g.x, g.z, g.x + g.dx * 40, g.z + g.dz * 40, q.x0 - 5, q.z0 - 5, q.x1 + 5, q.z1 + 5) !== null);
    for (const g of s.gates) { if (!clear(g)) continue; const sc = g.dx * ux + g.dz * uz + ((g.x - s.def.x) * ux + (g.z - s.def.z) * uz) / s.def.r * 0.25; if (sc > bs) { bs = sc; best = g; } }
    return best || { x: s.def.x + ux * s.def.r, z: s.def.z + uz * s.def.r, dx: ux, dz: uz };
  };
  const a = gate(A, B), b = gate(B, A), L = Math.hypot(b.x - a.x, b.z - a.z), k = Math.min(80, L * 0.3), nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
  const p1x = a.x + a.dx * k, p1z = a.z + a.dz * k, p2x = b.x + b.dx * k, p2z = b.z + b.dz * k, n = Math.max(6, Math.ceil(L / 12)), amp = 8 + (L % 13), ph = L * 0.01, pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = 1 - t, wob = Math.sin(t * Math.PI * 3 + ph) * amp * Math.sin(t * Math.PI) ** 2;
    pts.push([s * s * s * a.x + 3 * s * s * t * p1x + 3 * s * t * t * p2x + t * t * t * b.x + nx * wob, s * s * s * a.z + 3 * s * s * t * p1z + 3 * s * t * t * p2z + t * t * t * b.z + nz * wob]);
  }
  return pts;
}
