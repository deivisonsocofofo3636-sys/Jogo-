// Dados do Passe de Temporada: 50 níveis, trilha grátis e premium. Só dados (sem lógica de save).
export const PASS_LEVELS = 50;
export const PASS_PREMIUM_COST = 500; // diamantes
export const PASS_LEVEL_COST = 40;    // diamantes por nível comprado
export const passNeed = (lvl) => 120 + 8 * (lvl - 1); // XP do passe para subir do nível lvl-1 ao nível lvl

// Temporadas de 90 dias a partir de 01/12/2026. Ao virar a temporada o passe recomeça (itens já ganhos ficam).
export const SEASON_START = new Date(2026, 11, 1).getTime();
export const SEASON_DAYS = 90;
export const SEASON_NAMES = ['Zona Vermelha', 'Gelo Eterno', 'Ouro Fundido', 'Maré Negra', 'Tempestade Solar', 'Última Chama'];

const g = (n) => ({ t: 'gold', n }), d = (n) => ({ t: 'gem', n }), it = (k) => ({ t: 'item', k });

// recompensas especiais por nível (os demais níveis dão ouro crescente)
const FREE = {
  2: [d(5)], 3: [it('emote:shrug')], 5: [d(10)], 8: [it('outfit:12')], 10: [d(10), g(300)], 12: [g(400)], 15: [it('chute:8')], 18: [d(10)],
  20: [d(15), g(500)], 25: [d(15)], 30: [g(1000)], 35: [d(20)], 40: [d(30)], 45: [g(1200)], 50: [d(40), g(1500)],
};
const PREM = {
  1: [d(50)], 5: [d(20)], 7: [g(500)], 10: [d(20), g(400)], 12: [g(700)], 15: [d(20)], 16: [g(900)], 20: [it('outfit:15'), d(20)],
  25: [it('wskin:6')], 30: [it('char:7'), d(25)], 35: [it('pack:6')], 40: [it('outfit:16'), d(30)], 45: [d(60), g(1500)], 50: [it('outfit:17'), d(100)],
};
export const passRewards = (lvl, track) => (track === 'prem' ? PREM[lvl] || [g(150 + 10 * lvl)] : FREE[lvl] || [g(80 + 6 * lvl)]);

// onde um item aparece no passe (para "como conseguir")
export function passLocate(key) {
  for (let l = 1; l <= PASS_LEVELS; l++) { for (const tr of ['free', 'prem']) for (const r of passRewards(l, tr === 'free' ? 'free' : 'prem')) if (r.t === 'item' && r.k === key) return { lvl: l, track: tr }; }
  return null;
}
