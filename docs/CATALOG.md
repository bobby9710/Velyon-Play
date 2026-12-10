# Catálogo

O manifesto `public/catalog.json` é incluído nas versões empacotadas e servido na Web. `VITE_CATALOG_URL` permite atualizar o catálogo a partir de um endereço HTTPS com CORS habilitado para a origem do aplicativo. O cache guarda metadados. A reprodução depende da conexão com a fonte de vídeo.

Cada item precisa de ID, título, tipo, gênero, descrição, capa, stream, licença e página de origem. Use os campos `seriesId`, `season` e `episode` para agrupar episódios. Marque `pt-BR` em áudio e legendas somente após verificar a faixa correspondente. O catálogo identifica a licença e a página de origem de cada obra, incluindo as obras da Blender Foundation e do Wikimedia Commons.

Na TV ao vivo, o aplicativo importa as listas da IPTV-org e Brasil Full (IPTV-com) por HTTPS. Cada lista tem seu próprio cache e atualização. IDs iguais de emissora unem suas fontes no mesmo cartão, mesmo quando o nome exibido varia. O EPG aceita um XMLTV via HTTPS, configurado na tela de TV ao Vivo ou via `VITE_EPG_URL` no build. IDs como `TVBrasil.br@HD` também aceitam `TVBrasil.br` no guia. O provedor do guia precisa permitir CORS, e a grade deve estar atualizada.

## Validação

```sh
node scripts/validate-catalog.mjs
node scripts/check-sources.mjs
```

A primeira verificação valida o esquema usado no aplicativo. A segunda consulta cabeçalhos e intervalos de bytes das fontes. Valide também a licença, a reprodução e os idiomas antes de adicionar um título.

## Fontes alternativas e continuidade

O manifesto `public/catalog-mirrors.json` inclui cópias das mesmas obras em hospedagens independentes. O aplicativo também consulta catálogos HTTPS adicionais configurados em `VITE_CATALOG_MIRRORS` (URLs separadas por vírgula, até oito feeds remotos no total). Cada provedor atualiza separadamente a última lista válida. A indisponibilidade de um provedor não remove os títulos das outras listas.

Provedores devem usar o mesmo `id` para a mesma edição sempre que possível. Filmes com IDs diferentes podem ser unidos por título, tipo e ano. Para séries e animes, também precisam coincidir o `seriesId`, a temporada e o episódio. Edições de anos diferentes ficam separadas. Uma obra anunciada com faixa PT-BR só aceita, de outro catálogo, fontes com a faixa correspondente declarada.

O player tenta primeiro uma origem diferente se o vídeo falhar, retoma a posição em vídeos sob demanda e continua a transmissão ao vivo a partir do ponto atual da emissora. Cada player prioriza, durante a sessão, a última fonte que reproduziu o título. O aplicativo pesquisa apenas nas fontes configuradas. A qualidade da alternativa depende do arquivo e do dispositivo.

## Grade padrão e animes ao vivo

A aba TV ao Vivo consulta a grade brasileira pública do [EPG.PW](https://epg.pw/xmltv.html?lang=en). A associação inicial cobre BandNews, Band Sports e Rede Brasil. O aplicativo valida o identificador e o nome da emissora publicados na grade antes de usá-la. Um XMLTV configurado pelo usuário substitui a grade padrão.

A seção Animes ao vivo aparece quando uma das listas fornece uma fonte para uma emissora de anime identificada. O player interno tenta as fontes de mídia disponíveis. O redirecionador que falhou nos testes foi removido da seleção dessas emissoras. Os animes sob demanda do Wikimedia Commons abrem no mesmo player. Os filtros PT-BR dependem das faixas declaradas em cada título.

## Canais testados e Rio Grande do Sul

A seção TV ao Vivo abre com o conjunto de sinais testados no Chromium. O filtro **Rio Grande do Sul** destaca TVE RS, TV Pampa e TV Passo Fundo. O seletor também oferece Brasil Full, Canais Abertos e Todas as fontes. Canais Abertos é um filtro local por emissoras nacionais identificadas. O endereço publicado como exemplo para `abertos.m3u` retorna 404. A resolução no player vem do vídeo recebido. Os nomes dos canais não exibem a resolução declarada no M3U.
