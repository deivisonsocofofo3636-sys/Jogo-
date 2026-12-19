// Constantes e dados do jogo (balanceamento, armas, personagens, zona).

export const MATCH_SIZES = [10, 25, 50]; // jogadores por partida (você + bots)

export const MAP = { size: 2048, half: 1024, seg: 256, coast: 850, playR: 960 };

// pr = limite de pixel ratio, scale = multiplicador de resolução.
export const QUALITY = {
  low:    { label: 'Baixo', cap: 1.0,  scale: 0.72, shadows: 0,    trees: 0.32, rocks: 0.4, fog: 430, clouds: 0, rain: 350 },
  medium: { label: 'Médio', cap: 1.25, scale: 1.0,  shadows: 1024, trees: 0.62, rocks: 0.7, fog: 680, clouds: 1, rain: 700 },
  high:   { label: 'Alto',  cap: 1.75, scale: 1.0,  shadows: 2048, trees: 1.0,  rocks: 1.0, fog: 950, clouds: 1, rain: 1000 },
};

export const CHARACTERS = [
  { id: 0, name: 'Rafa',  role: 'Vanguarda', skin: '#e0ac86', hair: '#2b1e16', style: 'short', acc: 'cap',     build: 1.0 },
  { id: 1, name: 'Nina',  role: 'Sombra',    skin: '#8d5a3b', hair: '#121212', style: 'pony',  acc: 'goggles', build: 0.93 },
  { id: 2, name: 'Kaito', role: 'Ferro',     skin: '#f0c8a0', hair: '#1a1a1a', style: 'spiky', acc: 'bandana', build: 1.05 },
  { id: 3, name: 'Luna',  role: 'Lince',     skin: '#c98e66', hair: '#d6422f', style: 'bob',   acc: 'none',    build: 0.95 },
];

export const OUTFITS = [
  { id: 0, name: 'Padrão Urbano', jacket: '#3f9a4a', pants: '#4b5d78', accent: '#ff8a1f', price: 0 },
  { id: 1, name: 'Neve Ártica',   jacket: '#e8f2fa', pants: '#6f8fb5', accent: '#2fb4ff', price: 300 },
  { id: 2, name: 'Rubro Sangue',  jacket: '#d52a35', pants: '#2c3042', accent: '#ffd23a', price: 450 },
  { id: 3, name: 'Ouro Velho',    jacket: '#e0a82e', pants: '#6b4a2b', accent: '#fff4dc', price: 700 },
  { id: 4, name: 'Noite Neon',    jacket: '#5a3bd6', pants: '#2a2f6a', accent: '#2de2c4', price: 800 },
  { id: 5, name: 'Camuflagem',    jacket: '#6f8f34', pants: '#566b2a', accent: '#d6e06a', price: 350 },
  { id: 6, name: 'Areia do Deserto', jacket: '#d9b46a', pants: '#8a6a3c', accent: '#2f7f9a', price: 500 },
  { id: 7, name: 'Rosa Choque',   jacket: '#f0479a', pants: '#3a2f5c', accent: '#ffe14a', price: 550 },
  { id: 8, name: 'Oceano',        jacket: '#1fa7c9', pants: '#1f3d63', accent: '#ffffff', price: 600 },
  { id: 9, name: 'Chama Viva',    jacket: '#ff6a1a', pants: '#3b2a24', accent: '#ffd23a', price: 900 },
];

export const CHUTES = [
  { id: 0, name: 'Clássico',    colors: ['#e9e9e4', '#d9532b'], price: 0 },
  { id: 1, name: 'Esmeralda',   colors: ['#1f8f5a', '#e8f0e0'], price: 200 },
  { id: 2, name: 'Pôr do Sol',  colors: ['#f08a2a', '#7a2d6b'], price: 250 },
  { id: 3, name: 'Preto Fosco', colors: ['#25272b', '#c9a227'], price: 400 },
  { id: 4, name: 'Aurora',      colors: ['#2de2c4', '#7a3bd6'], price: 450 },
  { id: 5, name: 'Bandeira',    colors: ['#2fb34a', '#ffd23a'], price: 500 },
  { id: 6, name: 'Brasa',       colors: ['#e0382c', '#25272b'], price: 650 },
];

export const WEAPONS = {
  viper:   { name: 'Víbora P9',   type: 'Pistola',          ammo: 'light',  dmg: 20, rof: 0.26, mag: 12, reload: 1.3, spread: 0.010, range: 110, auto: false, pellets: 1, rarity: 0, snd: 'pistol',  zoom: 1.35, rank: 1 },
  zumbido: { name: 'Zumbido SX',  type: 'Submetralhadora',  ammo: 'light',  dmg: 13, rof: 0.07, mag: 30, reload: 1.8, spread: 0.028, range: 80,  auto: true,  pellets: 1, rarity: 0, snd: 'smg',     zoom: 1.35, rank: 2 },
  aurora:  { name: 'Aurora AR-7', type: 'Fuzil de assalto', ammo: 'medium', dmg: 21, rof: 0.10, mag: 30, reload: 2.1, spread: 0.016, range: 180, auto: true,  pellets: 1, rarity: 1, snd: 'rifle',   zoom: 1.6,  rank: 4 },
  trovao:  { name: 'Trovão 12',   type: 'Escopeta',         ammo: 'shell',  dmg: 11, rof: 0.80, mag: 6,  reload: 2.4, spread: 0.075, range: 42,  auto: false, pellets: 8, rarity: 1, snd: 'shotgun', zoom: 1.3,  rank: 3 },
  pioneiro:{ name: 'Pioneiro R-44', type: 'Revólver',        ammo: 'heavy',  dmg: 46, rof: 0.55, mag: 6,  reload: 2.2, spread: 0.008, range: 130, auto: false, pellets: 1, rarity: 1, snd: 'revolver', zoom: 1.35, rank: 3 },
  corvo:   { name: 'Corvo DM-9',  type: 'Fuzil de precisão', ammo: 'medium', dmg: 38, rof: 0.38, mag: 10, reload: 2.3, spread: 0.005, range: 300, auto: false, pellets: 1, rarity: 1, snd: 'dmr',     zoom: 2.4,  rank: 4 },
  ceifador:{ name: 'Ceifador LMG', type: 'Metralhadora',     ammo: 'medium', dmg: 19, rof: 0.09, mag: 60, reload: 4.4, spread: 0.032, range: 170, auto: true,  pellets: 1, rarity: 2, snd: 'lmg',     zoom: 1.4,  rank: 4.5 },
  falcao:  { name: 'Falcão S-50', type: 'Sniper',           ammo: 'heavy',  dmg: 82, rof: 1.40, mag: 5,  reload: 3.0, spread: 0.002, range: 450, auto: false, pellets: 1, rarity: 2, snd: 'sniper',  zoom: 3.4,  rank: 5 },
};

export const AMMO = {
  light:  { name: 'Munição leve',    pack: 30, max: 180, color: '#f2c230' },
  medium: { name: 'Munição média',   pack: 30, max: 150, color: '#e8903a' },
  shell:  { name: 'Cartuchos',       pack: 8,  max: 40,  color: '#d9534f' },
  heavy:  { name: 'Munição pesada',  pack: 5,  max: 30,  color: '#9a7bd9' },
};

export const RARITY = [
  { name: 'Comum', color: '#b8c0c8' },
  { name: 'Rara',  color: '#3aa0ff' },
  { name: 'Épica', color: '#c25bff' },
];

export const ARMOR = {
  vest:   [null, { name: 'Colete Nv.1', abs: 0.30, dur: 50 }, { name: 'Colete Nv.2', abs: 0.45, dur: 80 }, { name: 'Colete Nv.3', abs: 0.60, dur: 110 }],
  helmet: [null, { name: 'Capacete Nv.1', red: 0.15 }, { name: 'Capacete Nv.2', red: 0.30 }, { name: 'Capacete Nv.3', red: 0.45 }],
};

export const CONSUMABLES = {
  bandage: { name: 'Bandagem',   time: 2.2, heal: 15,  cap: 75,  max: 8, color: '#e8e8e8' },
  medkit:  { name: 'Kit médico', time: 4.5, heal: 100, cap: 100, max: 3, color: '#e0463c' },
  energy:  { name: 'Energético', time: 1.8, heal: 0,   cap: 100, max: 4, color: '#2de2c4' },
  grenade: { name: 'Granada',    time: 0,   heal: 0,   cap: 100, max: 4, color: '#ff9a2e' },
};

// Cada fase: espera (s) antes de fechar, duração do fechamento, raio final, dano/s fora da zona.
export const ZONE_PHASES = [
  { wait: 110, shrink: 60, r: 600, dmg: 1.5 },
  { wait: 50,  shrink: 50, r: 360, dmg: 3 },
  { wait: 40,  shrink: 40, r: 200, dmg: 5 },
  { wait: 30,  shrink: 35, r: 100, dmg: 8 },
  { wait: 25,  shrink: 30, r: 40,  dmg: 12 },
  { wait: 20,  shrink: 25, r: 6,   dmg: 20 },
];

export const BOT_NAMES = ['Lobo', 'Sombra', 'Tigre', 'Falcão', 'Fênix', 'Titã', 'Cobra', 'Ônix', 'Raio', 'Zeca', 'Vento', 'Dani', 'Brasa', 'Corvo', 'Trovão', 'Gelo', 'Pantera', 'Jaguar', 'Bruma', 'Cometa', 'Rocha', 'Duna', 'Faísca', 'Lince', 'Mamba', 'Nimbus', 'Orca', 'Pixel', 'Quasar', 'Rubi', 'Safira', 'Tufão'];

export const TIPS = [
  'Toque no mapa durante o voo para marcar o local de pouso.',
  'Mergulhe empurrando o joystick para frente; abra o paraquedas a tempo.',
  'Construções têm loot: entre pelas portas.',
  'A zona azul causa dano crescente. Fique dentro do círculo.',
  'Colete e capacete absorvem dano. Use o inventário para curar.',
  'Veículos são rápidos, mas chamam atenção.',
  'Tiros na cabeça causam muito mais dano.',
  'Granadas explodem após 2,5 s: jogue de trás de uma parede.',
  'Complete as missões diárias no Perfil para ganhar moedas e XP.',
  'Na chuva e na névoa a visão diminui: use o som para achar inimigos.',
  'A moto é a mais rápida, mas não protege você dos tiros.',
  'Com teclado e mouse: WASD move, clique atira, botão direito mira e a roda troca de arma.',
  'Baús, cofres e suprimentos aéreos têm as melhores armas e acessórios. Fique perto até terminar de abrir.',
  'Silenciador abafa o tiro e esconde seu clarão; a mira melhora a precisão e dá zoom.',
  'No Esquadrão, seus aliados verdes seguem você. Fogo amigo não causa dano.',
  'No modo Zumbis, cada onda traz mais inimigos. Entre uma onda e outra há suprimentos no chão.',
  'Cada personagem tem uma habilidade própria: veja em Personagem.',
  'Toque no rosto sorridente (ou tecla B) para fazer um emote. Mexer-se cancela.',
  'A bússola no topo mostra o rumo, a zona azul e os suprimentos que caem.',
  'Abra o Cofre no menu: um prêmio grátis a cada 20 horas.',
];

// ---- v0.5.0: modos de jogo, habilidades, acessórios e emotes ----
export const MODES = {
  br:     { id: 'br',     name: 'Battle Royale',   desc: 'Salte do avião, saqueie e seja o último vivo.', drop: true,  zone: true,  sizes: true, ranked: true },
  squad:  { id: 'squad',  name: 'Squad 4x4',       desc: 'Você e 3 aliados contra 4 inimigos. Vence o último esquadrão de pé.', drop: true, zone: true, bots: 7, teams: true, ranked: true },
  zombie: { id: 'zombie', name: 'Zumbi',           desc: 'Noite na cidade: sobreviva a ondas de zumbis cada vez maiores.', drop: false, zone: false, bots: 0, night: true },
  train:  { id: 'train',  name: 'Campo de treino', desc: 'Alvos, todas as armas e veículos à mão. Sem risco e sem pressa.', drop: false, zone: false, bots: 0, revive: true, infAmmo: true },
  free:   { id: 'free',   name: 'Modo livre',      desc: 'Explore a ilha inteira sem inimigos, com loot e veículos.', drop: false, zone: false, bots: 0, revive: true },
};
export const MODE_LIST = ['br', 'squad', 'zombie', 'train', 'free'];

// Habilidade passiva de cada personagem (índice = id do personagem).
export const ABILITIES = [
  { name: 'Corrida Tática', desc: '+7% de velocidade ao andar e correr', spd: 1.07 },
  { name: 'Passo Sombrio',  desc: 'Tiros e passos 40% mais silenciosos para os inimigos', quiet: 0.6 },
  { name: 'Pele de Ferro',  desc: 'Recebe 10% menos dano', armor: 0.9 },
  { name: 'Mãos Rápidas',   desc: 'Recarrega 20% mais rápido', reload: 0.8 },
];

// Acessórios de arma (um de cada por arma). ok(arma) diz se encaixa.
export const ATTACH = {
  silencer: { name: 'Silenciador',          color: '#9aa3b0', desc: 'Tiro 70% mais silencioso, sem clarão. -8% de dano.', ok: (d) => !['shotgun', 'sniper', 'revolver'].includes(d.snd) },
  sight:    { name: 'Mira holográfica',     color: '#3fe0ff', desc: 'Mira em 2× e 22% menos espalhamento.',               ok: (d) => d.snd !== 'sniper' },
  mag:      { name: 'Carregador ampliado',  color: '#f2c230', desc: '+50% de capacidade do carregador.',                  ok: (d) => d.snd !== 'revolver' },
};

export const EMOTES = [
  { id: 'dance', name: 'Dançar' },
  { id: 'wave',  name: 'Acenar' },
  { id: 'cheer', name: 'Comemorar' },
  { id: 'flex',  name: 'Pose forte' },
];

// Suprimentos aéreos (só nos modos com zona)
export const AIRDROP = { first: 85, every: 140, max: 3 };
