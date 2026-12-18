// HUD da partida: barras, munição, minimapa, mapa grande, mochila, killfeed, avisos e indicadores.
import { WEAPONS, AMMO, ARMOR, CONSUMABLES, MAP, ZONE_PHASES } from './config.js';
import { iconKey, icoHTML, setIconVars } from './icons.js';
import { SAVE } from './storage.js';
import { SETTLEMENTS } from './terrain.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { applyXhair, targetGap } from './xhair.js';
import { fmtTime, clamp } from './util.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.root = $('hud'); this.el = {}; this.mode = 'plane'; this.match = null; this.overlay = null; this.miniT = 0; this.bannerT = 0; this.fpsAcc = 0; this.fpsN = 0; this.mapOpen = false; this.gap = 6; this._gapSet = -1; this._rl = -2;
    for (const id of ['mini', 'zoneinfo', 'zonetxt', 'alive', 'kills', 'feed', 'banner', 'hpfill', 'arfill', 'hptxt', 'enfill', 'slot0', 'slot1', 'c-bandage', 'c-medkit', 'c-energy', 'c-grenade', 'armor', 'prompt', 'cross', 'rld', 'dnum', 'hitm', 'dmg', 'zonev', 'scopev', 'dmgdir', 'kmh', 'alt', 'spd', 'mkd', 'fps', 'bigmap', 'bag-body', 'pl-sub', 'ov-map', 'ov-bag', 'ov-pause', 'map-help']) this.el[id] = $(id);
    this.mctx = this.el.mini.getContext('2d'); this.bctx = this.el.bigmap.getContext('2d');
    const bm = this.el.bigmap;
    bm.addEventListener('pointerdown', (e) => {
      if (!this.match) return; const r = bm.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * MAP.size - MAP.half, z = ((e.clientY - r.top) / r.height) * MAP.size - MAP.half;
      const mk = this.match.marker; if (mk && Math.hypot(mk.x - x, mk.z - z) < 40) this.match.setMarker(null); else this.match.setMarker(x, z);
      Audio.play('click'); this.drawBig();
    });
  }

  attach(match) { this.match = match; applyXhair(this.el.cross, SAVE.settings); this.el.dnum.innerHTML = ''; this.el.feed.innerHTML = ''; this.closeOverlays(); this.setMode('plane'); this.dead = false; }
  setMode(m) { this.mode = m; this.root.className = 'm-' + (m === 'chute' ? 'chute' : m) + (m === 'chute' ? '' : ''); if (m === 'dead') { this.el.scopev.classList.remove('on'); } }

  banner(text, sub = '', ms = 2500) {
    const b = this.el.banner; b.innerHTML = `<b>${text}</b><small>${sub}</small>`; b.classList.add('on'); clearTimeout(this.bannerT); this.bannerT = setTimeout(() => b.classList.remove('on'), ms);
  }
  feed(killer, victim, weapon, mine) {
    const d = document.createElement('div'); if (mine) d.className = 'me';
    d.innerHTML = killer ? `<b>${killer}</b> <em>${weapon || ''}</em> ➜ ${victim}` : `${victim} <em>${weapon === 'zona' ? 'caiu na zona' : weapon || 'morreu'}</em>`;
    this.el.feed.prepend(d); setTimeout(() => d.remove(), 5600); while (this.el.feed.children.length > 5) this.el.feed.lastChild.remove();
  }
  hitMarker(kind, dmg) {
    const h = this.el.hitm; h.className = ''; void h.offsetWidth; h.className = kind;
    if (!SAVE.settings.xHit || !(dmg >= 1)) return;
    const n = document.createElement('span'); n.className = 'dn ' + kind; n.textContent = Math.round(dmg); n.style.setProperty('--dx', Math.round((Math.random() - 0.5) * 34) + 'px');
    const box = this.el.dnum; box.appendChild(n); setTimeout(() => n.remove(), 760); while (box.children.length > 6) box.firstChild.remove();
  }
  damaged(angle, dmg) {
    const d = this.el.dmg; d.style.transition = 'none'; d.style.opacity = clamp(0.35 + dmg / 40, 0.35, 1); void d.offsetWidth; d.style.transition = 'opacity .5s'; d.style.opacity = 0;
    if (angle != null && this.match) {
      const deg = ((this.match.pc.camYaw + Math.PI - angle) * 180) / Math.PI, i = document.createElement('i');
      i.style.transform = `rotate(${deg}deg)`; i.style.opacity = 1; i.style.transition = 'opacity 1s';
      this.el.dmgdir.style.opacity = 1; this.el.dmgdir.appendChild(i); requestAnimationFrame(() => (i.style.opacity = 0)); setTimeout(() => i.remove(), 1000);
    }
  }
  zoneWarn(on) { this.el.zonev.classList.toggle('on', on); }

  // ---- overlays ----
  openOverlay(name) {
    this.closeOverlays(true); this.overlay = name; this.el['ov-' + name].classList.add('show'); Input.enabled = false; Input.reset();
    if (name === 'map') { this.mapOpen = true; const tq = Input.kbm ? 'Clique' : 'Toque'; this.el['map-help'].textContent = this.match && this.match.phase === 'drop' ? tq + ' no mapa para marcar o local de pouso' : tq + ' no mapa para marcar um destino'; this.drawBig(); }
    if (name === 'bag') this.renderBag();
    Audio.play('click');
  }
  closeOverlays(silent) {
    for (const n of ['map', 'bag', 'pause']) this.el['ov-' + n].classList.remove('show');
    const was = this.overlay; this.overlay = null; this.mapOpen = false;
    if (was && !silent) { Input.reset(); Input.enabled = !!this.match && !this.match.over; if (was === 'pause' && this.match) this.match.paused = false; }
  }
  toggle(name) { if (this.overlay === name) this.closeOverlays(); else if (!this.overlay || name === 'pause') { this.openOverlay(name); if (name === 'pause' && this.match) this.match.paused = true; } }

  // ---- mapa ----
  drawBig() {
    const m = this.match; if (!m) return; const c = this.bctx, S = 900, k = S / MAP.size, w = (v) => (v + MAP.half) * k;
    c.clearRect(0, 0, S, S); c.drawImage(m.world.mapCanvas, 0, 0, S, S);
    c.font = '800 20px system-ui,sans-serif'; c.textAlign = 'center'; c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,.7)'; c.fillStyle = '#fff';
    for (const s of SETTLEMENTS) { c.strokeText(s.name, w(s.x), w(s.z) - 6); c.fillText(s.name, w(s.x), w(s.z) - 6); }
    this.drawZone(c, w, k, 3);
    if (m.planeActive) { const P = m.plane, a = P.p0, b = { x: P.p0.x + P.dir.x * P.len, z: P.p0.z + P.dir.z * P.len }; c.setLineDash([12, 10]); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(w(a.x), w(a.z)); c.lineTo(w(b.x), w(b.z)); c.stroke(); c.setLineDash([]); this.drawPlane(c, w(m.planePos.x), w(m.planePos.z), m.plane.yaw, 16); }
    for (const v of m.vehicles) { c.fillStyle = '#ffd24a'; c.fillRect(w(v.pos.x) - 5, w(v.pos.z) - 5, 10, 10); }
    if (m.marker) { c.fillStyle = '#ffb02e'; c.strokeStyle = '#000'; c.lineWidth = 3; c.beginPath(); c.arc(w(m.marker.x), w(m.marker.z), 11, 0, 6.3); c.fill(); c.stroke(); c.fillStyle = '#000'; c.font = '900 14px system-ui'; c.fillText('✕', w(m.marker.x), w(m.marker.z) + 5); }
    const p = m.player; if (p.state !== 'plane') this.drawArrow(c, w(p.pos.x), w(p.pos.z), p.yaw, 14, '#3ee07a');
  }
  drawZone(c, w, k, lw) {
    const z = this.match.zone; if (!z.started) return;
    c.strokeStyle = '#4a9bff'; c.lineWidth = lw; c.beginPath(); c.arc(w(z.cur.x), w(z.cur.z), z.cur.r * k, 0, 6.3); c.stroke();
    if (z.state === 'wait' || z.state === 'shrink') { c.strokeStyle = '#fff'; c.lineWidth = lw * 0.7; c.beginPath(); c.arc(w(z.to.x), w(z.to.z), z.to.r * k, 0, 6.3); c.stroke(); }
  }
  drawArrow(c, x, y, yaw, s, col) { c.save(); c.translate(x, y); c.rotate(-yaw + Math.PI); c.fillStyle = col; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, s); c.lineTo(s * 0.7, -s * 0.8); c.lineTo(0, -s * 0.35); c.lineTo(-s * 0.7, -s * 0.8); c.closePath(); c.fill(); c.stroke(); c.restore(); }
  drawPlane(c, x, y, yaw, s) { this.drawArrow(c, x, y, yaw, s, '#fff'); }

  drawMini() {
    const m = this.match, c = this.mctx, S = 300, R = 270, k = S / (R * 2), p = m.player, yaw = m.pc.camYaw, mk = m.world.mapCanvas.width / MAP.size;
    c.fillStyle = '#1f4a63'; c.fillRect(0, 0, S, S); c.save(); c.translate(S / 2, S / 2); c.rotate(yaw);
    c.drawImage(m.world.mapCanvas, ((p.pos.x + MAP.half) - R) * mk, ((p.pos.z + MAP.half) - R) * mk, R * 2 * mk, R * 2 * mk, -S / 2, -S / 2, S, S);
    const w = (v, o) => (v - o) * k; const z = m.zone;
    if (z.started) { c.strokeStyle = '#4a9bff'; c.lineWidth = 4; c.beginPath(); c.arc(w(z.cur.x, p.pos.x), w(z.cur.z, p.pos.z), z.cur.r * k, 0, 6.3); c.stroke(); if (z.state === 'wait' || z.state === 'shrink') { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(w(z.to.x, p.pos.x), w(z.to.z, p.pos.z), z.to.r * k, 0, 6.3); c.stroke(); } }
    for (const v of m.vehicles) { const dx = w(v.pos.x, p.pos.x), dz = w(v.pos.z, p.pos.z); if (Math.abs(dx) < S / 2 && Math.abs(dz) < S / 2) { c.fillStyle = '#ffd24a'; c.fillRect(dx - 4, dz - 4, 8, 8); } }
    if (m.marker) { let dx = w(m.marker.x, p.pos.x), dz = w(m.marker.z, p.pos.z); const l = Math.hypot(dx, dz), lim = S / 2 - 10; if (l > lim) { dx *= lim / l; dz *= lim / l; } c.fillStyle = '#ffb02e'; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.arc(dx, dz, 8, 0, 6.3); c.fill(); c.stroke(); }
    if (m.planeActive) { this.drawPlane(c, w(m.planePos.x, p.pos.x), w(m.planePos.z, p.pos.z), m.plane.yaw, 11); }
    c.restore(); this.drawArrow(c, S / 2, S / 2, 0, 14, '#3ee07a');
  }

  // ---- mochila ----
  renderBag() {
    const m = this.match, p = m.player, body = this.el['bag-body'];
    const wcol = p.weapons.map((w, i) => {
      if (!w) return `<div class="bi"><div class="grow"><b style="color:var(--mut)">Slot ${i + 1} vazio</b></div></div>`;
      const d = WEAPONS[w.id];
      return `<div class="bi ${i === p.cur ? 'sel' : ''}">${icoHTML(iconKey({ kind: 'weapon', id: w.id }), ['#b8c0c8', '#3aa0ff', '#c25bff'][d.rarity])}<div class="grow"><b>${d.name}</b><small>${d.type} · ${w.mag}/${d.mag} · ${AMMO[d.ammo].name}</small></div><button class="btn" data-bag="equip" data-i="${i}">EQUIPAR</button><button class="btn danger" data-bag="drop" data-i="${i}">LARGAR</button></div>`;
    }).join('');
    const arm = `<div class="bi">${p.vest ? icoHTML(iconKey({ kind: 'vest', lvl: p.vest }), '#7fb2e0') : '<i class="dot" style="background:#7fb2e0"></i>'}<div class="grow"><b>${p.vest ? ARMOR.vest[p.vest].name : 'Sem colete'}</b><small>${p.vest ? 'Durabilidade ' + Math.round(p.vestDur) : 'Absorve dano'}</small></div></div><div class="bi">${p.helmet ? icoHTML(iconKey({ kind: 'helmet', lvl: p.helmet }), '#8fa58a') : '<i class="dot" style="background:#8fa58a"></i>'}<div class="grow"><b>${p.helmet ? ARMOR.helmet[p.helmet].name : 'Sem capacete'}</b><small>${p.helmet ? '-' + Math.round(ARMOR.helmet[p.helmet].red * 100) + '% dano na cabeça' : 'Protege a cabeça'}</small></div></div>`;
    const ammo = Object.keys(AMMO).map((t) => `<div class="bi">${icoHTML(iconKey({ kind: 'ammo', type: t }), AMMO[t].color)}<div class="grow"><b>${AMMO[t].name}</b><small>${p.ammo[t]} / ${AMMO[t].max}</small></div></div>`).join('');
    const cons = Object.keys(CONSUMABLES).map((t) => `<div class="bi">${iconKey({ kind: 'cons', id: t }) ? icoHTML(iconKey({ kind: 'cons', id: t }), CONSUMABLES[t].color) : `<i class="ico gren"></i>`}<div class="grow"><b>${CONSUMABLES[t].name} ×${p.items[t]}</b><small>${t === 'energy' ? 'Energia total + regeneração' : t === 'grenade' ? 'Explode em 2,5 s · dano em área' : '+' + CONSUMABLES[t].heal + ' vida (máx ' + CONSUMABLES[t].cap + ')'}</small></div><button class="btn primary" data-bag="use" data-i="${t}" ${p.items[t] ? '' : 'disabled'}>${t === 'grenade' ? 'JOGAR' : 'USAR'}</button></div>`).join('');
    body.innerHTML = `<div class="bag-grid"><div class="bag-col"><h4>ARMAS</h4>${wcol}<h4>EQUIPAMENTO</h4>${arm}</div><div class="bag-col"><h4>MUNIÇÃO</h4>${ammo}</div><div class="bag-col"><h4>CONSUMÍVEIS</h4>${cons}</div></div>`;
    body.querySelectorAll('[data-bag]').forEach((b) => b.addEventListener('click', () => this.bagAction(b.dataset.bag, b.dataset.i)));
  }
  bagAction(act, i) {
    const m = this.match, p = m.player; Audio.play('click');
    if (act === 'equip') p.switchTo(+i);
    else if (act === 'drop') { const w = p.weapons[+i]; if (w) { m.loot.spawn({ kind: 'weapon', id: w.id }, p.pos.x + Math.sin(p.yaw) * -1.2, p.pos.z + Math.cos(p.yaw) * -1.2, p.pos.y); p.weapons[+i] = null; if (p.cur === +i) p.cur = p.weapons[1 - +i] ? 1 - +i : 0; p.syncVisual(); } }
    else if (act === 'use' && i === 'grenade') { this.closeOverlays(); m.pc.throwGrenade(); return; }
    else if (act === 'use') { if (p.startUse(i)) { this.closeOverlays(); return; } this.toast('Não é possível usar agora'); }
    this.renderBag();
  }
  toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this._tt); this._tt = setTimeout(() => e.classList.remove('on'), 1800); }

  // ---- atualização por frame ----
  update(m, dt) {
    const p = m.player, E = this.el;
    E.alive.textContent = m.aliveCount(); E.kills.textContent = p.kills;
    const hp = Math.round(p.hp); E.hpfill.style.width = clamp(p.hp, 0, 100) + '%'; E.hpfill.parentElement.classList.toggle('low', p.hp < 30); E.hptxt.textContent = hp;
    E.arfill.style.width = p.vest ? clamp((p.vestDur / ARMOR.vest[p.vest].dur) * 100, 0, 100) + '%' : '0';
    E.enfill.style.width = clamp(p.energy, 0, 100) + '%';
    for (let i = 0; i < 2; i++) {
      const s = E['slot' + i], w = p.weapons[i], d = w && WEAPONS[w.id]; s.classList.toggle('sel', i === p.cur); s.classList.toggle('empty', !w);
      const ik = w ? iconKey({ kind: 'weapon', id: w.id }) : null; if (s._ik !== ik) { s._ik = ik; s.classList.toggle('hasico', !!ik); if (ik) setIconVars(s, ik); }
      s.children[1].textContent = w ? d.name : 'Vazio'; s.children[2].textContent = w ? (i === p.cur && p.reloadT > 0 ? 'RECARGA' : `${w.mag} / ${p.ammo[d.ammo]}`) : '—';
    }
    for (const t of ['bandage', 'medkit', 'energy', 'grenade']) { const e = E['c-' + t]; e.children[1].textContent = p.items[t]; e.classList.toggle('off', !p.items[t]); }
    const vest = p.vest ? ARMOR.vest[p.vest].name : '', helm = p.helmet ? ARMOR.helmet[p.helmet].name : '';
    E.armor.textContent = p.useT > 0 ? `Usando ${CONSUMABLES[p.useItem].name}… ${p.useT.toFixed(1)}s` : [vest, helm].filter(Boolean).join(' · ');
    // prompt
    const pr = m.pc.prompt, pe = E.prompt; if (pr && (p.state === 'ground' || p.state === 'vehicle')) { pe.classList.remove('none'); pe.querySelector('span').textContent = pr.text; const pi = pe.querySelector('i'); pi.classList.toggle('has', !!pr.ico); if (pr.ico) { pi.style.background = ''; setIconVars(pi, pr.ico); } else pi.style.background = pr.color || 'var(--acc)'; } else pe.classList.add('none');
    // zona
    const z = m.zone, zi = E.zoneinfo; let txt = 'ZONA INICIA APÓS O POUSO';
    if (z.started) { if (z.state === 'wait') txt = 'ZONA FECHA EM ' + fmtTime(z.t); else if (z.state === 'shrink') txt = 'ZONA FECHANDO ' + fmtTime(z.t); else txt = 'ZONA FINAL'; }
    E.zonetxt.textContent = txt; zi.classList.toggle('shrink', z.state === 'shrink');
    const scopeOn = !!(m.pc.scoped && p.wdef && p.wdef.zoom >= 3); E.scopev.classList.toggle('on', scopeOn);
    // mira: abertura dinâmica, cor sobre inimigo e anel de recarga
    const X = SAVE.settings, cr = E.cross;
    if (p.state === 'ground') {
      this.gap += (targetGap(p, m.pc.scoped, m.camera.fov, window.innerHeight, X.xDyn) - this.gap) * Math.min(1, dt * 16);
      if (Math.abs(this.gap - this._gapSet) > 0.25) { this._gapSet = this.gap; cr.style.setProperty('--g', this.gap.toFixed(1) + 'px'); }
      cr.classList.toggle('on-enemy', !!(X.xEnemy && m.pc.onTarget)); cr.classList.toggle('hide', scopeOn);
      const rl = p.reloadT > 0 && p.wdef ? Math.round(clamp(1 - p.reloadT / p.wdef.reload, 0, 1) * 100) : -1;
      if (rl !== this._rl) { this._rl = rl; E.rld.classList.toggle('on', rl >= 0); E.rld.style.setProperty('--rl', Math.max(0, rl)); }
    }
    // voo
    if (this.mode === 'air' || this.mode === 'chute') {
      const agl = Math.max(0, p.pos.y - m.world.height(p.pos.x, p.pos.z)); E.alt.textContent = Math.round(agl); E.spd.textContent = Math.round(p.vel.length() * 3.6);
      E.mkd.textContent = m.marker ? Math.round(Math.hypot(m.marker.x - p.pos.x, m.marker.z - p.pos.z)) + ' m' : Input.kbm ? 'clique no mapa' : 'toque no mapa';
    } else if (this.mode === 'plane') { const left = Math.max(0, Math.ceil((m.plane.len - m.plane.s) / m.plane.speed)); E.mkd.textContent = ''; E.zonetxt.textContent = 'AVIÃO · ' + left + 's PARA O FIM DA ROTA'; E['pl-sub'].textContent = m.marker ? 'Pouso marcado · ' + Math.round(Math.hypot(m.marker.x - m.planePos.x, m.marker.z - m.planePos.z)) + ' m do avião' : 'Marque o pouso no mapa (botão do mapa)'; }
    if (this.mode === 'vehicle' && p.vehicle) E.kmh.textContent = Math.round(Math.abs(p.vehicle.speed) * 3.6);
    this.miniT -= dt; if (this.miniT <= 0 && !this.mapOpen) { this.miniT = 0.06; this.drawMini(); } if (this.mapOpen) { this.mapT = (this.mapT || 0) - dt; if (this.mapT <= 0) { this.mapT = 0.12; this.drawBig(); } }
    if (SAVE.settings.fps) { this.fpsAcc += dt; this.fpsN++; if (this.fpsAcc > 0.5) { E.fps.textContent = Math.round(this.fpsN / this.fpsAcc) + ' FPS'; this.fpsAcc = this.fpsN = 0; } } else if (E.fps.textContent) E.fps.textContent = '';
  }
}
