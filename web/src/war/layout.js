// Guerra do Dragão: planta da base aérea no oceano. Só números (sem Three.js nem DOM): o jogo desenha
// a partir daqui e o servidor usa os mesmos dados para conferir movimento, tiros e dano.
export const WAR = { DECK: 14, CDECK: 18, FLOOR: -40, TIME: 300, LIMIT: 640, SEA_R: 3000 };
export const PLATFORM = { x0: -270, x1: 270, z0: -150, z1: 150 };
export const CARRIER = { x0: -160, x1: 170, z0: 205, z1: 268 };
export const BRIDGES = [-80, 80].map((x) => ({ x, hw: 7, z0: PLATFORM.z1, z1: CARRIER.z0 }));
export const RUNWAY = { x0: -255, x1: 255, z: -100, w: 50 };
export const ISLAND = { x0: 30, x1: 74, z0: 250, z1: 266, h: 20 }; // torre do porta-aviões
export const HANGARS = [-205, -135, 135, 205].map((x) => ({ x, z0: 62, z1: 108, hw: 26, h: 13 }));
export const TOWERS = [{ x: -62, z: 92, h: 40 }, { x: 62, z: 92, h: 40 }];
export const HQ = { x: 0, z: 114, hw: 20, hd: 13, h: 10 };
// contêineres de cobertura: [x, z, comprimentoX, larguraZ, altura, cor]
export const BLOCKS = [
  [-100, 24, 12, 5, 5, 0], [-97, 30, 12, 5, 5, 1], [-100, 24, 12, 5, 10, 2], [102, 22, 12, 5, 5, 3], [106, -12, 5, 12, 5, 0], [-152, -14, 5, 12, 5, 1],
  [152, -14, 12, 5, 5, 2], [-44, -44, 12, 5, 5, 3], [46, -48, 12, 5, 5, 1], [0, 48, 12, 5, 5, 0], [-232, 28, 5, 12, 5, 2], [232, 32, 5, 12, 5, 3],
  [-172, 128, 12, 5, 5, 0], [176, 130, 12, 5, 5, 1], [-52, -12, 5, 5, 3, 4], [58, 6, 5, 5, 3, 4], [-124, -48, 5, 5, 3, 4], [128, 44, 5, 5, 3, 4],
];
// torretas antiaéreas, caças prontos para voar e jipes
export const TURRETS = [[-250, -136], [250, -136], [-252, 42], [252, 44], [-142, 253], [150, 222]].map(([x, z]) => ({ x, z }));
export const JETS = [{ x: -222, z: -112 }, { x: -222, z: -88 }, { x: -118, z: 232 }, { x: -52, z: 232 }].map((j) => ({ ...j, yaw: -Math.PI / 2 }));
export const JEEPS = [{ x: -30, z: -30, yaw: 0 }, { x: 30, z: -30, yaw: 0 }, { x: -186, z: 22, yaw: -Math.PI / 2 }, { x: 186, z: 22, yaw: Math.PI / 2 }];
export const DRAGON_START = { x: 0, z: -380, yaw: Math.PI }; // no mar, de frente para a base

const M = 2.5; // folga além da borda (o guarda-corpo segura quem anda)
export function surfaceAt(x, z) {
  const P = PLATFORM, C = CARRIER;
  if (x >= P.x0 - M && x <= P.x1 + M && z >= P.z0 - M && z <= P.z1 + M) return WAR.DECK;
  if (x >= C.x0 - M && x <= C.x1 + M && z >= C.z0 - M && z <= C.z1 + M) return WAR.CDECK;
  for (const b of BRIDGES) if (Math.abs(x - b.x) <= b.hw + M && z > b.z0 && z < b.z1) return WAR.DECK + ((z - b.z0) / (b.z1 - b.z0)) * (WAR.CDECK - WAR.DECK);
  return WAR.FLOOR;
}
export const onDeck = (x, z) => surfaceAt(x, z) > 0;

export const arenaTerrain = { getHeight: surfaceAt, slope: () => 0 };

// caixas de colisão: [x0, z0, x1, z1, y0, y1]
export function arenaBoxes() {
  const out = [], P = PLATFORM, C = CARRIER, D = WAR.DECK, CD = WAR.CDECK, t = 0.4;
  const add = (x0, z0, x1, z1, y0, y1) => out.push([x0, z0, x1, z1, y0, y1]);
  // guarda-corpos (com abertura nas pontes)
  const gaps = (z, x0, x1, y) => { let a = x0; for (const b of BRIDGES) { add(a, z - t / 2, b.x - b.hw, z + t / 2, y, y + 1.15); a = b.x + b.hw; } add(a, z - t / 2, x1, z + t / 2, y, y + 1.15); };
  add(P.x0, P.z0 - t / 2, P.x1, P.z0 + t / 2, D, D + 1.15); gaps(P.z1, P.x0, P.x1, D);
  add(P.x0 - t / 2, P.z0, P.x0 + t / 2, P.z1, D, D + 1.15); add(P.x1 - t / 2, P.z0, P.x1 + t / 2, P.z1, D, D + 1.15);
  gaps(C.z0, C.x0, C.x1, CD); add(C.x0, C.z1 - t / 2, C.x1, C.z1 + t / 2, CD, CD + 1.15);
  add(C.x0 - t / 2, C.z0, C.x0 + t / 2, C.z1, CD, CD + 1.15); add(C.x1 - t / 2, C.z0, C.x1 + t / 2, C.z1, CD, CD + 1.15);
  for (const b of BRIDGES) for (const s of [-1, 1]) add(b.x + s * b.hw - t / 2, b.z0, b.x + s * b.hw + t / 2, b.z1, D, CD + 1.15);
  for (const h of HANGARS) { add(h.x - h.hw, h.z1 - 1, h.x + h.hw, h.z1, D, D + h.h); add(h.x - h.hw, h.z0, h.x - h.hw + 1, h.z1, D, D + h.h); add(h.x + h.hw - 1, h.z0, h.x + h.hw, h.z1, D, D + h.h); }
  for (const w of TOWERS) add(w.x - 4.5, w.z - 4.5, w.x + 4.5, w.z + 4.5, D, D + w.h + 8);
  add(HQ.x - HQ.hw, HQ.z - HQ.hd, HQ.x + HQ.hw, HQ.z + HQ.hd, D, D + HQ.h);
  for (const [x, z, w, d, h] of BLOCKS) add(x - w / 2, z - d / 2, x + w / 2, z + d / 2, D, D + h);
  add(ISLAND.x0, ISLAND.z0, ISLAND.x1, ISLAND.z1, CD, CD + ISLAND.h);
  return out;
}

// pontos de chegada dos combatentes (no meio da base)
export function spawnPoints() {
  const out = [];
  for (const z of [4, -16, 24]) for (let i = 0; i < 16; i++) out.push({ x: -90 + i * 12, z, yaw: 0 });
  for (let i = 0; i < 6; i++) out.push({ x: -30 + i * 12, z: 222, yaw: 0 });
  return out;
}

// ---- equilíbrio ----
export const bossMax = (n) => 14000 + 2200 * n;
export const ARMOR_K = 0.35; // o couro do dragão segura balas comuns; torretas e caças furam inteiro
export const DMG = { turret: 34, jet: 26, missile: 450 };
export const DRAGON_K = 0.3; // ataques do dragão no evento (os combatentes precisam durar)
export const AREA_K = { tail: 0.48, roar: 0.55, land: 0.6 }; // golpes em área menores, para a equipe poder sair de perto
export const JET_HP = 160, TURRET_HP = 220, JET_BACK = 20, TURRET_BACK = 25;
export const STORM = { cd: 14, strikes: 9, spread: 55, radius: 16, delay: 1.5, dmg: 45 };
export const WAVE = { cd: 24, delay: 1.3, speed: 110, half: 85, range: 760, dmg: 35, push: 22 };

// ---- o segredo e o roteiro (o jogo e o servidor usam os mesmos números) ----
export const SPOT = { x: -717, z: 391, radius: 70, chance: 0.001 };
export const ATK = {
  cd: { bite: 2, tail: 5, roar: 12 }, dur: { bite: 1.5, tail: 1.8, roar: 2.5, jump: 0.9, land: 1.1 },
  bite: { at: 0.62, ahead: 170, r: 68, dmg: 160 },
  tail: { at: 0.95, r: 360, dmg: 90, knock: 45 },
  roar: { at: 0.7, r: 470, dmg: 30, knock: 55 },
  land: { r: 170, dmg: 85, knock: 40 },
  step: { every: 0.65, r: 55, dmg: 45 },
  breath: { every: 0.15, dmg: 12, max: 5, range: 900 },
};
export const CINE = { transform: 11.4, freeze: 3.1, intro: 10.5, end: 4.5 }; // segundos
