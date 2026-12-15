# Velyon Play

Aplicativo gratuito e sem login para assistir TV ao vivo e vídeos de fontes abertas. Favoritos e progresso ficam no dispositivo.

## Web

Requer Node.js 22 e npm.

```sh
npm ci
npm run dev
```

Para validar e testar o build localmente, instale o FFmpeg e execute:

```sh
node scripts/validate-catalog.mjs
npm run build
npx playwright install chromium
npm test
```

A aba **TV ao Vivo** carrega a lista brasileira do IPTV-org. As transmissões vêm dos provedores e dependem da disponibilidade e compatibilidade de cada fonte. Em **Guia de programação (EPG)**, informe uma URL HTTPS de um XMLTV cujo identificador de canal corresponda ao `tvg-id` da lista.

## Pacotes para teste

- [Android, Android TV e Fire TV](docs/ANDROID.md)
- [Windows e Linux](docs/DESKTOP.md)
- [Samsung Tizen e LG webOS](docs/SMART-TV.md)
- [Catálogo e atribuições](docs/CATALOG.md)

A compilação automatizada confirma a geração dos pacotes. A homologação de instalação, controle remoto e reprodução depende de testes no dispositivo de destino.

### Conta por e-mail

A prévia web da branch `preview/v2` exige uma sessão antes de abrir os perfis e o catálogo. Para homologar em outra implantação Preview, configure `VITE_PROFILE_SYNC=1` antes da compilação. Configure também `VELYON_MONGODB_URI` e `VELYON_ACCOUNT_SESSION_SECRET` (segredo aleatório com pelo menos 32 caracteres) no ambiente Preview.

As contas de teste são criadas pelo administrador. Com o URI da prévia carregado no ambiente local, execute no Bash:

```bash
read -rs -p "Senha da conta de teste: " velyon_preview_password
printf '\n'
printf '%s\n' "$velyon_preview_password" | node scripts/create-preview-account.mjs pessoa@example.com
unset velyon_preview_password
```

O perfil Principal sincroniza favoritos, progresso e histórico após o login. Dados de um perfil pareado podem ser copiados para a conta pela opção de importação nas configurações.

Em produção, configure o URI e o segredo de sessão no ambiente Production da Vercel. Antes de habilitar `VITE_PROFILE_SYNC=1` e implantar, confirme que existe uma conta Velyon na coleção `velyon_play.preview_accounts` no banco indicado por esse URI e valide o login com a conta na prévia. O usuário de conexão do MongoDB é usado pelo servidor. A tela do Velyon autentica as contas provisionadas pelo script acima.
