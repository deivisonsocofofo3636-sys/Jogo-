// Mira: opções salvas, aplicação no HUD e na prévia das configurações, e cálculo da abertura dinâmica.
export const XH_DEFAULT = { xStyle: 'cross', xColor: '#ffffff', xSize: 1, xOp: 1, xDyn: true, xHit: true, xEnemy: true };
export const XH_STYLES = [['cross', 'Cruz'], ['cd', 'Cruz e ponto'], ['dot', 'Ponto'], ['ring', 'Círculo']];
export const XH_COLORS = ['#ffffff', '#5cff7a', '#33e0ff', '#ffe14a', '#ff9a2e', '#ff5ac8'];
export const XH_HTML = '<i></i><i></i><i></i><i></i><b></b><s></s>';
const STYLE_IDS = XH_STYLES.map((s) => s[0]);

// Aplica estilo, cor, tamanho e opacidade em um elemento .xh (mira do HUD ou prévia).
export function applyXhair(el, S) {
  const st = STYLE_IDS.includes(S.xStyle) ? S.xStyle : 'cross';
  for (const id of STYLE_IDS) el.classList.toggle('x-' + id, id === st);
  el.style.setProperty('--xc', /^#[0-9a-f]{6}$/i.test(S.xColor) ? S.xColor : '#ffffff');
  el.style.setProperty('--xs', String(Math.min(2, Math.max(0.5, +S.xSize || 1))));
  el.style.setProperty('--xo', String(Math.min(1, Math.max(0.25, +S.xOp || 1))));
  el.classList.toggle('nohit', !S.xHit);
}

// Espalhamento angular (rad) do próximo tiro. Mesma regra do combate: parado e agachado fecha, correndo e no ar abre.
export function spreadRad(p, scoped) {
  const d = p.wdef; if (!d) return 0.01;
  let s = d.spread * (scoped ? 0.4 : 1) * (p.weapon && p.weapon.att && p.weapon.att.sight ? 0.78 : 1);
  if (p.prone) s *= 0.5; else if (p.crouch) s *= 0.65; if (p.speed > 5.5) s *= 1.6; else if (p.speed > 0.5) s *= 1.2; if (!p.onGround) s *= 2.5;
  return s;
}

// Abertura da mira em pixels (distância do centro até a ponta interna de cada traço).
export function targetGap(p, scoped, fovDeg, viewH, dyn) {
  const base = 4;
  if (!dyn || !p.wdef) return base + 2;
  const pxPerRad = (viewH / 2) / Math.tan((fovDeg * Math.PI) / 360);
  return Math.min(70, base + spreadRad(p, scoped) * pxPerRad + (p.recoil || 0) * 7);
}
