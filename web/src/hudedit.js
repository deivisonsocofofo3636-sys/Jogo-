// Editor de HUD: o jogador arrasta, redimensiona e ajusta a opacidade de cada botão de toque.
// O layout fica em SAVE.settings.hud = { [id]: { x, y, s, o } } (x e y = centro do botão como fração da tela).
import { SAVE, save } from './storage.js';
import { Audio } from './audio.js';

export const HUD_ITEMS = [
  { id: 'fire', label: 'Atirar' }, { id: 'fire2', label: 'Atirar (esquerda)' }, { id: 'jump', label: 'Pular' }, { id: 'crouch', label: 'Agachar' }, { id: 'prone', label: 'Deitar' },
  { id: 'ice', label: 'Parede de gelo' }, { id: 'reload', label: 'Recarregar' }, { id: 'scope', label: 'Mirar' }, { id: 'shoulder', label: 'Trocar ombro' },
];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sel = (id) => '.tb.' + id;

// Aplica o layout salvo nos botões dentro de 'root' (HUD real ou a pré-visualização). Sem entrada = posição padrão do CSS.
export function applyLayout(root, L = SAVE.settings.hud || {}) {
  if (!root) return;
  const f2 = root.querySelector('.tb.fire2'); if (f2) f2.classList.toggle('hide', SAVE.settings.fire2 === false);
  for (const it of HUD_ITEMS) {
    const el = root.querySelector(sel(it.id)); if (!el) continue; const c = L[it.id];
    if (!c) { el.style.left = el.style.top = el.style.right = el.style.bottom = el.style.translate = el.style.scale = el.style.opacity = ''; continue; }
    el.style.left = (c.x * 100).toFixed(2) + '%'; el.style.top = (c.y * 100).toFixed(2) + '%'; el.style.right = 'auto'; el.style.bottom = 'auto';
    el.style.translate = '-50% -50%'; el.style.scale = String(c.s || 1); el.style.opacity = String(c.o == null ? 1 : c.o);
  }
}

export class HudEditor {
  constructor(app) { this.app = app; this.root = document.getElementById('hudedit'); this.open_ = false; this.bound = false; }

  center(el) { const r = el.getBoundingClientRect(); return { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight }; }

  open() {
    const root = this.root; if (!root) return; this.open_ = true; root.classList.add('on');
    this.L = JSON.parse(JSON.stringify(SAVE.settings.hud || {})); this.cur = 'fire';
    const st = root.querySelector('.he-stage'); applyLayout(st, this.L);
    if (!this.bound) this.bind();
    this.refresh(); Audio.play('click');
  }

  bind() {
    this.bound = true; const root = this.root, st = root.querySelector('.he-stage');
    st.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.tb'); if (!b) return; const id = HUD_ITEMS.find((i) => b.classList.contains(i.id)).id; this.cur = id; this.refresh();
      const c = this.ensure(id), r = b.getBoundingClientRect(); this.drag = { id, b, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2), pid: e.pointerId };
      try { b.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } e.preventDefault();
    });
    st.addEventListener('pointermove', (e) => {
      const d = this.drag; if (!d || e.pointerId !== d.pid) return; const c = this.L[d.id];
      c.x = clamp((e.clientX - d.dx) / innerWidth, 0.04, 0.96); c.y = clamp((e.clientY - d.dy) / innerHeight, 0.08, 0.94); applyLayout(st, this.L); e.preventDefault();
    });
    const end = (e) => { if (this.drag && e.pointerId === this.drag.pid) this.drag = null; };
    st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
    root.querySelector('#he-size').addEventListener('input', (e) => { const c = this.ensure(this.cur); c.s = parseFloat(e.target.value); applyLayout(st, this.L); this.refresh(true); });
    root.querySelector('#he-op').addEventListener('input', (e) => { const c = this.ensure(this.cur); c.o = parseFloat(e.target.value); applyLayout(st, this.L); this.refresh(true); });
    root.querySelector('#he-mirror').addEventListener('click', () => { for (const it of HUD_ITEMS) { const c = this.ensure(it.id); c.x = 1 - c.x; } applyLayout(st, this.L); Audio.play('click'); });
    root.querySelector('#he-reset').addEventListener('click', () => { this.L = {}; applyLayout(st, this.L); this.refresh(); Audio.play('click'); });
    root.querySelector('#he-save').addEventListener('click', () => this.close(true));
    root.querySelector('#he-cancel').addEventListener('click', () => this.close(false));
  }

  // garante uma entrada para o item, começando da posição atual na tela
  ensure(id) {
    if (!this.L[id]) { const el = this.root.querySelector('.he-stage ' + sel(id)), p = this.center(el); this.L[id] = { x: p.x, y: p.y, s: 1, o: 1 }; }
    return this.L[id];
  }

  refresh(keepVals) {
    const root = this.root, it = HUD_ITEMS.find((i) => i.id === this.cur), c = this.L[this.cur] || { s: 1, o: 1 };
    root.querySelectorAll('.he-stage .tb').forEach((b) => b.classList.toggle('he-sel', b.classList.contains(this.cur)));
    root.querySelector('#he-name').textContent = it.label.toUpperCase();
    if (!keepVals) { root.querySelector('#he-size').value = c.s || 1; root.querySelector('#he-op').value = c.o == null ? 1 : c.o; }
    root.querySelector('#he-sv').textContent = Math.round((parseFloat(root.querySelector('#he-size').value) || 1) * 100) + '%';
    root.querySelector('#he-ov').textContent = Math.round((parseFloat(root.querySelector('#he-op').value) || 1) * 100) + '%';
  }

  close(saveIt) {
    if (saveIt) {
      SAVE.settings.hud = this.L; save();
      const hud = document.getElementById('hud'); applyLayout(hud, this.L);
    }
    this.open_ = false; this.root.classList.remove('on'); Audio.play(saveIt ? 'pickup' : 'back');
  }
}
