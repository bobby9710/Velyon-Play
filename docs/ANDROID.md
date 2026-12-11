# Android / Android TV / Fire TV
Primeiro pacote experimental Capacitor, com player WebView existente. Media3 nativo ainda não integrado.
No GitHub Actions, execute **Android debug APK → Run workflow**. O fluxo entrega um artefato e tenta publicar o APK de teste em Releases. Em produção, alterações em assets Android ou no workflow também disparam a compilação.
Instalação local: adb install -r app-debug.apk.
Testar controle direcional, voltar, reprodução MP4/HLS, memória, suspensão e retomada em cada aparelho. Fire OS baseado em Android é alvo experimental; dispositivos com outros sistemas não são suportados por este APK.
Build debug não é distribuição comercial. Banner provisório; assinatura release e assets definitivos pendentes.

O CI instala e abre o APK em um emulador Android, confere o launcher de TV e navega até a tela do guia. A homologação em Android TV, TV Box e Fire TV ainda exige teste nos dispositivos de destino.

## Atualizar pelo app

Em **Configurações → Diagnóstico → Buscar atualizações**, o APK compara o pacote web instalado ao manifesto publicado em `https://velyon-play.vercel.app/android-update.json`. O download usa HTTPS, valida tamanho e hash SHA-256, e mantém a versão anterior até a nova interface confirmar que abriu. A atualização preserva a origem local do WebView usada pelos perfis. Mudanças nos componentes nativos ou incompatibilidade do protocolo exigem outro APK.
