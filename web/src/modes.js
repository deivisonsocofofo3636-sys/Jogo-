// Regras de cada modo de jogo: Battle Royale, Squad 4x4, Zumbi, Campo de treino e Modo livre.
// A partida (match.js) cuida do que é comum; cada modo decide como começa, o que acontece a cada quadro e como termina.
import * as THREE from 'three';
import { Actor } from './actor.js';
import { ZombieAI } from './bots.js';
import { Vehicle } from './vehicle.js';
import { CHARACTERS, OUTFITS, AMMO, WEAPONS, BOT_NAMES, pickPublic } from './config.js';
import { SAVE } from './storage.js';
import { zombify } from './character.js';
import { fmtTime, TAU, clamp } from './util.js';
import { Audio } from './audio.js';

// etiqueta flutuante (nome de aliado, distância dos alvos)
export function makeTag(text, color, through = false) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = 'rgba(8,12,18,.72)'; g.beginPath(); g.roundRect ? g.roundRect(6, 8, 244, 48, 20) : g.rect(6, 8, 244, 48); g.fill();
  g.lineWidth = 3; g.strokeStyle = color; g.stroke(); g.fillStyle = '#fff'; g.font = '800 30px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(c), sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: !through, depthWrite: false, fog: false }));
  sp.scale.set(1.5, 0.375, 1); sp.position.y = 2.3; sp.renderOrder = 12; return sp;
}

class Logic {
  constructor(m) { this.m = m; }
  skyTime(t) { return Math.min(1, t / 1100); }
  weather() { return null; } // null = sorteia
  setup() {} // depois de criar os atores
  begin() {} // modos sem avião: coloca o jogador no mapa
  update() {}
  onPlayerDeath(killer) {
    const m = this.m; m.pendingEnd = { t: 3.2, win: false }; m.hud.setMode('dead'); m.pc.killer = killer; m.hud.banner('VOCÊ FOI ELIMINADO', killer ? 'por ' + killer.name : m.deathCause || 'pela zona', 3000); Audio.play('lose');
  }
  onKill() { const m = this.m; if (m.aliveCount() <= 1 && m.player.alive && !m.pendingEnd) m.pendingEnd = { t: 2.5, win: true }; }
  hud(m) { return { a: [m.aliveCount(), 'VIVOS'], b: [m.player.kills, 'ABATES'] }; }
  quitText() { return 'Você perde o progresso desta partida e não ganha moedas.'; }
  crates(n) { return n >= 49 ? 30 : n >= 24 ? 20 : 12; }
  summary(win) {
    const m = this.m, p = m.player, place = win ? 1 : p.placement || m.botCount + 1, mins = m.time / 60, fz = m.botCount >= 49 ? 1.8 : m.botCount >= 24 ? 1.35 : 1, total = m.botCount + 1;
    return { mode: 'br', place, total, coins: Math.round((15 + p.kills * 18 + (win ? 160 : place <= 3 ? 70 : place <= 5 ? 35 : 0) + mins * 4) * fz), title: win ? 'VITÓRIA!' : 'ELIMINADO', badge: win ? '★' : '#' + place,
      sub: win ? 'Você é o último sobrevivente da Última Zona.' : `Você ficou em #${place} de ${total} jogadores.`, placeCell: '#' + place, placeLbl: 'POSIÇÃO' };
  }
  place(a, x, z, yaw) { // coloca um ator em pé no mapa (modos sem avião)
    const m = this.m, W = m.world; a.pos.set(x, W.height(x, z), z); a.yaw = yaw; a.state = 'ground'; a.onGround = true; a.vel.set(0, 0, 0); a.fireCd = 0.4;
    m.scene.add(a.root); a.root.visible = true; a._far = false; a.char.setWeapon(a.weapon ? a.weapon.id : null); a.char.setArmor(a.vest, a.helmet);
  }
  startSpot() { // área aberta no centro da maior cidade
    const m = this.m, cities = m.world.settlements.filter((s) => s.def.type === 'city').sort((a, b) => b.def.r - a.def.r), s = (cities[0] || m.world.settlements[0]).def;
    const t = m.world.trainSpot; if (t) return [t.x, t.z];
    return m.crates.freeSpot(s.x, s.z, 8, s.r) || [s.x, s.z];
  }
}

class BRLogic extends Logic {}

// ---- Squad 4x4: você + 3 aliados contra 4 inimigos ----
class SquadLogic extends Logic {
  setup() {
    const m = this.m;
    m.actors.forEach((a, i) => { a.team = i < 4 ? 0 : 1; if (i >= 1 && i < 4) { a.ai.ally = true; a.name = a.name; } });
    for (let i = 1; i < 4; i++) { const a = m.actors[i]; const t = makeTag(a.name, '#3ee07a', true); a.root.add(t); a.tag = t; }
    // inimigos pousam juntos, como um esquadrão
    const pois = m.world.settlements, c = pois[Math.floor(Math.random() * pois.length)].def;
    for (let i = 4; i < 8; i++) { const an = Math.random() * TAU, r = c.r * 0.45 * Math.sqrt(Math.random()); m.actors[i].ai.landTarget = { x: c.x + Math.cos(an) * r, z: c.z + Math.sin(an) * r }; }
  }
  teamAlive(t) { let n = 0; for (const a of this.m.actors) if (a.alive && a.team === t) n++; return n; }
  onPlayerDeath(killer) {
    const m = this.m;
    m.hud.setMode('dead'); m.pc.killer = killer; Audio.play('lose');
    const ally = m.actors.find((a) => a.team === 0 && a.alive && !a.isPlayer);
    if (ally) { m.spectate = ally; m.hud.banner('VOCÊ CAIU', 'Acompanhe seu esquadrão', 3200); } else { m.pendingEnd = { t: 3.2, win: false }; m.hud.banner('SEU ESQUADRÃO CAIU', killer ? 'por ' + killer.name : m.deathCause || '', 3000); }
  }
  onKill(victim) {
    const m = this.m; if (m.pendingEnd) return;
    if (this.teamAlive(1) === 0) m.pendingEnd = { t: 2.5, win: true };
    else if (this.teamAlive(0) === 0) m.pendingEnd = { t: 3, win: false };
    else if (victim.team === 0 && m.spectate === victim) m.spectate = m.actors.find((a) => a.team === 0 && a.alive && !a.isPlayer) || null;
  }
  update() { const m = this.m; if (m.spectate && !m.spectate.alive) m.spectate = m.actors.find((a) => a.team === 0 && a.alive && !a.isPlayer) || null; }
  hud(m) { return { a: [this.teamAlive(1), 'INIMIGOS'], b: [m.player.kills, 'ABATES'], c: [this.teamAlive(0), 'ALIADOS'] }; }
  crates() { return 20; }
  quitText() { return 'O esquadrão perde a partida e você não ganha moedas.'; }
  summary(win) {
    const m = this.m, p = m.player, mins = m.time / 60;
    return { mode: 'squad', place: win ? 1 : 2, total: 2, coins: Math.round((20 + p.kills * 20 + (win ? 170 : 25) + mins * 4) * 1.2), title: win ? 'VITÓRIA!' : 'DERROTA', badge: win ? '★' : '✕',
      sub: win ? 'Seu esquadrão é o último de pé na Última Zona.' : 'Seu esquadrão foi eliminado.', placeCell: win ? '1º' : '2º', placeLbl: 'ESQUADRÃO' };
  }
}

// ---- Zumbi: ondas à noite ----
class ZombieLogic extends Logic {
  constructor(m) { super(m); this.wave = 0; this.queue = 0; this.state = 'break'; this.bt = 7; this.spawnT = 0; this.cap = 14; this.spawned = 0; this.zk = 0; this.zmat = null; }
  skyTime() { return 1.72; }
  weather() { return 'clear'; }
  crates() { return 16; }
  begin() {
    const m = this.m, p = m.player, [x, z] = this.startSpot();
    p.giveWeapon('viper'); p.addAmmo('light', 60); p.addItem('bandage', 2); p.syncVisual(); this.place(p, x, z, 0); m.pc.camYaw = 0; m.pc.camPitch = -0.12;
    this.cx = x; this.cz = z;
    ['zumbido', 'trovao', 'aurora'].forEach((id, i) => m.loot.spawn({ kind: 'weapon', id }, x + (i - 1) * 1.6, z - 3.2));
    for (const t of ['light', 'shell', 'medium']) m.loot.spawn({ kind: 'ammo', type: t, n: AMMO[t].pack }, x + 4.2, z - 2 + ['light', 'shell', 'medium'].indexOf(t) * 1.2);
    m.hud.setMode('ground'); m.hud.banner('NOITE NA CIDADE', 'Pegue uma arma. A onda 1 chega em instantes', 5000); Audio.play('start');
  }
  spawnOne() {
    const m = this.m, W = m.world, P = m.player;
    for (let t = 0; t < 14; t++) {
      const a = Math.random() * TAU, d = 42 + Math.random() * 34, x = P.pos.x + Math.cos(a) * d, z = P.pos.z + Math.sin(a) * d, h = W.height(x, z);
      if (h < 1.2 || W.col.blocked(x, z, 0.7, h, 1.8) || Math.hypot(x, z) > 980) continue;
      const w = this.wave, z0 = new Actor(100 + this.spawned++, 'Zumbi', false, Math.floor(Math.random() * CHARACTERS.length), pickPublic(OUTFITS), 0);
      z0.isZombie = true; z0.team = 100; z0.ab = {}; z0.hp = Math.min(150, 45 + w * 8); zombify(z0.char); z0.char.zombie = true;
      z0.ai = new ZombieAI(z0, m, w); m.actors.push(z0); m.bots.push(z0); this.place(z0, x, z, Math.random() * TAU); z0.crouch = false; z0.char.setWeapon(null);
      return true;
    }
    return false;
  }
  startWave() {
    this.wave++; this.state = 'wave'; this.queue = 2 + 2 * this.wave; this.spawnT = 0.2;
    this.m.hud.banner('ONDA ' + this.wave, `${this.queue} zumbis a caminho`, 3200); Audio.play('zone');
  }
  endWave() {
    const m = this.m, p = m.player; this.state = 'break'; this.bt = 9 + Math.min(6, this.wave);
    p.hp = Math.min(100, p.hp + 25); p.energy = 100;
    const sx = p.pos.x, sz = p.pos.z; const spawn = (def, i) => m.loot.spawn(def, sx + Math.cos(i * 1.4 + 0.5) * 3.2, sz + Math.sin(i * 1.4 + 0.5) * 3.2, null);
    const w = p.weapon ? WEAPONS[p.weapon.id].ammo : 'light'; let i = 0;
    spawn({ kind: 'ammo', type: w, n: AMMO[w].pack }, i++); spawn({ kind: 'ammo', type: 'light', n: AMMO.light.pack }, i++); spawn({ kind: 'cons', id: 'bandage', n: 3 }, i++);
    if (this.wave % 2 === 0) spawn({ kind: 'cons', id: 'medkit', n: 1 }, i++);
    if (this.wave % 3 === 0) spawn({ kind: 'vest', lvl: Math.min(3, 1 + Math.floor(this.wave / 3)) }, i++);
    if (this.wave >= 2) spawn({ kind: 'weapon', id: ['aurora', 'trovao', 'corvo', 'ceifador', 'pioneiro'][Math.floor(Math.random() * 5)] }, i++);
    m.hud.banner(`ONDA ${this.wave} COMPLETA`, 'Suprimentos largados perto de você', 3600); Audio.play('win');
  }
  update(dt) {
    const m = this.m; if (m.over) return;
    for (let i = m.bots.length - 1; i >= 0; i--) { const z = m.bots[i]; if (!z.alive && m.time - z.deathT > 8) { if (z.root.parent) z.root.parent.remove(z.root); m.bots.splice(i, 1); const j = m.actors.indexOf(z); if (j >= 0) m.actors.splice(j, 1); } }
    if (!m.player.alive) return;
    let alive = 0; for (const z of m.bots) if (z.alive) alive++; this.alive = alive;
    if (this.state === 'break') { this.bt -= dt; if (this.bt <= 0) this.startWave(); return; }
    this.spawnT -= dt;
    if (this.queue > 0 && alive < this.cap && this.spawnT <= 0) { if (this.spawnOne()) { this.queue--; this.spawnT = 0.65; } else this.spawnT = 0.3; }
    if (this.queue === 0 && alive === 0) this.endWave();
  }
  onKill(victim) { if (victim.isZombie) this.zk++; }
  hud(m) {
    const left = (this.alive || 0) + this.queue;
    return { a: [left, 'ZUMBIS'], b: [m.player.kills, 'ABATES'], c: [Math.max(1, this.wave), 'ONDA'], zone: this.state === 'break' ? (this.wave ? 'PRÓXIMA ONDA EM ' + Math.max(0, Math.ceil(this.bt)) + 's' : 'A ONDA 1 COMEÇA EM ' + Math.max(0, Math.ceil(this.bt)) + 's') : `ONDA ${this.wave} · ${left} RESTANTES` };
  }
  quitText() { return 'Sua sobrevivência não será registrada e você não ganha moedas.'; }
  summary() {
    const m = this.m, p = m.player;
    const reached = Math.max(1, this.wave);
    return { mode: 'zombie', wave: reached, place: 99, total: 1, coins: 15 + p.kills * 6 + reached * 30, xpOverride: 20 + reached * 35 + p.kills * 3, title: 'VOCÊ CAIU', badge: reached, sub: `Você sobreviveu até a onda ${reached} e derrubou ${p.kills} zumbis.`, placeCell: reached, placeLbl: 'ONDA' };
  }
}

// ---- Campo de treino: alvos que não morrem, todas as armas e veículos ----
class TrainLogic extends Logic {
  constructor(m) { super(m); this.dummies = []; this.reset0 = { shots: 0, hits: 0, heads: 0 }; this.dmg = 0; this.best = 0; this.t = 0; this.n = 0; }
  skyTime() { return 0.12; }
  weather() { return 'clear'; }
  crates() { return 0; }
  begin() {
    const m = this.m, p = m.player, W = m.world, [x0, z0] = this.openArea();
    for (const t of Object.keys(AMMO)) p.ammo[t] = AMMO[t].max;
    p.giveWeapon('aurora'); p.giveWeapon('viper'); p.addItem('bandage', 4); p.addItem('grenade', 4); p.syncVisual(); this.place(p, x0, z0, 0); m.pc.camYaw = 0; m.pc.camPitch = -0.08; this.cx = x0; this.cz = z0;
    // alvos à frente (-z)
    [[12, -4, 0], [25, 5, 0], [40, -9, 0], [60, 8, 2.2], [85, -3, 3.4], [120, 0, 0]].forEach(([d, ox, mv], i) => {
      const x = x0 + ox, z = z0 - d, a = new Actor(200 + i, 'Alvo', false, i % CHARACTERS.length, 9, 0);
      a.isDummy = true; a.team = 200; a.ab = {}; a.char.setWeapon(null); a.char.setArmor(i % 2, i % 3 === 0 ? 1 : 0);
      this.place(a, x, z, 0); a.pos.y = W.height(x, z); const tag = makeTag(d + ' m', '#ffb02e'); a.root.add(tag); m.actors.push(a);
      this.dummies.push({ a, bx: x, bz: z, mv, ph: i * 1.7 });
    });
    // arsenal atrás do ponto de partida
    const ids = Object.keys(WEAPONS); ids.forEach((id, i) => m.loot.spawn({ kind: 'weapon', id }, x0 - 7 + i * 2, z0 + 5));
    ['silencer', 'sight', 'mag'].forEach((id, i) => m.loot.spawn({ kind: 'att', id }, x0 - 3 + i * 1.6, z0 + 8));
    m.loot.spawn({ kind: 'vest', lvl: 3 }, x0 + 5, z0 + 8); m.loot.spawn({ kind: 'helmet', lvl: 3 }, x0 + 6.4, z0 + 8); m.loot.spawn({ kind: 'cons', id: 'grenade', n: 3 }, x0 + 7.8, z0 + 8);
    // um de cada veículo
    ['jeep', 'buggy', 'moto'].forEach((kind, i) => { const s = m.crates.freeSpot(x0 + 22, z0 + 6 + i * 6, 0, 18) || [x0 + 22, z0 + 6 + i * 6]; m.vehicles.push(new Vehicle(m.scene, kind, s[0], s[1], Math.PI * 0.5, W)); });
    m.hud.setMode('ground'); m.hud.banner('CAMPO DE TREINO', 'Atire nos alvos · arsenal atrás de você · munição infinita', 5000);
  }
  openArea() { // ponto da cidade com espaço livre em volta (alvos e arsenal)
    const m = this.m, W = m.world, cities = W.settlements.slice().sort((a, b) => (a.def.type === 'city' ? -1 : 0) - (b.def.type === 'city' ? -1 : 0));
    if (W.trainSpot) return [W.trainSpot.x, W.trainSpot.z]; // o eixo da praça central é mantido livre pelo mapa
    for (const st of cities) for (let r = 0; r < st.def.r; r += 10) for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU, x = st.def.x + Math.cos(a) * r, z = st.def.z + Math.sin(a) * r;
      let ok = W.height(x, z) > 1.5; for (let k = 0; ok && k < 12; k++) { const aa = (k / 12) * TAU, d = k % 2 ? 9 : 16, px = x + Math.cos(aa) * d, pz = z + Math.sin(aa) * d; if (W.col.blocked(px, pz, 1.2, W.height(px, pz), 2)) ok = false; }
      for (let d = 10; ok && d <= 90; d += 10) { const px = x, pz = z - d; if (W.col.blocked(px, pz, 1.2, W.height(px, pz), 2) || W.height(px, pz) < 0.5) ok = false; }
      if (ok) return [x, z];
    }
    return this.startSpot();
  }
  dummyHit(d, dmg, head, src) { if (src && src.isPlayer) { this.dmg += dmg; if (dmg > this.best) this.best = dmg; } }
  reset() { const p = this.m.player; this.reset0 = { shots: p.shots, hits: p.hits, heads: p.heads }; this.dmg = 0; this.best = 0; this.m.hud.toast('Contadores zerados'); }
  update(dt) {
    const m = this.m, p = m.player; this.t += dt;
    for (const t of Object.keys(AMMO)) p.ammo[t] = AMMO[t].max;
    for (const d of this.dummies) {
      const a = d.a; a.hp = 100;
      if (d.mv) { const s = Math.sin(this.t * 0.9 + d.ph); a.pos.x = d.bx + s * d.mv * 3; a.speed = Math.abs(Math.cos(this.t * 0.9 + d.ph)) * d.mv * 2.7; a.yaw = Math.cos(this.t * 0.9 + d.ph) > 0 ? -Math.PI / 2 : Math.PI / 2; } else { a.speed = 0; a.yaw = 0; }
      a.pos.y = m.world.height(a.pos.x, a.pos.z);
    }
  }
  stats() { const p = this.m.player, sh = p.shots - this.reset0.shots, hi = p.hits - this.reset0.hits, hd = p.heads - this.reset0.heads; return { sh, hi, hd, acc: sh ? Math.round((hi / sh) * 100) : 0 }; }
  hud() { const s = this.stats(); return { a: [s.sh ? s.acc + '%' : '—', 'PRECISÃO'], b: [Math.round(this.dmg), 'DANO'], zone: 'CAMPO DE TREINO · SEM RISCO', panel: `<b>TIROS</b> ${s.sh} · <b>ACERTOS</b> ${s.hi} · <b>CABEÇAS</b> ${s.hd}<br><b>MAIOR DANO</b> ${Math.round(this.best)}` }; }
  quitText() { return 'Sair do treino?'; }
}

// ---- Modo livre: ilha aberta, sem inimigos, com ciclo de dia e noite ----
class FreeLogic extends Logic {
  skyTime(t) { const p = (t / 420) % 1, tri = p < 0.5 ? p * 2 : 2 - p * 2; return tri * 2; }
  weather() { return 'clear'; }
  crates() { return 28; }
  begin() {
    const m = this.m, p = m.player, [x, z] = this.startSpot();
    p.giveWeapon('aurora'); p.addAmmo('medium', 90); p.addItem('bandage', 3); p.syncVisual(); this.place(p, x, z, 0); m.pc.camYaw = 0; m.pc.camPitch = -0.1;
    m.hud.setMode('ground'); m.hud.banner('MODO LIVRE', 'Explore, saqueie e dirija. O dia e a noite passam sozinhos', 4600);
  }
  hud(m) { return { a: [fmtTime(m.time), 'TEMPO'], b: [m.player.kills, 'ABATES'], zone: 'MODO LIVRE' }; }
  quitText() { return 'Sair do modo livre?'; }
}

// Treino do evento Guerra do Dragão: começa direto na base, com o dragão comandado pelo jogo
class DragonTrainLogic extends Logic {
  crates() { return 0; }
  weather() { return 'storm'; }
  skyTime() { return 1; }
  begin() { this.m.war.startTraining(); }
}

export function makeLogic(m) {
  return new ({ br: BRLogic, squad: SquadLogic, zombie: ZombieLogic, train: TrainLogic, free: FreeLogic, war: DragonTrainLogic }[m.mode.id] || BRLogic)(m);
}
export { clamp, SAVE, BOT_NAMES };
