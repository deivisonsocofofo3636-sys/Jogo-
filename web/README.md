# Última Zona — Battle Royale 3D (Etapa 1)

Jogo Battle Royale 3D feito em Three.js, empacotado em **um único arquivo HTML** que roda offline no Chrome do Android (e no desktop).

## Como jogar no Android
1. Copie `dist/ultima-zona.html` para o celular (ou abra o link publicado).
2. Abra no Chrome, toque em **Jogar** (a tela cheia e a rotação para paisagem são pedidas automaticamente).
3. Opcional: menu do Chrome → *Adicionar à tela inicial*.

Desktop: `WASD` mover · mouse olhar/atirar · `Shift` correr · `Espaço` pular · `C` agachar · `R` recarregar · `E`/`F` interagir · `1`/`2` armas · `Q` curativo · `M` mapa · `Tab` mochila · `Esc` pausa.

## O que a Etapa 1 entrega
- Menu com cenário 3D de cidade abandonada, personagem, **Jogar / Personalizar / Loja / Configurações**.
- Personalizar (personagem, roupa, paraquedas, nome) e Loja (compras com moedas, recompensa diária). Progresso salvo no aparelho.
- Configurações reais: qualidade (Auto/Baixo/Médio/Alto), sensibilidade, volume, música, auxílio de mira, inverter Y, FPS.
- Carregamento com progresso real → partida: **avião** (marque o pouso no mapa), **salto, queda livre, paraquedas**, pouso.
- Ilha de ~2 km com 9 localidades, florestas, montanhas, lagos, estradas; **10 bots** com IA (saque, combate, cura, fuga da zona).
- 5 armas fictícias, munição, coletes/capacetes, curativos; mochila; **zona segura** em 6 fases; jipe e buggy dirigíveis.
- HUD completo (minimapa, mapa grande, mochila, killfeed, indicador de dano), pausa, vitória/derrota e moedas.
- Otimização: escala de resolução dinâmica, qualidade automática, instâncias/chunks, sombras só em Médio/Alto.

## Desenvolvimento
```bash
npm install
node build.mjs          # gera dist/ultima-zona.html (e a variante .artifact.html)
node build.mjs --dev    # sem minificar
```

## Organização do código (`src/`)
| Módulo | Função |
|---|---|
| `main.js` | renderizador, carregamento, loop, qualidade, ciclo da partida |
| `ui.js`, `templates.js`, `styles.css`, `hud.js` | telas, HUD e navegação |
| `menuscene.js` | cenário 3D do menu |
| `match.js`, `player.js`, `movement.js` | regras da partida, controle e física do jogador |
| `bots.js`, `actor.js`, `combat.js`, `loot.js`, `zone.js`, `vehicle.js` | IA, entidades, tiros, itens, zona, veículos |
| `world.js`, `terrain.js`, `settlements.js`, `vegetation.js`, `colliders.js`, `lbuilder.js` | mapa, terreno, construções, colisão |
| `character.js`, `weapons3d.js`, `vehicles3d.js`, `sky.js`, `fx.js`, `textures.js`, `geo.js` | modelos, céu/iluminação, efeitos |
| `audio.js`, `input.js`, `storage.js`, `config.js`, `util.js` | som sintetizado, controles, save, constantes |
| `dragon.js`, `dragondata.js`, `dragonmode.js` | monstro secreto: esqueleto e animações, dados do modelo, transformação e controle |
| `arte.js`, `arte/`, `icons.js` | arte feita na Higgsfield (fachadas e ícones) embutida no HTML e mapa dos ícones |

## Versão 0.2 (atualização)
- HUD: aviso (toast) abaixo dos contadores, botão de mochila no canto superior direito (antes cobria os slots), botões sem sobreposição em telas de 640x360 até 1024x768, traçante de tiro fino.
- Visual: tone mapping neutro (cores sem lavar), céu/grama/água mais saturados, solo mais claro, árvores e rochas mais vivas.
- Casas: 8 estilos de fachada coloridos (rosa, amarelo, azul, menta, grafite, tijolo, lilás, terra), janelas alinhadas aos andares, telhados de telha/metal (gable, hip, shed, laje), varandas, chaminés, caixas d'água, cercas, arbustos e paleta própria por cidade.
- Personagem: rosto, cabelo, mochila, cinto, luvas, botas e roupas mais coloridas.
- Itens: armas com mais detalhes e cores; itens do chão agora são modelos 3D (armas, munição, coletes, capacetes, bandagem, kit médico, energético).

## Próximas etapas sugeridas
Mais armas/acessórios, 50 jogadores (bots em lotes com LOD), mais veículos, ranking online, APK com Capacitor.


## Versão 0.3 (Mega Atualização)

- **Partidas de 10, 25 ou 50 jogadores** (seletor no rodapé do menu). Bots distantes não são desenhados nem animados (LOD) e a IA deles roda em frequência menor; o loot aumenta com o tamanho da partida.
- **3 armas novas**: Pioneiro R-44 (revólver), Corvo DM-9 (fuzil de precisão) e Ceifador LMG (metralhadora), com modelo 3D, som e loot.
- **Granadas**: botão/chip no HUD (tecla G) ou JOGAR na mochila. Pavio de 2,5 s, quique em paredes e terreno, dano em área com oclusão por paredes. Os bots também usam.
- **Moto**: terceiro veículo, mais rápida, inclina nas curvas.
- **Props no mapa**: postes nas estradas, carcaças de carros, barris, caçambas e fardos de feno, todos com colisão.
- **Clima por partida**: céu limpo, névoa ou chuva (chuva com partículas, som, céu mais escuro e visão reduzida).
- **Perfil** (toque no seu nome no menu): nível e XP, 3 missões diárias com moedas, estatísticas e últimas partidas.
- **Loja**: 4 roupas e 3 paraquedas novos.
- Tudo salvo no aparelho (`ultimazona.save.v1`); saves antigos continuam válidos.

## Versão 0.3.1 (Teclado e mouse)
- **Modo teclado e mouse** para PC e para celular com teclado/mouse conectados (USB ou Bluetooth). Em *Configurações → Controles*: **Auto** (troca sozinho ao detectar mouse/teclado ou toque), **Toque** ou **Teclado e mouse**. Também dá para forçar com `?ctrl=touch` ou `?ctrl=kbm` na URL.
- Mouse: mover = olhar, botão esquerdo = atirar (segurar), botão direito = mirar (segurar), roda = alterna entre as duas armas.
- Teclas: WASD move, Shift corre, Espaço pula/salta/abre o paraquedas/freio de mão, C ou Ctrl agacha, R recarrega, 1/2 armas, 3/4/5 atadura/kit/energético, Q cura, G granada, E ou F pega item/entra no veículo, Tab ou I mochila, M mapa, T câmera do avião, Esc pausa. A lista completa fica em Configurações.
- No modo teclado e mouse os botões de toque somem e a tela mostra a tecla de cada atalho.
- **Captura do mouse**: no navegador usa o Pointer Lock; no app Android (8.0+) o app captura o mouse (`MouseCapture.java`) e repassa o movimento, os botões e a roda ao jogo. Se o navegador não conseguir travar o ponteiro, o cursor gira a câmera mesmo assim.
- Ao pausar, abrir mochila ou mapa, o mouse é solto para você clicar nos botões; ao voltar, é capturado de novo.

## Versão 0.3.2 (Arte da Higgsfield)
- **Fachadas**: 6 das 8 variações de casa (rosa, amarelo, azul, menta, terra, lilás) usam arte gerada na Higgsfield (512×512, dois andares por repetição). Grafite e tijolo continuam procedurais. A textura nasce procedural e troca pela arte assim que a imagem carrega.
- **Ícones**: atlas 4×4 (`src/arte/icones.webp`) usado na mochila, nos slots de arma, nos itens de cura, no botão da mochila e no aviso "Pegar ...". Armas novas (Pioneiro, Corvo, Ceifador) usam o ícone da classe (pistola, sniper, fuzil); a granada mantém o símbolo "●".
- As imagens entram no HTML como data URL (o jogo continua sendo um único arquivo offline, ~1,2 MB).
- Origem: duas folhas geradas (`nano_banana_2_1`), baixadas por GitHub Actions para a branch `art-fetch` e recortadas com script (remoção de fundo, preenchimento do interior, grade 128 px).

## Versão 0.4.0 (Mira)
- **Mira dinâmica** (`src/xhair.js`): os quatro traços abrem conforme o espalhamento real da arma (correndo, no ar, agachado, escopeta, recuo ao atirar). Mesma regra do `combat.js`.
- **Mira vermelha**: a cada 70 ms o jogo traça o mesmo raio do tiro; se há um inimigo antes de qualquer parede, a mira fica vermelha.
- **Marcadores**: X branco no acerto, laranja na cabeça, vermelho no abate, com o número do dano saindo da mira. Anel de progresso ao recarregar.
- **Luneta do sniper** com retículo de pontos (mil-dots) e leve balanço. A mira do HUD some enquanto a luneta está ligada.
- **Configurações › Mira**: estilo (cruz, cruz e ponto, ponto, círculo), 6 cores, tamanho, opacidade, mira dinâmica, mira vermelha e marcador de acerto, com prévia ao vivo. Vale na hora, inclusive pausado na partida.
- **Precisão**: tiros, acertos e tiros na cabeça contados por partida; aparecem no resultado e no perfil.
- Granada com ícone vetorial próprio.
- Pendente: a folha de ícones nova da Higgsfield (revólver, DMR, LMG, granada, veículos, munição, moeda) está gerada na conta, mas ainda não foi baixada para o projeto.


## Versão 0.5.0 (Modos, baús e personagens)
- **Cinco modos** (seletor no menu, `src/modes.js`): Battle Royale (10/25/50), Esquadrão 4x4 (você + 3 aliados com IA contra um time inimigo; fogo amigo não existe), Zumbis (noite, ondas com mais inimigos e suprimentos entre ondas), Campo de Treino (alvos que não morrem, arsenal completo, veículos, munição infinita, estatísticas com botão ZERAR) e Modo Livre (explorar, saquear e dirigir com ciclo de dia e noite).
- **Baús, cofres e suprimentos aéreos** (`src/crates.js`): baús nos prédios (1,4 s para abrir), cofres nas cidades (4 s, arma rara e colete/capacete nível 3) e suprimentos que caem de paraquedas com feixe vermelho (2,5 s). Abrir exige ficar perto; se você se afastar ou levar dano, cancela. Bots também vão atrás deles.
- **Acessórios**: silenciador (menos dano, sem clarão, tiro quase inaudível para bots), mira (zoom e menos espalhamento) e carregador estendido (+50%). Aparecem no chão, entram na arma equipada e voltam ao chão se a arma for trocada.
- **Habilidades de personagem**: Corrida Tática, Passo Sombrio, Pele de Ferro e Mãos Rápidas.
- **Emotes**: dançar, acenar, comemorar e pose forte (roda no botão de rosto, tecla B ou 6–9); mexer-se, atirar ou pular cancela.
- **Bússola** no topo com rumo, zona, destino marcado e suprimentos.
- **Noite**: o céu agora vai do dia ao pôr do sol e à noite, com luar e estrelas (Zumbis e Modo Livre).
- **Conquistas** (19), **ranking local** (top 10 por modo), **Cofre** do menu (prêmio grátis a cada 20 h e cofre reforçado por 150 moedas) e missões novas de Esquadrão e Zumbis.
- Limitações: bots não usam veículos nem se escondem atrás de cobertura; o jogo não foi testado em celular de verdade (só em navegador de teste com GPU por software).

## Versão 0.6.0 (Menu comercial)
Grande atualização visual e funcional do menu, sem mexer em sistemas, economia nem dados salvos (o save `ultimazona.save.v1` continua o mesmo).
- **Menu principal:** cartão do jogador com anel de nível, barra de XP, patente (Recruta até Lenda da Zona, calculada pelo nível), vitórias/abates; moedas com botão "+" para a loja; avisos de recompensa (Cofre grátis, recompensa diária, missão pronta) como atalhos clicáveis e selos nos botões; botão JOGAR com pulso e brilho; palco 3D com anel de luz, feixe e animações de espera (acenar, flexionar, comemorar, dançar).
- **Personalizar:** trilho de categorias (Personagem, Roupa, Paraquedas, Emotes), miniaturas 3D geradas no próprio aparelho, raridade por preço, itens bloqueados podem ser pré-visualizados no personagem 3D com atalho "Comprar na loja", marca de EQUIPADO, animação ao trocar de personagem.
- **Loja:** filtros (Todos, Posso comprar, Meus, Bloqueados), cartões com raridade e preço, placa com saldo ("Sobram/Faltam"), pré-visualização antes de comprar, atalhos para Missões e Cofre quando falta moeda, efeitos ao comprar/equipar.
- **Perfil:** cartão de patente com progresso para a próxima, abas Estatísticas, Missões, Conquistas, Ranking (pódio por modo) e Histórico das últimas partidas.
- **Animações:** entrada dos painéis, ripple nos botões, faíscas ao comprar/resgatar, contador de moedas. Em aparelhos de qualidade baixa os efeitos pesados (blur, partículas, pulsos) são desligados automaticamente; respeita "reduzir movimento".
- Código novo em `src/menukit.js` (patentes, raridade, miniaturas, efeitos).

## Versão 0.7.0 (Economia e Loja)
Sistema completo de economia, loja, inventário, passe, missões, eventos e presentes. O save `ultimazona.save.v1` continua o mesmo: saves antigos são migrados sem perder nada (ouro, itens, nível, estatísticas, conquistas, histórico).
- **Duas moedas:** **Ouro** (partidas, missões, recompensas) e **Diamantes** (premium: ganhos no jogo por vitória do dia, níveis, conquistas, passe, eventos, presentes). Os diamantes **não são vendidos por dinheiro real** nesta versão; só se ganham jogando. Saldos no menu, na loja, no inventário e nas telas de recompensa.
- **Loja** (`src/ui_items.js`): Heróis, Skins, Skins de arma, Mochilas, Paraquedas, Emotes, Pacotes e Grátis. Cada item tem prévia 3D no personagem, nome, descrição, raridade, preço e botão Comprar/Equipar. Compra sem saldo é negada; item comprado já aparece no inventário e (roupas, mochilas, skins de arma e paraquedas) sai equipado. Repetido vira ouro.
- **Inventário:** todos os itens, bloqueados com "como conseguir", equipar/desequipar, trocar de herói, roda de emotes (4 espaços, até 6).
- **Heróis:** 8 personagens com história, visual próprio, habilidade especial com 5 níveis de maestria (sobe jogando com o herói), animação de assinatura. Habilidades agem na partida: regeneração, cura rápida, mira firme, saque rápido, corrida tática, etc.
- **Passe de temporada:** 50 níveis, trilha grátis e premium (500 diamantes), XP por partidas e missões, comprar nível, resgatar tudo. Temporadas de 90 dias; recompensas não resgatadas vão pelo correio ao virar a temporada.
- **Missões:** diárias, semanais (4 por semana, sorteadas pela semana) e especiais (metas únicas que contam o que já foi jogado).
- **Eventos** (`src/eventdata.js`, `src/events.js`): 3 eventos que rodam a cada 14 dias, com fichas, 4 desafios, trilha de recompensas por fichas acumuladas, loja de troca com limites e ofertas limitadas. Fichas que sobram viram ouro no correio.
- **Presentes:** login diário de 7 dias (não libera se o relógio voltar), correio com recompensas, códigos (`ULTIMAZONA`, `BEMVINDO`, `ZONAVERMELHA`, `NATAL2026`) de uso único por save.
- **Segurança de dados:** toda recompensa é marcada como resgatada antes de pagar; todo gasto confere o saldo; nenhuma recompensa paga duas vezes.
- Código novo: `catalog.js`, `economy.js`, `levels.js`, `pass.js`, `passdata.js`, `events.js`, `eventdata.js`, `quests.js`, `meta.js`, `uikit.js`, `ui_items.js`, `ui_meta.js`.

## Versão 0.8.0 (Combate e Gráficos) — Etapa 1 (offline)
O save `ultimazona.save.v1` continua o mesmo. O multiplayer online e as contas (Etapa 2, com servidor próprio) **ainda não estão no jogo**.
- **Personagem:** modelo com mais detalhes e animações novas de andar, correr, andar de lado/de costas, agachar, deitar e rastejar, pular, cair, pousar, atirar, recarregar (a escopeta recarrega cartucho por cartucho), ciclo de bombeamento/ferrolho, troca de arma, arremesso e construção.
- **Parede de gelo** (`src/icewall.js`): botão próprio, surge na frente em 0,3 s, bloqueia tiros, tem colisão, 650 de resistência, dura 28 s, até 3 por jogador. Bots também usam.
- **Controles e câmera:** botões de deitar, gelo e troca de ombro; câmera com altura suave por postura; zona morta no joystick; editor de botões (posição, tamanho, opacidade, espelhar) em Configurações.
- **HUD:** armas com munição e barra de recarga, colete/capacete, itens compactos. Corrigido: a barra de vida não aparecia nas versões anteriores.
- **Gráficos** (`src/gfx.js`): grama que se mexe, vento nas árvores, ondas na água, sombras de contato, luz de contorno nos personagens, poeira, respingos, cápsulas, onda de explosão. Corrigido: o rastro do tiro era desenhado para trás.
- **Configurações gráficas:** sombras, detalhes do cenário, resolução, efeitos, distância de visão, limite de FPS, distância da câmera. Na qualidade Baixa a grama e o vento ficam desligados.

## Versão 0.8.1 (Personagem e Controles)
- **Modelo novo** (`src/body.js`): formas arredondadas, rosto, cabelo e acessórios, mãos com luvas, joelheiras, botas; versão leve para bots a mais de ~30 m.
- **Animações:** pés acompanham o chão, quadril e ombros no passo, inclinação ao acelerar e virar, postura de tiro, recarga com o carregador na mão, troca levando a arma às costas, deslizar.
- **Controles:** corrida travada (arraste o joystick bem para cima e solte), deslizar (agachar correndo), segundo botão de tiro à esquerda (pode ser desligado ou movido no editor).
- **Câmera:** não atravessa parede pelo ombro, aproxima na hora e volta suave, segue o corpo sem tremer; o tiro usa a distância real da câmera.
- Corrigidos dois erros da 0.8.0: a gola cobria o rosto e a mão esquerda não segurava a arma.


## Versão 0.9.0 (Cidades e Casas)
O save continua o mesmo.
- **Cidades reorganizadas** (`src/settlements.js`): quadras e lotes alinhados, ruas com calçadas, meio-fio, faixas de pedestres, postes, lixeiras, árvores e carros estacionados; praças; vilas com rua de terra e hortas. As estradas entre localidades saem do fim de uma rua.
- **Quintais** (`src/yards.js`): muros baixos (dá para pular), portão, caminho, caixa de correio, canteiros, árvores, mesa, churrasqueira, horta, depósito, varal ou piscina.
- **Casas mobiliadas** (`src/interiors.js`): sala, cozinha, quartos e banheiro, com colisão nos móveis. Nos prédios só o térreo é acessível. Galpões têm estantes, escritório e banheiro.
- **Navegação** (`src/nav.js`): bots entram pela porta, andam entre os cômodos, contornam casas e pulam muros.
- **Desempenho:** móveis e quintais só são desenhados de perto (`src/chunks.js`), interiores sem cálculo de luz, geometria compacta.
- Corrigidos: árvore escondida pela qualidade ainda colidia; tiros podiam atravessar quinas; contêineres em cima da rua do porto; estradas cortando casas; grama na beira do asfalto; queda de paraquedas atravessando telhado; itens dentro de paredes.

## Versão 0.9.1 (Código ADM)
O save continua o mesmo.
- Código secreto de administrador em **Presentes → Códigos**: libera todos os itens, ouro, diamantes, nível, maestria, passe Premium completo e fichas de evento.
- Itens exclusivos dele: skin **ADM Suprema** (com coroa), **Asas do ADM**, arma **ADM Dourada** e paraquedas **Coroa do ADM**. Bots não usam e quem não tem não os vê.
- O texto do código não fica no jogo nem neste repositório.


## Versão 0.10.0 (Modo ONLINE)
- Botão **ONLINE** no menu: conta (usuário e senha, código de recuperação), ID único, foto, nível e estatísticas online, progresso na nuvem.
- Salas com código, partida rápida, Solo/Duplas/Esquadrão, até 50 jogadores reais, chat na sala e na partida, reconexão. Não há bots no online.
- O servidor valida dano, vida, inventário, loot, zona, paredes de gelo, granadas e vitória.
- Ainda não tem no online: veículos, baús e suprimentos aéreos. Amigos e convites ficam para a próxima etapa.
- Os modos offline não mudaram e não usam internet. O servidor está em `server/` (veja a branch `ultima-zona-servidor`).

## Versão 0.11.0 (Desempenho)

- Desenho bem mais leve: itens longe da câmera não são mais desenhados, terreno com versão simplificada à distância, casas, veículos e vegetação escondidos quando a neblina cobre.
- Menos processamento por quadro (grades numéricas, partículas paradas não são reenviadas, sombras em quadros alternados na qualidade mais baixa) e menos alocações de memória.
- Shaders preparados durante o carregamento, para evitar travadinhas na partida.
- Resolução fixa: a "Resolução dinâmica" agora vem desligada e pode ser ligada em Configurações.
- Há um segredo escondido no mapa (modos offline).

## Versão 0.12.0 (Dragão)

- O segredo do mapa agora é jogável, com modelo 3D próprio, animações, ataques e efeitos (modos offline).
- Avisos da tela não roubam mais o toque dos botões nem do giro da câmera.

## Versão 0.13.0 (Colosso)

- O segredo do mapa ganhou um modelo novo, com as animações do próprio modelo.
- Agora ele é maior que a maior montanha da ilha, com câmera, ataques, fogo e sombra na escala nova.
- Marcadores mostram os inimigos, que lá de cima viram pontinhos.

## Versão 0.14.0 (Guerra do Dragão)

- Evento especial: quando alguém vira o dragão, a partida pausa e todos os vivos vão para uma base aérea no meio do oceano (pistas, hangares, torre, porta-aviões), com tempestade, chuva e ondas gigantes.
- O dragão tem barra de vida gigante, fogo, mordida, cauda, rugido, raios e onda. Os outros usam armas, torretas antiaéreas, caças com míssil e jipes.
- Vale no offline (Battle Royale e Squad, com bots), no online (o servidor decide dano, vida do chefe e vencedor) e no modo de treino "Guerra do Dragão".

## Versão 0.15.0 (Novo visual do boneco)

- Modelo do personagem refeito em `src/body.js`: formas lisas (perfis com curva suave, pontas arredondadas), rosto novo, mãos com dedos, botas e cabelos modelados. O esqueleto é o mesmo, então heróis, skins, mochilas, armadura, coroa do ADM e emotes continuam valendo.
- Iluminação do boneco um pouco mais suave (`charMat` em `src/gfx.js`).
- Bordas lisas (anti-serrilhado) em celulares com 6 núcleos e 4 GB ou mais, fora da qualidade "Baixo".
- O boneco detalhado passou de cerca de 8,5 mil para 15,8 mil triângulos. Para compensar, os bots só usam a versão detalhada de perto (11 m na qualidade baixa, 18 m na média, 26 m na alta).
- Miniaturas do inventário: heróis e skins agora aparecem de frente, mochilas de costas.
