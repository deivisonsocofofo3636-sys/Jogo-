// Marcação HTML das telas (menu, personalizar, loja, configurações, carregamento, HUD, resultado).
import { XH_HTML } from './xhair.js';
export const ICON = {
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  bag: '<svg viewBox="0 0 24 24"><path d="M6 8h12l1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  jump: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  crouch: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/><path d="M6 19h12"/></svg>',
  ice: '<svg viewBox="0 0 24 24"><path d="M5 20V8l3-3 3 3v12M11 20V5l3-3 3 3v15M17 20v-9l2-2 2 2v9"/><path d="M3 20h19"/></svg>',
  shoulder: '<svg viewBox="0 0 24 24"><path d="M7 8h11l-3-3M17 16H6l3 3"/></svg>',
  prone: '<svg viewBox="0 0 24 24"><circle cx="5" cy="14" r="2"/><path d="M8 15h9l3 2M8 15l4-3h4"/><path d="M3 20h18"/></svg>',
  reload: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 6.1"/><path d="M20 4v7h-7"/></svg>',
  scope: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6.5"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/></svg>',
  fire: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>',
  plane: '<svg viewBox="0 0 24 24"><path d="M2 13l9-2 3-8 2 1-1 7 6 2 1 2-8-1-3 5-2-1 1-5-8-1z"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  chute: '<svg viewBox="0 0 24 24"><path d="M3 11a9 9 0 0 1 18 0c-1.5-1.3-3-1.3-4.5 0-1.5-1.3-3-1.3-4.5 0-1.5-1.3-3-1.3-4.5 0C6 9.7 4.5 9.7 3 11z"/><path d="M5 12l7 8M12 12v8M19 12l-7 8"/></svg>',
  car: '<svg viewBox="0 0 24 24"><path d="M3 15l1.6-5.5h14.8L21 15v4h-3v-2H6v2H3z"/><circle cx="7.5" cy="15" r="1"/><circle cx="16.5" cy="15" r="1"/></svg>',
  heal: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>',
  shop: '<svg viewBox="0 0 24 24"><path d="M4 8h16l-1 12H5z"/><path d="M8 8a4 4 0 0 1 8 0"/></svg>',
  smile: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.2c1 1.4 2.2 2 3.5 2s2.5-.6 3.5-2"/><path d="M9 9.5h.01M15 9.5h.01"/></svg>',
  chest: '<svg viewBox="0 0 24 24"><path d="M3.5 11V8a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3v3"/><rect x="3.5" y="11" width="17" height="8.5" rx="1.5"/><path d="M3.5 14.5h17M12 12.5v4"/></svg>',
  target: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
  medal: '<svg viewBox="0 0 24 24"><circle cx="12" cy="14.5" r="5.5"/><path d="M8.5 9.5L6 3h4l2 4 2-4h4l-2.5 6.5"/></svg>',
  trophy: '<svg viewBox="0 0 24 24"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3 3 0 0 0 7 10.5M17 6h3v1.5a3 3 0 0 1-3 3"/><path d="M12 14v4M8.5 20h7"/></svg>',
  chart: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  shirt: '<svg viewBox="0 0 24 24"><path d="M8 3L3 6l2 4 3-1v11h8V9l3 1 2-4-5-3c-.5 1.6-2 2.4-4 2.4S8.5 4.6 8 3z"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2L5 14h6l-1 8 8-12h-6z"/></svg>',
  gem: '<svg viewBox="0 0 24 24"><path d="M6 4h12l4 5-10 11L2 9z"/><path d="M2 9h20M9 4l-2 5 5 11 5-11-2-5"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6.5L20.5 7"/></svg>',
  token: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 7.5v9M7.5 12h9"/></svg>',
  gun: '<svg viewBox="0 0 24 24"><path d="M2 9h13l2-2h5v4h-4l-1 2h-4l-1 5H8l1-5H2z"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 5h13l-2.5 4L18 13H5"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg>',
  net: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/></svg>',
  gift: '<svg viewBox="0 0 24 24"><rect x="3.5" y="9" width="17" height="11" rx="1.5"/><path d="M3 9h18v-0M12 9v11M12 9c-1-4-5.5-4.5-5.5-2S9 9 12 9zm0 0c1-4 5.5-4.5 5.5-2S15 9 12 9z"/></svg>',
};

const EMBLEM = '<svg class="emblem" viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" class="e1"/><circle cx="32" cy="32" r="17" class="e2"/><path class="e3" d="M32 2v14M32 48v14M2 32h14M48 32h14"/><circle cx="32" cy="32" r="3.2" class="e4"/></svg>';
const LOGO = `<div class="logo">${EMBLEM}<div class="logo-t"><h1>ÚLTIMA<b>ZONA</b></h1><p>BATTLE ROYALE</p></div></div>`;

const EMOTE_BTNS = ''; // preenchido pelo HUD a partir dos emotes equipados (SAVE.emoteSlots)

export const TEMPLATE = `
<div id="rotate"><div>${ICON.back}</div><p>Gire o aparelho para o modo <b>paisagem</b></p></div>
<div id="fade"></div>

<section id="s-boot" class="screen show">${LOGO}<div class="boot-bar"><i id="bootbar"></i></div><small id="boottxt">Iniciando...</small></section>

<section id="s-menu" class="screen">
  <div class="top-row">
    <div class="chip profile pcard2" data-go="profile" role="button" tabindex="0">
      <div class="lv-ring" id="lvring" style="--p:0"><div class="avatar" id="avatar">J</div><em id="lvnum">1</em></div>
      <div class="pc-main">
        <div class="pc-l1"><b id="pname">Jogador</b><span class="rankpill" id="rankpill"></span></div>
        <div class="xpline"><div class="xpbar slim"><i id="xpfill"></i></div><small id="xptxt"></small></div>
        <div class="pstats" id="pstats"></div>
      </div>
    </div>
    <div class="grow"></div>
    <button class="icon-btn mailbtn" data-go="gifts" data-tab="mail" aria-label="Correio">${ICON.mail}<em class="bdg" id="bdg-mail"></em></button>
    <div class="curbar"><div class="chip coins" id="coinchip"><span class="coin spin"></span><b id="coins" class="coins-v">0</b><button class="plus" data-go="shop" data-tab="free" aria-label="Ganhar ouro">${ICON.plus}</button></div><div class="chip gems" id="gemchip"><span class="gem spin"></span><b class="gems-v">0</b><button class="plus" data-go="shop" data-tab="bundles" aria-label="Pacotes e diamantes">${ICON.plus}</button></div></div>
    <button class="icon-btn" data-go="settings" aria-label="Configurações">${ICON.gear}</button>
  </div>
  <div class="menu-left">
    ${LOGO}
    <div id="modepick"><button class="mp-arrow" data-mode="-1" aria-label="Modo anterior">${ICON.back}</button><div class="mp-body"><small>MODO DE JOGO</small><b id="mode-name">BATTLE ROYALE</b><em id="mode-desc"></em></div><button class="mp-arrow next" data-mode="1" aria-label="Próximo modo">${ICON.back}</button></div>
    <nav class="menu-btns">
      <button class="btn primary big" id="btn-play"><span>JOGAR</span><i></i></button>
      <button class="btn big" id="btn-online" data-go="online">${ICON.net}<span>ONLINE</span></button>
    </nav>
    <div class="menu-grid">
      <button class="tile" data-go="custom">${ICON.user}<span>Inventário</span></button>
      <button class="tile" data-go="shop">${ICON.shop}<span>Loja</span><em class="bdg" id="bdg-shop"></em></button>
      <button class="tile" data-go="pass">${ICON.star}<span>Passe</span><em class="bdg" id="bdg-pass"></em></button>
      <button class="tile" data-go="events">${ICON.flag}<span>Eventos</span><em class="bdg" id="bdg-event"></em></button>
      <button class="tile" data-go="profile" data-tab="missions">${ICON.target}<span>Missões</span><em class="bdg" id="bdg-miss"></em></button>
      <button class="tile" data-go="gifts">${ICON.gift}<span>Presentes</span><em class="bdg" id="bdg-gifts"></em></button>
      <button class="tile" data-go="vault">${ICON.chest}<span>Cofre</span><em class="bdg" id="bdg-vault"></em></button>
      <button class="tile" data-go="profile" data-tab="ach">${ICON.medal}<span>Conquistas</span></button>
      <button class="tile" data-go="profile" data-tab="rank">${ICON.trophy}<span>Ranking</span></button>
      <button class="tile" data-go="profile" data-tab="stats">${ICON.user}<span>Perfil</span></button>
    </div>
  </div>
  <div class="rew-stack" id="rew-stack"></div>
  <button class="hero-plate" id="hero-plate" data-go="custom" aria-label="Trocar personagem"><span class="hp-l"><b id="hero-name">Rafa</b><small id="hero-role"></small></span><span class="hp-r">${ICON.shirt}<i>TROCAR</i></span></button>
  <div class="menu-foot"><span>v0.15.0 · Novo visual do boneco</span><div class="sizes" id="sizes"><small>JOGADORES</small><button data-n="10">10</button><button data-n="25">25</button><button data-n="50">50</button></div></div>
</section>

<section id="s-custom" class="screen">
  <div class="top-row"><button class="icon-btn" data-back aria-label="Voltar">${ICON.back}</button><h2>INVENTÁRIO</h2>
    <label class="namefield">${ICON.edit}<input id="inp-name" maxlength="14" autocomplete="off" spellcheck="false" aria-label="Nome no jogo"></label>
    <div class="grow"></div><div class="curbar"><div class="chip coins"><span class="coin"></span><b class="coins-v">0</b></div><div class="chip gems"><span class="gem"></span><b class="gems-v">0</b></div></div></div>
  <div class="side-panel dual">
    <div class="rail" id="tabs-custom"><button data-tab="char" class="on">${ICON.user}<span>Heróis</span></button><button data-tab="outfit">${ICON.shirt}<span>Skins</span></button><button data-tab="wskin">${ICON.gun}<span>Armas</span></button><button data-tab="pack">${ICON.bag}<span>Mochilas</span></button><button data-tab="chute">${ICON.chute}<span>Paraquedas</span></button><button data-tab="emote">${ICON.smile}<span>Emotes</span></button></div>
    <div class="pane"><div class="pane-h"><b id="cat-title">PERSONAGENS</b><small id="cat-count"></small></div><div class="fchips" id="inv-filter"><button class="fchip on" data-f="all">Todos</button><button class="fchip" data-f="own">Meus</button><button class="fchip" data-f="lock">Bloqueados</button></div><div class="cards" id="cards-custom"></div></div>
  </div>
  <div class="plate invplate" id="plate-custom"><div class="pl-top"><span class="rar" id="pc-rar"></span><b id="pc-name">—</b></div><small id="pc-sub"></small><p class="pl-desc" id="pc-desc"></p><div class="ability" id="ability"></div><div class="pl-btns"><button class="btn primary small" id="pc-act" hidden></button><button class="btn small" id="pc-act2" hidden></button></div></div>
  <p class="hint">Arraste o personagem para girar</p>
</section>

<section id="s-shop" class="screen">
  <div class="top-row"><button class="icon-btn" data-back aria-label="Voltar">${ICON.back}</button><h2>LOJA</h2><div class="grow"></div><div class="curbar"><div class="chip coins"><span class="coin"></span><b class="coins-v">0</b></div><div class="chip gems"><span class="gem"></span><b class="gems-v">0</b></div></div></div>
  <div class="side-panel dual" id="shop-panel">
    <div class="rail" id="tabs-shop"><button data-tab="char" class="on">${ICON.user}<span>Heróis</span></button><button data-tab="outfit">${ICON.shirt}<span>Skins</span></button><button data-tab="wskin">${ICON.gun}<span>Armas</span></button><button data-tab="pack">${ICON.bag}<span>Mochilas</span></button><button data-tab="chute">${ICON.chute}<span>Paraquedas</span></button><button data-tab="emote">${ICON.smile}<span>Emotes</span></button><button data-tab="bundles">${ICON.gift}<span>Pacotes</span></button><button data-tab="free">${ICON.star}<span>Grátis</span></button></div>
    <div class="pane"><div class="pane-h"><b id="shop-title">HERÓIS</b><small id="shop-count"></small></div><div class="fchips" id="shop-filter"><button class="fchip on" data-f="all">Todos</button><button class="fchip" data-f="can">Posso comprar</button><button class="fchip" data-f="own">Meus</button><button class="fchip" data-f="lock">À venda</button></div><div class="cards" id="cards-shop"></div></div>
  </div>
  <div class="plate shopplate" id="plate-shop">
    <div class="pl-top"><span class="rar" id="shop-rar"></span><b id="shop-name">—</b></div><small id="shop-sub"></small><p class="pl-desc" id="shop-desc"></p>
    <div class="pricebox"><span class="coin" id="shop-cur"></span><b id="shop-price">0</b><small id="shop-bal"></small></div>
    <button class="btn primary" id="btn-buy">COMPRAR</button>
    <div class="alt" id="shop-alt" hidden><small id="shop-alt-t">Faltam moedas. Ganhe mais:</small><div id="shop-alt-b"></div></div>
  </div>
  <p class="hint">Toque em um item para ver no personagem antes de comprar</p>
</section>

<section id="s-profile" class="screen">
  <div class="top-row"><button class="icon-btn" data-back aria-label="Voltar">${ICON.back}</button><h2>PERFIL</h2><div class="grow"></div><div class="curbar"><div class="chip coins"><span class="coin"></span><b class="coins-v">0</b></div><div class="chip gems"><span class="gem"></span><b class="gems-v">0</b></div></div></div>
  <div class="prof-wrap">
    <aside class="rank-card" id="rank-card"></aside>
    <div class="prof-main">
      <div class="tabs prof-tabs" id="tabs-prof"><button data-tab="stats" class="on">Estatísticas</button><button data-tab="missions">Missões</button><button data-tab="ach">Conquistas</button><button data-tab="rank">Ranking</button><button data-tab="hist">Histórico</button></div>
      <div class="prof" id="prof-body"></div>
    </div>
  </div>
</section>

<section id="s-vault" class="screen">
  <div class="top-row"><button class="icon-btn" data-back aria-label="Voltar">${ICON.back}</button><h2>COFRE</h2><div class="grow"></div><div class="curbar"><div class="chip coins"><span class="coin"></span><b class="coins-v">0</b></div><div class="chip gems"><span class="gem"></span><b class="gems-v">0</b></div></div></div>
  <div class="vault-body">
    <div class="crate-stage"><div id="crate3d" class="crate"><i class="c-lid"></i><i class="c-box"></i><i class="c-lock"></i><i class="c-glow"></i></div><div id="crate-res" class="crate-res"><small>Abra um cofre para ver o prêmio</small></div></div>
    <div class="crate-side">
      <div class="pcard"><h4>COFRE DIÁRIO</h4><p>Um cofre grátis a cada 20 horas.</p><button class="btn gold" id="btn-crate-free"><span id="crate-free-t">ABRIR GRÁTIS</span></button></div>
      <div class="pcard"><h4>COFRE REFORÇADO</h4><p>Mais ouro e muito mais chance de skin, mochila ou paraquedas novo.</p><button class="btn primary" id="btn-crate-buy"><span>ABRIR · 150 de ouro</span></button></div>
      <div class="pcard"><small>Prêmios: ouro, XP e itens da loja (pagos com ouro) que você ainda não tem.</small></div>
    </div>
  </div>
</section>

<section id="s-pass" class="screen">
  <div class="top-row"><button class="icon-btn" data-back aria-label="Voltar">${ICON.back}</button><h2>PASSE DE TEMPORADA</h2><span class="seasonpill" id="pass-season"></span><div class="grow"></div><div class="curbar"><div class="chip coins"><span class="coin"></span><b class="coins-v">0</b></div><div class="chip gems"><span class="gem"></span><b class="gems-v">0</b></div></div></div>
  <div class="pass-head" id="pass-head"></div>
  <div class="pass-wrap" id="pass-wrap"></div>
</section>

<section id="s-events" class="screen">
  <div class="top-row"><button class="icon-btn" data-back aria-label="Voltar">${ICON.back}</button><h2>EVENTOS</h2><div class="grow"></div><div class="chip tokchip" id="ev-tokchip"><span class="tok"></span><b id="ev-tok">0</b><small id="ev-tokn">Fichas</small></div><div class="curbar"><div class="chip coins"><span class="coin"></span><b class="coins-v">0</b></div><div class="chip gems"><span class="gem"></span><b class="gems-v">0</b></div></div></div>
  <div class="ev-banner" id="ev-banner"></div>
  <div class="tabs ev-tabs" id="tabs-ev"><button data-tab="ch" class="on">Desafios</button><button data-tab="track">Recompensas</button><button data-tab="shop">Loja de troca</button><button data-tab="offers">Ofertas</button></div>
  <div class="ev-body" id="ev-body"></div>
</section>

<section id="s-gifts" class="screen">
  <div class="top-row"><button class="icon-btn" data-back aria-label="Voltar">${ICON.back}</button><h2>PRESENTES</h2><div class="grow"></div><div class="curbar"><div class="chip coins"><span class="coin"></span><b class="coins-v">0</b></div><div class="chip gems"><span class="gem"></span><b class="gems-v">0</b></div></div></div>
  <div class="tabs ev-tabs" id="tabs-gifts"><button data-tab="login" class="on">Login diário</button><button data-tab="mail">Correio<em class="bdg" id="bdg-mailtab"></em></button><button data-tab="codes">Códigos</button><button data-tab="how">Como ganhar</button></div>
  <div class="ev-body" id="gifts-body"></div>
</section>

<section id="s-online" class="screen">
  <div class="top-row"><button class="icon-btn" data-back aria-label="Voltar">${ICON.back}</button><h2>ONLINE</h2><span class="net-st" id="net-st"><i></i><b>desconectado</b></span><div class="grow"></div></div>
  <div class="on-body" id="on-body"></div>
</section>

<section id="s-settings" class="screen">
  <div class="top-row"><button class="icon-btn" data-back aria-label="Voltar">${ICON.back}</button><h2>CONFIGURAÇÕES</h2></div>
  <div class="set-panel" id="set-panel"></div>
</section>

<section id="s-loading" class="screen">
  <div class="load-city"></div>
  <div class="load-box">${LOGO}<div class="bar"><i id="loadbar"></i></div><div class="load-row"><span id="loadtxt">Preparando...</span><span id="loadpct">0%</span></div><p id="loadtip"></p></div>
</section>

<section id="s-game" class="screen">
  <div id="hud" class="m-plane">
    <div id="touch"><div id="joyBase"><div id="joyKnob"></div></div><div id="runlock"><span class="rl-arm">▲ SOLTE PARA TRAVAR</span><span class="rl-on">» CORRIDA TRAVADA</span></div></div>
    <div class="g g-all topleft"><div id="minimap"><canvas id="mini" width="300" height="300"></canvas><i class="north">N</i></div><div id="zoneinfo"><i></i><span id="zonetxt">—</span></div></div>
    <div class="g g-all topcenter"><div class="pill" id="pill-a"><b id="alive">11</b><small id="alive-l">VIVOS</small></div><div class="pill" id="pill-b"><b id="kills">0</b><small id="kills-l">ABATES</small></div><div class="pill" id="pill-c"><b id="pc-v">0</b><small id="pc-l">ONDA</small></div></div>
    <div class="g g-ground g-vehicle g-air g-mount" id="compwrap"><canvas id="compass" width="480" height="34"></canvas></div>
    <div id="bossbar"><b>VOCÊ É O DRAGÃO · <em></em></b><div><i></i></div></div>
    <div id="dcross" class="g g-ground"></div>
    <div class="g g-all topright"><div class="mini-btns"><button class="icon-btn net-only" data-act="chat" aria-label="Chat">${ICON.chat}</button><button class="icon-btn" data-act="bag" data-k="TAB" aria-label="Mochila"><span class="ico bagico" style="--ix:2;--iy:2"></span></button><button class="icon-btn" data-act="map" data-k="M" aria-label="Mapa">${ICON.map}</button><button class="icon-btn" id="emobtn" data-act="emote" data-k="B" aria-label="Emotes">${ICON.smile}</button><button class="icon-btn" data-act="pause" data-k="ESC" aria-label="Pausar">${ICON.pause}</button></div><div id="trainbox" class="g g-ground"><div id="trainstat"></div><button class="btn small" data-act="trainReset"><span>ZERAR</span></button></div><div id="feed"></div></div>
    <div id="net-log" class="net-only" aria-live="polite"></div>
    <div id="emotes" class="g g-ground"><small>EMOTES</small><div>${EMOTE_BTNS}</div></div>
    <div id="fps" class="g g-all"></div>
    <div id="banner"><b></b><small></small></div>
    <div id="cross" class="xh g g-ground g-mount">${XH_HTML}<q id="rld"></q><u id="hitm"></u><div id="dnum"></div></div>
    <div id="dmg"></div><div id="zonev"></div><div id="scopev"></div><div id="dmgdir"></div>
    <div class="g g-ground g-vehicle g-mount botcenter">
      <div id="vitals"><div class="bar ar" id="arbar"><s id="arfill"></s></div><div class="bar hp"><i id="hpfill"></i><b id="hptxt">100</b></div><div class="bar en"><i id="enfill"></i></div></div>
      <div id="slots"><div class="slot" data-act="slot0" id="slot0"><small>1</small><b></b><em></em></div><div class="slot" data-act="slot1" id="slot1"><small>2</small><b></b><em></em></div>
        <div class="cons" data-act="useBandage" data-k="3" id="c-bandage"><i>+</i><b>0</b></div><div class="cons" data-act="useMedkit" data-k="4" id="c-medkit"><i>✚</i><b>0</b></div><div class="cons" data-act="useEnergy" data-k="5" id="c-energy"><i>⚡</i><b>0</b></div><div class="cons" data-act="throwNade" data-k="G" id="c-grenade"><i>●</i><b>0</b></div></div>
      <div id="armor"></div>
    </div>
    <div class="g g-ground btns">
      <button class="tb fire" data-act="fire">${ICON.fire}</button>
      <button class="tb fire2" data-act="fire" aria-label="Atirar com a mão esquerda">${ICON.fire}</button>
      <button class="tb jump" data-act="jump">${ICON.jump}</button>
      <button class="tb crouch" data-act="crouch">${ICON.crouch}</button>
      <button class="tb prone" data-act="prone">${ICON.prone}</button>
      <button class="tb ice" id="btn-ice" data-act="ice">${ICON.ice}<b id="ice-n">0</b></button>
      <button class="tb reload" data-act="reload">${ICON.reload}</button>
      <button class="tb scope" data-act="scope">${ICON.scope}</button>
      <button class="tb shoulder" data-act="shoulder">${ICON.shoulder}</button>
    </div>
    <div class="g g-ground btns dbtns">
      <button class="tb d-fire" data-act="dFire"><i></i><span>FOGO</span></button>
      <button class="tb d-bite" data-act="dBite"><i></i><span>MORDER</span></button>
      <button class="tb d-tail" data-act="dTail"><i></i><span>CAUDA</span></button>
      <button class="tb d-roar" data-act="dRoar"><i></i><span>RUGIR</span></button>
      <button class="tb d-fly" data-act="dFly"><i></i><span>VOAR</span></button>
      <button class="tb d-storm" data-act="dStorm"><i></i><span>RAIOS</span></button>
      <button class="tb d-wave" data-act="dWave"><i></i><span>ONDA</span></button>
    </div>
    <div class="g g-mount btns mbtns">
      <button class="tb fire" data-act="fire" aria-label="Atirar">${ICON.fire}</button>
      <button class="tb wmis" data-act="wMissile"><i></i><span>MÍSSIL</span></button>
    </div>
    <button id="prompt" class="g g-ground g-vehicle g-mount" data-act="interact"><i></i><span></span></button>
    <div class="g g-vehicle vbtns"><button class="tb brake" data-act="handbrake"><span>FREIO</span></button><div id="speedo"><b id="kmh">0</b><small>km/h</small></div></div>
    <div class="g g-plane planebox"><div class="pl-info"><b>VOCÊ ESTÁ NO AVIÃO</b><small id="pl-sub">Marque o pouso no mapa</small></div>
      <button class="btn primary big" data-act="planeJump">${ICON.plane}<span>SALTAR</span></button>
      <div class="pl-side"><button class="tb" data-act="map">${ICON.map}</button><button class="tb" data-act="view">${ICON.cam}</button></div></div>
    <div class="g g-air airbox"><div class="air-info"><div><b id="alt">0</b><small>m ALTURA</small></div><div><b id="spd">0</b><small>km/h</small></div><div id="mk"><b id="mkd">—</b><small>PONTO DE POUSO</small></div></div>
      <button class="btn primary" id="btn-chute" data-act="chute">${ICON.chute}<span>ABRIR PARAQUEDAS</span></button></div>
  </div>

  <div id="ov-map" class="overlay"><div class="ov-card map-card"><div class="ov-head"><h3>MAPA</h3><small id="map-help">Toque no mapa para marcar o local de pouso</small><button class="icon-btn" id="map-close">✕</button></div><div class="map-wrap"><canvas id="bigmap" width="900" height="900"></canvas></div></div></div>
  <div id="ov-bag" class="overlay"><div class="ov-card bag-card"><div class="ov-head"><h3>MOCHILA</h3><button class="icon-btn" id="bag-close">✕</button></div><div id="bag-body"></div></div></div>
  <div id="ov-chat" class="overlay"><div class="ov-card chat-card"><div class="ov-head"><h3>CHAT</h3><button class="icon-btn" id="chat-close">✕</button></div>
    <div class="quick" id="chat-quick"><button class="btn small">Aqui!</button><button class="btn small">Inimigo à vista!</button><button class="btn small">Preciso de cura</button><button class="btn small">Vamos juntos</button><button class="btn small">Boa!</button></div>
    <form class="say" id="chat-form" autocomplete="off"><input id="chat-inp" maxlength="120" placeholder="Escreva sua mensagem" aria-label="Mensagem"><button class="btn primary small" type="submit"><span>ENVIAR</span></button></form>
    <label class="chk" id="chat-team-l"><input type="checkbox" id="chat-team" checked> Só para o meu time</label></div></div>
  <div id="ov-pause" class="overlay"><div class="ov-card pause-card"><h3>PAUSADO</h3><button class="btn primary" id="p-resume">CONTINUAR</button><button class="btn" id="p-settings">CONFIGURAÇÕES</button><button class="btn danger" id="p-quit">SAIR DA PARTIDA</button></div></div>
</section>

<section id="s-result" class="screen"><div class="res-box"><div id="res-badge"></div><h2 id="res-title">—</h2><p id="res-sub"></p>
  <div class="res-stats"><div><b id="r-place">#1</b><small id="r-place-l">POSIÇÃO</small></div><div><b id="r-kills">0</b><small>ABATES</small></div><div><b id="r-dmg">0</b><small>DANO</small></div><div><b id="r-time">0:00</b><small>TEMPO</small></div><div><b id="r-acc">—</b><small>PRECISÃO</small></div></div>
  <div class="res-coins"><span class="coin"></span><b id="r-coins">+0</b><small>de ouro ganhos</small></div>
  <div class="res-xp"><b id="r-xp">+0 XP</b><small id="r-lvl"></small></div>
  <div id="res-extra"></div>
  <div class="res-btns"><button class="btn primary" id="r-again"><span>JOGAR NOVAMENTE</span></button><button class="btn" id="r-menu"><span>MENU PRINCIPAL</span></button></div></div></section>

<div id="confirm" class="overlay"><div class="ov-card pause-card"><h3 id="cf-t">Confirmar</h3><p id="cf-p"></p><div class="row"><button class="btn" id="cf-no">CANCELAR</button><button class="btn danger" id="cf-yes">CONFIRMAR</button></div></div></div>
<div id="rewardpop" class="overlay"><div class="ov-card rp-card"><small id="rp-sub">RECOMPENSA</small><h3 id="rp-title">Parabéns!</h3><div class="rp-grid" id="rp-grid"></div><button class="btn primary" id="rp-ok"><span>OK</span></button></div></div>
<div id="hudedit" class="he">
  <div class="he-bg"><i class="he-joy"></i><i class="he-map"></i><span class="he-hint">Arraste os botões para onde quiser. Toque em um botão para ajustar tamanho e opacidade.</span></div>
  <div class="he-stage btns">
    <button class="tb fire">${ICON.fire}</button><button class="tb fire2">${ICON.fire}</button><button class="tb jump">${ICON.jump}</button><button class="tb crouch">${ICON.crouch}</button><button class="tb prone">${ICON.prone}</button>
    <button class="tb ice">${ICON.ice}<b>3</b></button><button class="tb reload">${ICON.reload}</button><button class="tb scope">${ICON.scope}</button><button class="tb shoulder">${ICON.shoulder}</button>
  </div>
  <div class="he-panel"><b id="he-name">ATIRAR</b>
    <label>Tamanho <input type="range" id="he-size" min="0.6" max="1.6" step="0.05" value="1"><span id="he-sv">100%</span></label>
    <label>Opacidade <input type="range" id="he-op" min="0.3" max="1" step="0.05" value="1"><span id="he-ov">100%</span></label>
    <div class="he-row"><button class="btn small" id="he-mirror">ESPELHAR</button><button class="btn small" id="he-reset">PADRÃO</button><button class="btn small" id="he-cancel">CANCELAR</button><button class="btn primary small" id="he-save"><span>SALVAR</span></button></div>
  </div>
</div>
<div id="toast"></div>
`;
