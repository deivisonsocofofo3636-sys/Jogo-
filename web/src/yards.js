// Lotes: muros ou cercas com portão, caminho até a porta, gramado, canteiros, árvores e quintal.
// Coordenadas do lote: u = ao longo da rua, v = da calçada para os fundos.
const WALLS = ['#f1ede2', '#e9d6b4', '#d9906a', '#cfd8dc', '#f3e3a8', '#c9b49a'];
const FENCE = ['#8a5a34', '#a8744a', '#6e4527'];
const FLOWERS = ['#ff3d5a', '#ff8fb1', '#ffd23a', '#ffffff', '#a86bff', '#ff8a1a'];
const pick = (r, a) => a[Math.floor(r() * a.length)];

export function lotFrame(lot) {
  const { x0, z0, x1, z1, front } = lot, alongX = front === 0 || front === 2;
  const LW = alongX ? x1 - x0 : z1 - z0, LD = alongX ? z1 - z0 : x1 - x0;
  const toW = (u, v) => (front === 0 ? [x0 + u, z0 + v] : front === 2 ? [x0 + u, z1 - v] : front === 1 ? [x1 - v, z0 + u] : [x0 + v, z0 + u]);
  const toL = (x, z) => (front === 0 ? [x - x0, z - z0] : front === 2 ? [x - x0, z1 - z] : front === 1 ? [z - z0, x1 - x] : [z - z0, x - x0]);
  const rect = (u0, v0, u1, v1) => { const a = toW(u0, v0), c = toW(u1, v1); return { x0: Math.min(a[0], c[0]), z0: Math.min(a[1], c[1]), x1: Math.max(a[0], c[0]), z1: Math.max(a[1], c[1]) }; };
  return { LW, LD, toW, toL, rect };
}

// ctx: { col, r, gy, D (camada de detalhes), trees, noGrass, edges (muros já feitos), kind: 'town' | 'village' | 'city' }
export function yardTools(ctx, lot) {
  const { col, gy, r } = ctx, F = lotFrame(lot);
  const p = F.toW(F.LW / 2, F.LD / 2), D = ctx.detail.at(p[0], p[1]);
  const box = (u0, v0, u1, v1, y0, y1, color) => { const q = F.rect(u0, v0, u1, v1); D.box(q.x0, gy + y0, q.z0, q.x1, gy + y1, q.z1, color); };
  const solid = (u0, v0, u1, v1, h, y0 = 0) => { const q = F.rect(u0, v0, u1, v1); col.addBox(q.x0, q.z0, q.x1, q.z1, gy + y0, gy + h); };
  const flat = (u0, v0, u1, v1, y, color) => { if (u1 - u0 < 0.05 || v1 - v0 < 0.05) return; const q = F.rect(u0, v0, u1, v1); D.fy(gy + y, q.x0, q.x1, q.z0, q.z1, 1, color); };
  const cyl = (u, v, rad, y0, y1, seg, color) => { const q = F.toW(u, v); D.cylinder(q[0], q[1], rad, gy + y0, gy + y1, seg, color); };
  const tree = (u, v, type, sc) => { const q = F.toW(u, v); ctx.trees.push({ x: q[0], z: q[1], y: gy, type, sc }); };
  const bush = (u, v, k = 1) => { cyl(u, v, 0.42 * k, 0, 0.55 * k, 7, '#2f9a3c'); cyl(u, v, 0.26 * k, 0.55 * k, 0.85 * k, 6, '#52c24a'); };
  const flowerBed = (u0, v0, u1, v1) => {
    if (u1 - u0 < 0.6) return;
    box(u0, v0, u1, v1, 0, 0.14, '#7a4a2a');
    for (let u = u0 + 0.2; u < u1 - 0.1; u += 0.42) { const v = v0 + (v1 - v0) * (0.3 + r() * 0.4); box(u - 0.04, v - 0.04, u + 0.04, v + 0.04, 0.14, 0.34, '#3f8f34'); box(u - 0.1, v - 0.1, u + 0.1, v + 0.1, 0.3, 0.42, pick(r, FLOWERS)); }
  };
  const bench = (u, v, along) => { // along: comprido ao longo de u (true) ou v
    const w = along ? 0.9 : 0.25, d = along ? 0.25 : 0.9;
    box(u - w, v - d, u + w, v + d, 0.4, 0.5, '#a8744a'); box(u - w + 0.08, v - d + 0.05, u - w + 0.18, v + d - 0.05, 0, 0.4, '#3a3f45'); box(u + w - 0.18, v - d + 0.05, u + w - 0.08, v + d - 0.05, 0, 0.4, '#3a3f45');
    if (along) box(u - w, v + d - 0.08, u + w, v + d, 0.55, 0.95, '#a8744a'); else box(u + w - 0.08, v - d, u + w, v + d, 0.55, 0.95, '#a8744a');
    solid(u - w, v - d, u + w, v + d, 0.55);
  };
  return { F, D, box, solid, flat, cyl, tree, bush, flowerBed, bench };
}

// Muro (cidade/vila urbana) ou cerca de madeira (interior), baixo o bastante para pular por cima.
function wall(ctx, t, u0, v0, u1, v1, style) {
  const len = Math.hypot(u1 - u0, v1 - v0); if (len < 0.4) return;
  const a = t.F.toW(u0, v0), c = t.F.toW(u1, v1), key = [a, c].map((q) => Math.round(q[0] * 2) + ',' + Math.round(q[1] * 2)).sort().join(';');
  if (ctx.edges.has(key)) return; ctx.edges.add(key);
  const along = Math.abs(u1 - u0) > Math.abs(v1 - v0), h = 0.11;
  const U0 = along ? u0 : u0 - h, U1 = along ? u1 : u0 + h, V0 = along ? v0 - h : v0, V1 = along ? v0 + h : v1;
  if (style.fence) {
    const n = Math.max(1, Math.round(len / 1.7));
    for (let i = 0; i <= n; i++) { const u = u0 + ((u1 - u0) * i) / n, v = v0 + ((v1 - v0) * i) / n; t.box(u - 0.08, v - 0.08, u + 0.08, v + 0.08, 0, 0.92, style.color); }
    for (const y of [0.38, 0.68]) t.box(along ? u0 : u0 - 0.04, along ? v0 - 0.04 : v0, along ? u1 : u0 + 0.04, along ? v0 + 0.04 : v1, y, y + 0.1, style.color);
  } else {
    t.box(U0, V0, U1, V1, 0, 0.84, style.color);
    t.box(along ? U0 : U0 - 0.05, along ? V0 - 0.05 : V0, along ? U1 : U1 + 0.05, along ? V1 + 0.05 : V1, 0.84, 0.92, '#fbf8f0');
  }
  t.solid(U0, V0, U1, V1, 0.75);
}

export function homeStyle(r, kind) { return kind === 'village' ? { fence: true, color: pick(r, FENCE) } : { fence: false, color: pick(r, WALLS) }; }

// Quintal de uma casa: tudo em volta de b dentro do lote.
export function decorateHome(ctx, lot, b) {
  const { r } = ctx, t = yardTools(ctx, lot), { F, box, solid, flat, cyl, tree, bush, flowerBed, bench } = t, { LW, LD } = F;
  const a = F.toL(b.x0, b.z0), c = F.toL(b.x1, b.z1), hu0 = Math.min(a[0], c[0]), hu1 = Math.max(a[0], c[0]), hv0 = Math.min(a[1], c[1]), hv1 = Math.max(a[1], c[1]);
  const du = F.toL(b.door.cx, b.door.cz)[0];
  const style = homeStyle(r, ctx.kind);
  // gramado (ou terra batida no interior)
  flat(0.15, 0.1, LW - 0.15, LD - 0.15, 0.018, ctx.kind === 'village' ? pick(r, ['#8fae58', '#a99568', '#86a852']) : pick(r, ['#6fbe44', '#62b23c', '#7cc650']));
  // muros laterais, dos fundos e da frente (com portão alinhado à porta)
  const gate = 1.35;
  wall(ctx, t, 0.2, 0.25, 0.2, LD - 0.2, style); wall(ctx, t, LW - 0.2, 0.25, LW - 0.2, LD - 0.2, style); wall(ctx, t, 0.2, LD - 0.2, LW - 0.2, LD - 0.2, style);
  wall(ctx, t, 0.2, 0.25, du - gate, 0.25, style); wall(ctx, t, du + gate, 0.25, LW - 0.2, 0.25, style);
  for (const s of [-1, 1]) { const u = du + s * gate; box(u - 0.18, 0.07, u + 0.18, 0.43, 0, 1.18, style.fence ? '#6e4527' : '#fbf8f0'); box(u - 0.23, 0.02, u + 0.23, 0.48, 1.18, 1.28, style.color); solid(u - 0.18, 0.07, u + 0.18, 0.43, 1.18); }
  // caminho até a porta (placas de pedra)
  for (let v = 0.05; v < hv0 - 0.3; v += 0.68) flat(du - 0.7, v, du + 0.7, Math.min(hv0 - 0.05, v + 0.56), 0.045, '#d9d3c6');
  ctx.noGrass.push(F.rect(du - 0.85, 0, du + 0.85, hv0));
  // caixa de correio
  box(du + gate + 0.42, 0.52, du + gate + 0.5, 0.6, 0, 0.95, '#3a3f45'); box(du + gate + 0.3, 0.45, du + gate + 0.62, 0.72, 0.95, 1.18, pick(r, ['#d9382c', '#2f78d8', '#1f8a4a', '#e8b020']));
  // canteiros encostados na fachada
  if (r() < 0.8) { flowerBed(hu0 + 0.2, hv0 - 0.62, du - 2.7, hv0 - 0.12); flowerBed(du + 2.7, hv0 - 0.62, hu1 - 0.2, hv0 - 0.12); }
  // árvore do jardim da frente e arbustos nos cantos
  const side = du < LW / 2 ? LW - 1.7 : 1.7;
  if (Math.abs(side - du) > 2.6 && hv0 > 3.4 && r() < 0.75) tree(side, 1.75, r() < 0.3 ? 'palm' : r() < 0.6 ? 'small' : 'flor', 0.85 + r() * 0.3);
  if (r() < 0.6) bush(du < LW / 2 ? 1.0 : LW - 1.0, 1.0, 0.8 + r() * 0.3);
  // quintal dos fundos
  const bv0 = hv1 + 0.7, bv1 = LD - 0.55, depth = bv1 - bv0;
  if (depth < 1.6) return;
  const leftFirst = r() < 0.5, cu = leftFirst ? 2.0 : LW - 2.0, ou = leftFirst ? LW - 3.2 : 3.2;
  tree(leftFirst ? LW - 1.6 : 1.6, bv1 - 0.7, r() < 0.45 ? 'small' : r() < 0.55 ? 'oak' : 'palm', 0.8 + r() * 0.35);
  const vm = (bv0 + bv1) / 2;
  const features = ['mesa', 'churrasco', 'horta', 'deposito', 'varal'].concat(depth >= 3.6 && LW >= 14 ? ['piscina', 'piscina'] : []);
  const first = pick(r, features); let second = pick(r, features); if (second === first) second = 'arbustos';
  const feature = (kind, u) => {
    if (kind === 'mesa') {
      cyl(u, vm, 0.55, 0.68, 0.76, 10, '#f4f2ec'); box(u - 0.06, vm - 0.06, u + 0.06, vm + 0.06, 0, 0.68, '#6b7078'); solid(u - 0.55, vm - 0.55, u + 0.55, vm + 0.55, 0.72);
      for (const s of [-1, 1]) { box(u + s * 0.95 - 0.2, vm - 0.2, u + s * 0.95 + 0.2, vm + 0.2, 0.4, 0.48, '#e8884a'); box(u + s * 0.95 - 0.05, vm - 0.05, u + s * 0.95 + 0.05, vm + 0.05, 0, 0.4, '#6b7078'); box(u + s * 1.13 - 0.03, vm - 0.2, u + s * 1.13 + 0.03, vm + 0.2, 0.48, 0.9, '#e8884a'); }
      box(u - 0.03, vm - 0.03, u + 0.03, vm + 0.03, 0.76, 2.2, '#e8e8e0'); cyl(u, vm, 1.15, 2.14, 2.24, 10, pick(r, ['#e0382c', '#2f9be0', '#f2c430', '#3aa06a'])); cyl(u, vm, 0.6, 2.24, 2.36, 10, '#f4f2ec');
    } else if (kind === 'churrasco') {
      box(u - 0.7, bv1 - 0.65, u + 0.2, bv1 - 0.05, 0, 0.95, '#b5533a'); box(u - 0.6, bv1 - 0.66, u + 0.1, bv1 - 0.6, 0.6, 0.85, '#23262c'); box(u - 0.5, bv1 - 0.55, u - 0.05, bv1 - 0.12, 0.95, 2.2, '#9a4a34'); box(u - 0.58, bv1 - 0.62, u + 0.03, bv1 - 0.05, 2.2, 2.32, '#6d6d70');
      box(u + 0.25, bv1 - 0.65, u + 1.3, bv1 - 0.05, 0.86, 0.95, '#d9d3c6'); box(u + 1.15, bv1 - 0.55, u + 1.25, bv1 - 0.15, 0, 0.86, '#d9d3c6'); solid(u - 0.7, bv1 - 0.65, u + 1.3, bv1 - 0.05, 0.95);
    } else if (kind === 'horta') {
      for (let i = 0; i < 3; i++) { const v = bv0 + 0.35 + i * Math.min(1.0, depth / 3.2); if (v > bv1 - 0.3) break; box(u - 1.3, v - 0.28, u + 1.3, v + 0.28, 0, 0.12, '#7a4a2a'); for (let k = -1.1; k <= 1.15; k += 0.45) box(u + k - 0.09, v - 0.09, u + k + 0.09, v + 0.09, 0.12, 0.3 + r() * 0.16, i === 1 ? '#8fd04a' : '#3f9a34'); }
    } else if (kind === 'deposito') {
      const v0 = Math.max(bv0, bv1 - 1.9);
      box(u - 1.15, v0, u + 1.15, bv1, 0, 1.95, pick(r, ['#8a9096', '#a8744a', '#5d7f9a'])); box(u - 1.28, v0 - 0.14, u + 1.28, bv1 + 0.1, 1.95, 2.12, '#6b4a3a'); box(u - 0.45, v0 - 0.02, u + 0.45, v0, 0, 1.65, '#5a3a24'); solid(u - 1.15, v0, u + 1.15, bv1, 2.1);
    } else if (kind === 'varal') {
      for (const s of [-1.5, 1.5]) box(u + s - 0.05, vm - 0.05, u + s + 0.05, vm + 0.05, 0, 1.9, '#8a9096');
      box(u - 1.5, vm - 0.012, u + 1.5, vm + 0.012, 1.84, 1.87, '#e8e8e0');
      for (let k = -1.2; k < 1.0; k += 0.62) box(u + k, vm - 0.02, u + k + 0.45, vm + 0.02, 1.2 + r() * 0.2, 1.84, pick(r, FLOWERS));
    } else if (kind === 'piscina') {
      const w = 2.1, v0 = bv0 + 0.4, v1 = Math.min(bv1 - 0.3, v0 + 3);
      flat(u - w, v0, u + w, v1, 0.05, '#2fb4e8'); flat(u - w + 0.3, v0 + 0.3, u + w - 0.3, v1 - 0.3, 0.056, '#6fd4f4');
      for (const [p0, q0, p1, q1] of [[u - w - 0.25, v0 - 0.25, u + w + 0.25, v0], [u - w - 0.25, v1, u + w + 0.25, v1 + 0.25], [u - w - 0.25, v0, u - w, v1], [u + w, v0, u + w + 0.25, v1]]) box(p0, q0, p1, q1, 0, 0.14, '#f4f2ec');
      ctx.noGrass.push(F.rect(u - w - 0.3, v0 - 0.3, u + w + 0.3, v1 + 0.3));
    } else { bush(u - 0.8, bv1 - 0.5); bush(u + 0.3, bv1 - 0.45, 1.2); bench(u, bv0 + 0.5, true); }
  };
  const clampU = (u) => Math.max(2.2, Math.min(LW - 2.2, u));
  feature(first, clampU(cu + (leftFirst ? 0.6 : -0.6)));
  if (LW >= 12.5) feature(second, clampU(ou));
  // arbustos nos corredores laterais
  if (hu0 > 1.6 && r() < 0.6) bush(0.9, (hv0 + hv1) / 2 + (r() - 0.5) * 3, 0.7);
  if (LW - hu1 > 1.6 && r() < 0.6) bush(LW - 0.9, (hv0 + hv1) / 2 + (r() - 0.5) * 3, 0.7);
}

// Lote de prédio: piso, jardineiras na entrada e um banco.
export function decorateBlock(ctx, lot, b) {
  const { r } = ctx, t = yardTools(ctx, lot), { F, box, solid, flat, bush, bench, tree } = t, { LW, LD } = F;
  flat(0.15, 0.1, LW - 0.15, LD - 0.15, 0.018, pick(r, ['#c9c2b4', '#bcb6aa', '#d2cabb']));
  const a = F.toL(b.x0, b.z0), c = F.toL(b.x1, b.z1), hv0 = Math.min(a[1], c[1]), du = F.toL(b.door.cx, b.door.cz)[0];
  for (const s of [-1, 1]) { const u = du + s * 2.4; if (u < 0.9 || u > LW - 0.9 || hv0 < 1.7) continue; box(u - 0.55, hv0 - 1.35, u + 0.55, hv0 - 0.75, 0, 0.45, '#8a6a4a'); solid(u - 0.55, hv0 - 1.35, u + 0.55, hv0 - 0.75, 0.6); bush(u, hv0 - 1.05, 0.8); }
  ctx.noGrass.push(F.rect(0, 0, LW, LD));
  if (LD - Math.max(a[1], c[1]) > 2.6) { bench(LW * 0.3, LD - 1.2, true); tree(LW - 1.6, LD - 1.6, 'small', 1); }
}
