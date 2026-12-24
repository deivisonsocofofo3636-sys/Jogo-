// Colisão estática: círculos (árvores, pedras, silos) e caixas alinhadas aos eixos (paredes, carros, containers).
// Grade espacial de 16 m. Também faz raycast 3D contra os colisores + terreno.
import { MAP } from './config.js';
import { rayAABB, rayCyl } from './util.js';

const CS = 8, GW = Math.ceil(MAP.size / CS) + 2;

export class Colliders {
  constructor(terrain) {
    this.terrain = terrain;
    this.cells = new Array(GW * GW);
    this.list = [];
    this.stamp = 0;
    this.dyn = []; this.hitDyn = null; // colisores dinâmicos orientados (paredes de gelo); hitDyn = parede atingida pelo último raycast
  }

  addDyn(c) { c.cs = Math.cos(c.yaw); c.sn = Math.sin(c.yaw); c.rad = Math.hypot(c.hw, c.ht) + 0.05; this.dyn.push(c); return c; }
  removeDyn(c) { const i = this.dyn.indexOf(c); if (i >= 0) this.dyn.splice(i, 1); }
  clearDyn() { this.dyn.length = 0; this.hitDyn = null; }
  // empurra o círculo para fora das caixas orientadas
  _dynResolve(p, r, y, hgt) {
    for (const c of this.dyn) {
      if (Math.abs(p.x - c.x) > c.rad + r || Math.abs(p.z - c.z) > c.rad + r || y + hgt <= c.y0 || y >= c.y1) continue;
      const dx = p.x - c.x, dz = p.z - c.z, u = dx * c.cs - dz * c.sn, v = -dx * c.sn - dz * c.cs;
      const cu = Math.max(-c.hw, Math.min(u, c.hw)), cv = Math.max(-c.ht, Math.min(v, c.ht)), du = u - cu, dv = v - cv, d2 = du * du + dv * dv;
      if (d2 >= r * r) continue;
      let nu, nv;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); nu = cu + (du / d) * r; nv = cv + (dv / d) * r; }
      else if (c.ht - Math.abs(v) < c.hw - Math.abs(u)) { nu = u; nv = (v < 0 ? -1 : 1) * (c.ht + r); } else { nu = (u < 0 ? -1 : 1) * (c.hw + r); nv = v; }
      p.x = c.x + nu * c.cs - nv * c.sn; p.z = c.z - nu * c.sn - nv * c.cs;
    }
  }
  _dynBlocked(x, z, r, y, hgt) {
    for (const c of this.dyn) {
      if (Math.abs(x - c.x) > c.rad + r || Math.abs(z - c.z) > c.rad + r || y + hgt <= c.y0 || y >= c.y1) continue;
      const dx = x - c.x, dz = z - c.z, u = dx * c.cs - dz * c.sn, v = -dx * c.sn - dz * c.cs;
      const du = u - Math.max(-c.hw, Math.min(u, c.hw)), dv = v - Math.max(-c.ht, Math.min(v, c.ht));
      if (du * du + dv * dv < r * r) return true;
    }
    return false;
  }
  _rayDyn(c, ox, oy, oz, dx, dy, dz, max) {
    const px = ox - c.x, pz = oz - c.z, ou = px * c.cs - pz * c.sn, ov = -px * c.sn - pz * c.cs, du = dx * c.cs - dz * c.sn, dv = -dx * c.sn - dz * c.cs;
    let t0 = 0, t1 = max;
    for (let k = 0; k < 3; k++) {
      const o = k === 0 ? ou : k === 1 ? ov : oy, d = k === 0 ? du : k === 1 ? dv : dy, lo = k === 0 ? -c.hw : k === 1 ? -c.ht : c.y0, hi = k === 0 ? c.hw : k === 1 ? c.ht : c.y1;
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return Infinity; continue; }
      let a = (lo - o) / d, b = (hi - o) / d; if (a > b) { const q = a; a = b; b = q; }
      if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return Infinity;
    }
    return t0;
  }

  cellOf(x, z) { return Math.floor((x + MAP.half) / CS) + 1; }
  _add(c, x0, z0, x1, z1) {
    c.id = this.list.length; c.mark = 0; this.list.push(c);
    const i0 = this.cellOf(x0), i1 = this.cellOf(x1), j0 = this.cellOf(z0), j1 = this.cellOf(z1);
    for (let j = Math.max(0, j0); j <= Math.min(GW - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(GW - 1, i1); i++) {
      const k = j * GW + i; (this.cells[k] || (this.cells[k] = [])).push(c);
    }
    return c;
  }
  addCircle(x, z, r, y0, y1) { return this._add({ t: 0, x, z, r, y0, y1 }, x - r, z - r, x + r, z + r); }
  addBox(x0, z0, x1, z1, y0, y1, tag) { return this._add({ t: 1, x0, z0, x1, z1, y0, y1, tag }, x0, z0, x1, z1); }

  // Empurra o círculo (x,z,r) para fora dos colisores; y = altura dos pés, hgt = altura do corpo.
  resolve(p, r, y, hgt) {
    if (this.dyn.length) this._dynResolve(p, r, y, hgt);
    for (let pass = 0; pass < 2; pass++) {
      const i0 = this.cellOf(p.x - r), i1 = this.cellOf(p.x + r), j0 = this.cellOf(p.z - r), j1 = this.cellOf(p.z + r);
      let hit = false;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const arr = this.cells[j * GW + i]; if (!arr) continue;
        for (const c of arr) {
          if (c.off || y + hgt <= c.y0 || y >= c.y1) continue;
          if (c.t === 0) {
            const dx = p.x - c.x, dz = p.z - c.z, d2 = dx * dx + dz * dz, rr = r + c.r;
            if (d2 < rr * rr) { const d = Math.sqrt(d2) || 0.001; p.x = c.x + (dx / d) * rr; p.z = c.z + (dz / d) * rr; hit = true; }
          } else {
            const cx = Math.max(c.x0, Math.min(p.x, c.x1)), cz = Math.max(c.z0, Math.min(p.z, c.z1)), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
            if (d2 < r * r) {
              hit = true;
              if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; }
              else { // dentro da caixa: sai pelo lado mais próximo
                const l = p.x - c.x0, rt = c.x1 - p.x, tp = p.z - c.z0, bt = c.z1 - p.z, m = Math.min(l, rt, tp, bt);
                if (m === l) p.x = c.x0 - r; else if (m === rt) p.x = c.x1 + r; else if (m === tp) p.z = c.z0 - r; else p.z = c.z1 + r;
              }
            }
          }
        }
      }
      if (!hit) break;
    }
  }

  blocked(x, z, r, y, hgt) {
    if (this.dyn.length && this._dynBlocked(x, z, r, y, hgt)) return true;
    const i0 = this.cellOf(x - r), i1 = this.cellOf(x + r), j0 = this.cellOf(z - r), j1 = this.cellOf(z + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const arr = this.cells[j * GW + i]; if (!arr) continue;
      for (const c of arr) {
        if (c.off || y + hgt <= c.y0 || y >= c.y1) continue;
        if (c.t === 0) { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < (r + c.r) * (r + c.r)) return true; }
        else { const cx = Math.max(c.x0, Math.min(x, c.x1)), cz = Math.max(c.z0, Math.min(z, c.z1)); if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true; }
      }
    }
    return false;
  }

  // Raio contra colisores + terreno; retorna distância t (ou Infinity). Direção deve ser normalizada.
  raycast(ox, oy, oz, dx, dy, dz, max) {
    let best = max;
    this.stamp++;
    // travessia exata da grade (Amanatides & Woo): não pula quinas de células, e para assim que o acerto está antes da próxima célula
    const half = MAP.half, sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, tdx = Math.abs(dx) > 1e-9 ? CS / Math.abs(dx) : Infinity, tdz = Math.abs(dz) > 1e-9 ? CS / Math.abs(dz) : Infinity;
    let i = this.cellOf(ox), j = this.cellOf(oz);
    let tx = tdx === Infinity ? Infinity : (((sx > 0 ? i : i - 1) * CS - half) - ox) / dx, tz = tdz === Infinity ? Infinity : (((sz > 0 ? j : j - 1) * CS - half) - oz) / dz;
    for (let n = 0; n < 600; n++) {
      if (i >= 0 && j >= 0 && i < GW && j < GW) {
        const arr = this.cells[j * GW + i];
        if (arr) for (const c of arr) {
          if (c.mark === this.stamp) continue; c.mark = this.stamp; if (c.off) continue;
          const t = c.t === 0 ? rayCyl(ox, oy, oz, dx, dy, dz, c.x, c.z, c.r, c.y0, c.y1) : rayAABB(ox, oy, oz, dx, dy, dz, c.x0, c.y0, c.z0, c.x1, c.y1, c.z1);
          if (t < best) best = t;
        }
      }
      const exit = Math.min(tx, tz); if (exit >= best) break;
      if (tx < tz) { i += sx; tx += tdx; } else { j += sz; tz += tdz; }
    }
    this.hitDyn = null; let dynT = Infinity;
    for (const c of this.dyn) { const t = this._rayDyn(c, ox, oy, oz, dx, dy, dz, best); if (t < best) { best = t; dynT = t; this.hitDyn = c; } }
    // terreno
    const T = this.terrain; let prev = 0, step = 3;
    for (let t = step; t <= best; t += step) {
      const y = oy + dy * t, h = T.getHeight(ox + dx * t, oz + dz * t);
      if (y < h) { let a = prev, b = t; for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (oy + dy * m < T.getHeight(ox + dx * m, oz + dz * m)) b = m; else a = m; } best = Math.min(best, b); break; }
      prev = t; step = Math.min(10, 2 + t * 0.03);
    }
    if (this.hitDyn && best < dynT - 1e-6) this.hitDyn = null;
    return best;
  }
}
