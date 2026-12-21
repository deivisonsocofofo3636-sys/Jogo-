// Eventos temporários: giram a cada 14 dias (sempre há um ativo). Fichas, desafios, trilha grátis, loja de troca e ofertas.
export const EVENT_EPOCH = new Date(2026, 11, 14).getTime(); // segunda-feira
export const EVENT_DAYS = 14;
const g = (n) => ({ t: 'gold', n }), d = (n) => ({ t: 'gem', n }), tk = (n) => ({ t: 'tok', n }), it = (k) => ({ t: 'item', k }), px = (n) => ({ t: 'pxp', n });

// stat de desafio: matches | kills | wins | dmg | top5
const CH = (a, b, c, e) => [
  { id: 'c1', txt: `Jogue ${a} partidas`, stat: 'matches', goal: a, r: [tk(15), g(200)] },
  { id: 'c2', txt: `Elimine ${b} jogadores`, stat: 'kills', goal: b, r: [tk(25), g(300)] },
  { id: 'c3', txt: `Cause ${c} de dano`, stat: 'dmg', goal: c, r: [tk(20), px(80)] },
  { id: 'c4', txt: e === 1 ? 'Vença uma partida' : `Vença ${e} partidas`, stat: 'wins', goal: e, r: [tk(40), d(10)] },
];
const TRACK = (item) => [
  { at: 10, r: [g(200)] }, { at: 25, r: [d(10)] }, { at: 50, r: [g(500), px(100)] }, { at: 90, r: [d(20)] }, { at: 140, r: [item ? it(item) : g(1200)] }, { at: 200, r: [d(40), g(1000)] },
];
export const EVENTS = [
  { id: 'inverno', name: 'Operação Inverno', sub: 'A Zona congelou. Sobreviva ao frio e junte Flocos.', tok: 'Flocos', color: '#7fe0ff', challenges: CH(4, 15, 1500, 1), track: TRACK('chute:9'),
    shop: [
      { id: 's1', k: 'outfit:13', cost: 60 }, { id: 's2', k: 'wskin:7', cost: 80 }, { id: 's3', k: 'chute:9', cost: 45 },
      { id: 's4', r: [g(600)], cost: 15, limit: 5 }, { id: 's5', r: [d(10)], cost: 30, limit: 3 }, { id: 's6', r: [px(150)], cost: 20, limit: 3 },
    ],
    offers: [
      { id: 'o1', name: 'Kit Polar', desc: 'Roupa Inverno Polar + Paraquedas Fogo e Gelo', items: ['outfit:13', 'chute:9'], price: { cur: 'd', n: 220 } },
      { id: 'o2', name: 'Ouro de Inverno', desc: '3000 de Ouro por tempo limitado', r: [g(3000)], price: { cur: 'd', n: 120 } },
    ] },
  { id: 'tesouro', name: 'Caça ao Tesouro', sub: 'Moedas Antigas estão espalhadas pela Zona. Junte todas.', tok: 'Moedas Antigas', color: '#f5c542', challenges: CH(5, 20, 2000, 1), track: TRACK('wskin:9'),
    shop: [
      { id: 's1', k: 'outfit:18', cost: 70 }, { id: 's2', k: 'chute:11', cost: 45 }, { id: 's3', k: 'wskin:9', cost: 80 }, { id: 's4', k: 'pack:8', cost: 50 },
      { id: 's5', r: [g(800)], cost: 18, limit: 5 }, { id: 's6', r: [d(12)], cost: 35, limit: 3 },
    ],
    offers: [
      { id: 'o1', name: 'Kit Tigre', desc: 'Roupa, mochila e paraquedas Tigre', items: ['outfit:18', 'pack:8', 'chute:11'], price: { cur: 'd', n: 300 } },
      { id: 'o2', name: 'Cofre do Tesouro', desc: '5000 de Ouro por tempo limitado', r: [g(5000)], price: { cur: 'd', n: 190 } },
    ] },
  { id: 'festival', name: 'Festival da Zona', sub: 'Fichas, neon e muita festa. Troque suas Fichas por prêmios.', tok: 'Fichas', color: '#ff4fa0', challenges: CH(3, 12, 1200, 1), track: TRACK('pack:5'),
    shop: [
      { id: 's1', k: 'outfit:19', cost: 70 }, { id: 's2', k: 'pack:5', cost: 60 }, { id: 's3', r: [g(700)], cost: 16, limit: 5 },
      { id: 's4', r: [d(10)], cost: 30, limit: 3 }, { id: 's5', r: [px(200)], cost: 25, limit: 3 }, { id: 's6', r: [g(1000)], cost: 25, limit: 3 },
    ],
    offers: [
      { id: 'o1', name: 'Kit Festival', desc: 'Roupa Festival + Mochila Neon', items: ['outfit:19', 'pack:5'], price: { cur: 'd', n: 200 } },
      { id: 'o2', name: 'Chuva de Ouro', desc: '4000 de Ouro por tempo limitado', r: [g(4000)], price: { cur: 'd', n: 160 } },
    ] },
];
// onde um item aparece nos eventos
export function eventLocate(key) { for (const e of EVENTS) for (const s of e.shop) if (s.k === key) return { ev: e, cost: s.cost }; for (const e of EVENTS) for (const t of e.track) for (const r of t.r) if (r.t === 'item' && r.k === key) return { ev: e, cost: 0, track: t.at }; return null; }
