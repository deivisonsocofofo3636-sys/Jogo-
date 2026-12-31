# Servidor da Última Zona (modo ONLINE)

Contas, salas, chat e partidas com até 50 jogadores. Funciona em um serviço grátis (Render) com um banco grátis (Neon). Os dois não pedem cartão. Dá para fazer tudo pelo navegador do celular.

## 1. Banco de dados (Neon)
1. Entre em https://neon.com e crie a conta.
2. Crie um projeto (o nome não importa).
3. Toque em **Connect** e copie o endereço que começa com `postgresql://`. Ele é uma senha: não publique.

## 2. Servidor (Render)
1. Entre em https://render.com usando a sua conta do GitHub.
2. Toque em **New > Blueprint** e conecte o repositório `Jogo-`.
3. Em **Branch**, escolha `ultima-zona-servidor`.
4. No campo **DATABASE_URL**, cole o endereço do Neon.
5. Toque em **Deploy Blueprint** e espere aparecer **Live**.
6. Copie o endereço do serviço (termina com `.onrender.com`).

## 3. No jogo
Menu > **ONLINE** > cole o endereço > **CONECTAR** > **CRIAR CONTA**.
Guarde o código de recuperação que aparece: sem ele não dá para trocar uma senha esquecida.

## Testar a Guerra do Dragão
O dragão só desperta com 0,1% de chance. Para ver o evento com os amigos, no Render abra o serviço, entre em **Environment**, crie a variável `DRAGON_CHANCE` com o valor `1` e salve. Depois de testar, apague a variável.

## Limites do plano grátis
- O servidor dorme depois de 15 minutos sem ninguém. A primeira conexão depois disso leva cerca de 1 minuto.
- Há limite mensal de horas e de dados. Partidas com poucos amigos gastam pouco; partidas cheias gastam bem mais.

## Testar no computador (opcional)
`npm install && npm start` (sem DATABASE_URL as contas ficam no arquivo `data.json`).
