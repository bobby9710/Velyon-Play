# Catálogo

O manifesto `public/catalog.json` é incluído nas versões empacotadas e servido na Web. `VITE_CATALOG_URL` permite atualizar o catálogo a partir de um endereço HTTPS com CORS habilitado para a origem do aplicativo. O cache guarda metadados. A reprodução depende da conexão com a fonte de vídeo.

Cada item precisa de ID, título, tipo, gênero, descrição, capa, fonte de reprodução, atribuição e página de origem. Use `stream` para mídia HTTPS direta e `youtubeId` para vídeos de canais oficiais que permitem incorporação. Use os campos `seriesId`, `season` e `episode` para agrupar episódios. Marque `pt-BR` em áudio e legendas somente após verificar a faixa correspondente. A vitrine oferece filmes com pelo menos 40 minutos e áudio PT-BR. Séries precisam ter episódios identificados com pelo menos 18 minutos e áudio PT-BR. Animes podem ter episódios completos identificados ou longa-metragem. Clipes, demos e registros sem duração adequada ficam fora das listas.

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

### Abrir o acervo

Na primeira execução, rode `npm ci`. Depois rode `npm run drive` e abra [http://127.0.0.1:4180](http://127.0.0.1:4180). Mantenha o terminal aberto enquanto usa o app. A integração funciona nesta instância local do Velyon no navegador. Novos uploads aparecem ao reabrir a página ou usar **Configurações → Atualizar acervo**. Organize séries em pastas e use nomes como `Minha Série S01E02 - Título.mkv`. A duração e o idioma podem depender dos metadados disponíveis.

O navegador recebe os dados conforme a reprodução. Para formatos como MKV, o FFmpeg converte para MP4 durante a transmissão. Nesse modo, o vídeo começa do início e a navegação pela linha do tempo é limitada. A conversão usa a primeira faixa de áudio. Legendas externas ainda precisam de integração.
