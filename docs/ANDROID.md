# Android / Android TV / Fire TV
Pacote experimental Capacitor com interface compartilhada com a web e player Media3 nativo. A partir da 0.2.11, login obrigatório e chamadas autenticadas à API de produção pela ponte nativa HTTPS, inclusive perfis Kids. Cookies de sessão HttpOnly permanecem no armazenamento nativo; não são enviados ao JavaScript. O WebView deve suportar a ponte protegida por origem e frame principal (WEB_MESSAGE_LISTENER).
No GitHub Actions, execute **Android debug APK → Run workflow**. O fluxo entrega um artefato e tenta publicar o APK de teste em Releases. Em produção, alterações em assets Android ou no workflow também disparam a compilação.
Instalação local: adb install -r app-debug.apk.
Testar controle direcional, voltar, reprodução MP4/HLS, memória, suspensão e retomada em cada aparelho. Fire OS baseado em Android é alvo experimental; dispositivos com outros sistemas não são suportados por este APK.
Build debug não é distribuição comercial. Banner provisório; assinatura release e assets definitivos pendentes.

O CI instala e abre o APK em um emulador Android, confere o launcher de TV e exige as telas de login e cadastro (sem criar contas reais no CI). A homologação em Android TV, TV Box e Fire TV ainda exige teste nos dispositivos de destino.

## Atualizar pelo app

Em **Configurações → Diagnóstico → Buscar atualizações**, o APK compara o pacote web instalado ao manifesto publicado em `https://velyon-play.vercel.app/android-update.json`. O download usa HTTPS, valida tamanho e hash SHA-256, e mantém a versão anterior até a nova interface confirmar que abriu. A atualização preserva a origem local do WebView usada pelos perfis. Mudanças nos componentes nativos ou incompatibilidade do protocolo exigem outro APK. O protocolo 3 exige a versão 0.2.12 ou posterior: instale o novo APK sem desinstalar o anterior se a assinatura permitir, para conservar os dados locais. Dados de convidado sem identidade não são importados automaticamente para uma conta.

A partir da 0.2.13, a interface obtém miniaturas do acervo Drive pela ponte nativa HTTPS, valida o tipo de imagem e usa URLs de objeto temporárias. A recuperação mantém a miniatura real de origem como alternativa a uma capa editada, sem armazenar imagens protegidas no disco. A 0.2.13 é compatível com a atualização web do APK 0.2.12 (protocolo 3).
