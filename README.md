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
