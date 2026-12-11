# Catálogo

O manifesto `public/catalog.json` é incluído nas versões empacotadas e servido na Web. `VITE_CATALOG_URL` permite atualizar o catálogo a partir de um endereço HTTPS com CORS habilitado para a origem do aplicativo. O cache guarda metadados. A reprodução depende da conexão com a fonte de vídeo.

Cada item precisa de ID, título, tipo, gênero, descrição, capa, fonte de reprodução, atribuição e página de origem. Use `stream` para mídia HTTPS direta e `youtubeId` para vídeos de canais oficiais que permitem incorporação. Use os campos `seriesId`, `season` e `episode` para agrupar episódios. Marque `pt-BR` em áudio e legendas somente após verificar a faixa correspondente. Filmes e curtas com áudio PT-BR podem entrar no catálogo, sem duração mínima. Séries precisam ter episódios identificados com pelo menos 18 minutos e áudio PT-BR. Animes podem ter episódios completos identificados ou longa-metragem. Clipes, demos e registros sem fonte adequada ficam fora das listas.

Na TV ao vivo, o aplicativo importa as listas da IPTV-org e Brasil Full (IPTV-com) por HTTPS. Cada lista tem seu próprio cache e atualização. IDs iguais de emissora unem suas fontes no mesmo cartão, mesmo quando o nome exibido varia. O EPG aceita um XMLTV via HTTPS, configurado na tela de TV ao Vivo ou via `VITE_EPG_URL` no build. IDs como `TVBrasil.br@HD` também aceitam `TVBrasil.br` no guia. O provedor do guia precisa permitir CORS, e a grade deve estar atualizada.

## Validação

```sh
node scripts/validate-catalog.mjs
node scripts/check-sources.mjs
```

A primeira verificação valida o esquema usado no aplicativo. A segunda consulta cabeçalhos e intervalos de bytes para mídia direta, além do oEmbed para vídeos incorporados. Valide também a licença, a reprodução e os idiomas antes de adicionar um título.

## Fontes alternativas e continuidade

O manifesto `public/catalog-mirrors.json` pode oferecer cópias autorizadas das mesmas obras em hospedagens independentes. O aplicativo também consulta catálogos HTTPS adicionais configurados em `VITE_CATALOG_MIRRORS` (URLs separadas por vírgula, até oito feeds remotos no total). Cada provedor atualiza separadamente a última lista válida. A indisponibilidade de um provedor não remove os títulos das outras listas.

Provedores devem usar o mesmo `id` para a mesma edição sempre que possível. Filmes com IDs diferentes podem ser unidos por título, tipo e ano. Para séries e animes, também precisam coincidir o `seriesId`, a temporada e o episódio. Edições de anos diferentes ficam separadas. Uma obra anunciada com faixa PT-BR só aceita, de outro catálogo, fontes com a faixa correspondente declarada.

Para mídia direta, o player tenta outra origem quando o vídeo falha, retoma a posição sob demanda e continua transmissões a partir do ponto atual da emissora. O player incorporado usa os controles do provedor dentro do Velyon Play. A reprodução depende da disponibilidade e das permissões de incorporação do provedor. Cada player prioriza, durante a sessão, a última fonte que reproduziu o título. O aplicativo pesquisa apenas nas fontes configuradas. A qualidade da alternativa depende do arquivo e do dispositivo.

## Grade padrão e animes ao vivo

A aba TV ao Vivo consulta a grade brasileira pública do [EPG.PW](https://epg.pw/xmltv.html?lang=en). A associação inicial cobre BandNews, Band Sports e Rede Brasil. O aplicativo valida o identificador e o nome da emissora publicados na grade antes de usá-la. Um XMLTV configurado pelo usuário substitui a grade padrão.

A seção Animes ao vivo aparece quando uma das listas fornece uma fonte para uma emissora de anime identificada. O player interno tenta as fontes de mídia disponíveis. O redirecionador que falhou nos testes foi removido da seleção dessas emissoras. Os episódios sob demanda abrem na tela de reprodução do aplicativo. Os filtros PT-BR dependem das faixas declaradas em cada título.

## Canais testados e Rio Grande do Sul

A seção TV ao Vivo abre com o conjunto de sinais testados no Chromium. O filtro **Rio Grande do Sul** destaca Masper TV, SOU TV, TVE RS, TV Pampa, TV Passo Fundo e Adesso TV. O seletor também oferece Brasil Full, Canais Abertos e Todas as fontes. Canais Abertos é um filtro local por emissoras nacionais identificadas. O endereço publicado como exemplo para `abertos.m3u` retorna 404. A resolução no player vem do vídeo recebido. Os nomes dos canais não exibem a resolução declarada no M3U.

A Band RS usa o [player publicado pela própria emissora](https://www.band.com.br/nacional/brasil/band-rs). O filtro gaúcho também reconhece IDs regionais de Record Guaíba, RBS TV, SBT RS e Band RS quando um catálogo fornece a transmissão correspondente.

## Acervo pessoal no Google Drive e no TeraBox

No Windows ou Linux, use Node.js 22 ou mais recente e instale o FFmpeg com suporte a `libx264`, disponível no `PATH`. Crie o arquivo local `.env.drive` na raiz do repositório.

### Google Drive

1. No [Google Cloud](https://console.cloud.google.com/), habilite a Google Drive API e crie uma conta de serviço dedicada. Gere a chave JSON e salve-a fora do repositório.
2. No Drive, compartilhe a pasta do acervo com o e-mail `client_email` da conta de serviço como **Leitor**, com permissão de download. Para pastas de terceiros, o proprietário precisa permitir o acesso da conta de serviço.
3. Configure o caminho da chave e os links ou IDs das pastas separados por vírgula.

```dotenv
GOOGLE_APPLICATION_CREDENTIALS=C:/Users/Robert/velyon-drive-key.json
VELYON_DRIVE_FOLDERS=https://drive.google.com/drive/folders/ID_DA_PASTA
```

### TeraBox

Cadastre o aplicativo na [plataforma de integração do TeraBox](https://www.terabox.com/integrations/docs/portuguese), obtenha um token pela autorização oficial e coloque os vídeos dentro da pasta concedida ao aplicativo. Configure o caminho absoluto conforme a plataforma, usando aspas se houver espaços.

```dotenv
VELYON_TERABOX_TOKEN=TOKEN_AUTORIZADO
VELYON_TERABOX_FOLDER="/CAMINHO_DA_PASTA_DO_APLICATIVO"
```

Quando o token expirar, renove-o na plataforma e substitua o valor local. É possível configurar os dois provedores no mesmo arquivo.

Na prévia da Vercel, use as mesmas duas variáveis no ambiente **Preview** e faça um redeploy. Comece pela pasta de teste autorizada com um MP4. O acervo na Vercel lista MP4 e WebM e usa a autorização de acervo já configurada. Quando `VELYON_DRIVE_PUBLIC=1`, os vídeos do TeraBox também ficam acessíveis aos visitantes daquela implantação. O token fica no servidor. Use **Configurações → Atualizar acervo** para buscar novos arquivos.

### Abrir o acervo

Na primeira execução, rode `npm ci`. Depois rode `npm run drive` e abra [http://127.0.0.1:4180](http://127.0.0.1:4180). Mantenha o terminal aberto enquanto usa o app. A integração funciona nesta instância local do Velyon no navegador. Novos uploads aparecem ao reabrir a página ou usar **Configurações → Atualizar acervo**. Organize séries em pastas e use nomes como `Minha Série S01E02 - Título.mkv`. A duração e o idioma podem depender dos metadados disponíveis.

O navegador recebe os dados conforme a reprodução. Para formatos como MKV, o FFmpeg converte para MP4 durante a transmissão. Nesse modo, o vídeo começa do início e a navegação pela linha do tempo é limitada. A conversão usa a primeira faixa de áudio. Legendas externas ainda precisam de integração.

Para habilitar **Pular abertura** no player web de mídia direta, informe no episódio o campo opcional `intro`, com `start` e `end` em segundos. Exemplo: `"intro": {"start": 8, "end": 68}`. Confira os tempos na edição cadastrada.

### Prévia protegida do Google Drive na Vercel

Configure as variáveis no ambiente de prévia do projeto. A conta de serviço precisa ter acesso de leitura apenas às pastas que devem integrar o acervo.

- `VITE_CLOUD_DRIVE=1` habilita a interface de desbloqueio durante a compilação.
- `VELYON_DRIVE_FOLDERS` recebe os links ou IDs autorizados.
- `VELYON_DRIVE_SERVICE_ACCOUNT_JSON` recebe o JSON da conta de serviço. Mantenha-o exclusivamente no servidor.
- `VELYON_DRIVE_ACCESS_CODE` recebe um segredo aleatório de alta entropia com pelo menos 32 caracteres. Insira-o em Configurações no app para iniciar a sessão de oito horas.

A rota lista e transmite arquivos MP4 e WebM encontrados nas pastas autorizadas e exclui atalhos. A prévia não converte MKV. Confirme a reprodução e o avanço na linha do tempo no ambiente publicado antes de liberar o acervo. Para distribuição em escala, meça tráfego e duração das funções com o piloto e considere distribuir mídia própria em HLS por armazenamento e CDN.

### Preparar mídia própria para o piloto HLS

Com FFmpeg e FFprobe no PATH, execute `node scripts/package-hls.mjs video-local.mp4 diretorio-novo`. O comando gera a playlist mestre e variantes de 360p e 720p conforme a resolução disponível. Hospede os arquivos juntos, configure CORS para a origem do aplicativo e use a URL HTTPS da playlist mestre no catálogo. Valide a troca de qualidade em um piloto antes de ampliar a distribuição.

### Revisar e publicar um catálogo pelo Git

Exporte o JSON do editor. Use `node scripts/apply-catalog.mjs arquivo.json` para validar e listar inclusões, mudanças e remoções. Repita com `--apply` para trocar o catálogo no checkout. Abra um pull request para revisar a diferença e validar a prévia antes de publicar. Para restaurar o catálogo compartilhado, reverta o commit de publicação e publique a revisão restaurada pelo mesmo fluxo.

### Acesso direto ao acervo hospedado

Defina `VELYON_DRIVE_PUBLIC=1` no ambiente desejado e faça um novo deploy para carregar o acervo sem pedir código no app. Esse modo permite listar e reproduzir os arquivos pelo site ou pela API a qualquer pessoa que consiga abrir a implantação. Use uma pasta dedicada ao conteúdo que quer distribuir. A configuração não altera permissões do Google Drive nem desativa a proteção da implantação na Vercel. Para voltar ao modo com código, remova a variável e faça outro deploy.

No acervo do Drive, pastas chamadas **Animes**, **Séries**, **Filmes** e **Curtas** orientam a classificação dos vídeos que elas contêm. Para agrupar episódios, use uma subpasta com o nome da obra e nomes como `S02E01.mp4` ou `Episódio 01.mp4` dentro de `Temporada 2`. Um vídeo na pasta **Animes** aparece nessa aba, mesmo quando o nome não contém a numeração do episódio.

Para informar os idiomas de um vídeo do Drive, coloque marcações como `[Áudio JA]` e `[Legenda PT-BR]` antes da extensão. Exemplo: `S01E01 [Áudio JA] [Legenda PT-BR].mp4`. Também é possível marcar a pasta da obra para aplicar os idiomas aos descendentes. A marcação no arquivo substitui a correspondente da pasta. Isso informa o catálogo e os filtros. O recurso não cria faixas de legenda nem separa texto gravado na imagem.

## Painel administrativo na Vercel

Em **Settings → Environment Variables**, adicione ao ambiente Preview:

| Variável | Valor |
| --- | --- |
| `VELYON_MONGODB_URI` | URI do driver Node.js no MongoDB Atlas. Use um usuário com `readWrite` na base `velyon_play` e permita a conexão da implantação conforme a configuração de rede do Atlas. |
| `VELYON_CATALOG_ADMIN_KEY` | Chave exclusiva do painel com pelo menos 32 caracteres. Gere uma com `openssl rand -hex 32`. |

Faça um redeploy. Abra **Configurações → Painel administrativo do catálogo** e entre com a chave de administração. Em **Salvar e publicar**, os metadados ficam no MongoDB. Os espectadores veem os títulos ao abrir ou recarregar o site. Cada ambiente da Vercel tem seu próprio documento na coleção `shared_catalogs` da base `velyon_play`.

Use links de vídeos individuais do YouTube com incorporação permitida ou endereços HTTPS que entreguem o vídeo diretamente, como MP4, WebM e HLS. O YouTube fornece a capa padrão. Para séries e animes, informe o nome, a temporada e o episódio. **Salvar e cadastrar próximo episódio** reaproveita os dados da série. O app usa os idiomas informados como metadados. As faixas disponíveis dependem da fonte.

### Importação em lote

Em **Configurações → Painel administrativo do catálogo → Importar links em lote**, cole até 20 links de vídeos individuais, ou uma playlist pública ou não listada. Para playlists, configure a chave da YouTube Data API no servidor. O painel analisa até 20 vídeos por página e oferece um botão para continuar. A análise sugere títulos limpos e grupos de episódios. Revise as sugestões e preencha a autorização do lote antes de publicar. Doramas aparecem em Séries com o gênero Dorama. Para links diretos MP4, WebM e HLS, o nome do arquivo serve como ponto de partida. Preencha a capa quando a fonte não fornecer uma.

O YouTube fornece o título e a miniatura disponíveis sem configuração adicional. Para obter descrição, duração, resolução maior da miniatura e indicação de incorporação ou importar playlists, adicione `VELYON_YOUTUBE_API_KEY` com uma chave da YouTube Data API v3 no ambiente da Vercel.

Adicione opcionalmente `VELYON_GEMINI_API_KEY` com uma chave da Gemini API de um projeto sem faturamento ativo para usar o nível gratuito dentro da cota. O Gemini recebe os títulos de origem para sugerir nomes e categorizar os episódios. Se a API não responder, a análise usa as regras do aplicativo. Após incluir uma variável, faça um redeploy.

O importador remove links, chamadas para inscrição, redes sociais e outros trechos promocionais das sinopses sugeridas. Quando a fonte fornece apenas divulgação, o campo fica vazio para revisão antes da publicação.
