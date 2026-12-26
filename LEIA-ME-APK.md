# Última Zona — projeto Android (APK)

App Android simples (WebView) com o jogo **embutido e offline**: tela cheia, paisagem, botão Voltar integrado (fecha painéis, pausa, volta de tela), pausa automática ao sair do app, tela sempre ligada. Os modos offline não usam internet. A permissão de internet existe só para o modo **ONLINE** (servidor na branch `ultima-zona-servidor`).

## Gerar o APK sem instalar nada (GitHub Actions)
1. Crie uma conta em github.com e um repositório **privado** (ex.: `ultima-zona`).
2. Envie todo o conteúdo desta pasta para o repositório (*Add file → Upload files*). Atenção: a pasta `.github` (que é oculta) precisa ir junto. Se o upload não enviar, crie o arquivo manualmente em *Add file → Create new file* com o nome `.github/workflows/build-apk.yml` e cole o conteúdo do arquivo de mesmo nome deste pacote.
3. Abra a aba **Actions → Gerar APK → Run workflow**. (Também roda sozinho a cada envio.) Leva uns 3–6 minutos.
4. Abra **Releases** do repositório e baixe `Ultima-Zona.apk`.
5. No Android, abra o APK e permita "instalar apps desconhecidos" para o navegador/arquivos quando o sistema pedir.

## Gerar no computador (Android Studio)
Abra esta pasta no Android Studio e use *Build → Build APK(s)*. O arquivo sai em `app/build/outputs/apk/release/app-release.apk`.

## Observações
- Mínimo: Android 7.0 (API 24). Precisa do "Android System WebView" atualizado (já vem no Android; atualize pela Play Store se o jogo ficar lento).
- `keystore/ultimazona.jks` é uma chave de uso pessoal (senha `ultimazona`) para instalar direto. Para publicar na Play Store, gere sua própria chave e troque em `app/build.gradle`.
- O jogo é o arquivo `app/src/main/assets/www/index.html`. O código-fonte do jogo está em `web/` (`npm install && node build.mjs` e copie `dist/ultima-zona.html` para o caminho acima).
- Este projeto foi montado sem acesso ao Android SDK, então a compilação ainda não foi executada. O jogo em si foi testado; se o primeiro build apontar algum erro de configuração, me mande a mensagem que eu corrijo.
