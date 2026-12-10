# Catálogo

O manifesto `public/catalog.json` é incluído nas versões empacotadas e servido na Web. `VITE_CATALOG_URL` permite atualizar o catálogo a partir de um endereço HTTPS com CORS habilitado para a origem do aplicativo. O cache guarda metadados. A reprodução depende da conexão com a fonte de vídeo.

Cada item precisa de ID, título, tipo, gênero, descrição, capa, stream, licença e página de origem. Use os campos `seriesId`, `season` e `episode` para agrupar episódios. Marque `pt-BR` em áudio e legendas somente após verificar a faixa correspondente. O catálogo inicial atribui as obras abertas ao Blender Foundation e aponta para suas páginas de origem.

Na TV ao vivo, a lista brasileira do IPTV-org é uma fonte externa. O EPG aceita um XMLTV via HTTPS, configurado na tela de TV ao Vivo ou via `VITE_EPG_URL` no build. IDs como `TVBrasil.br@HD` também aceitam `TVBrasil.br` no guia. O provedor do guia precisa permitir CORS, e a grade deve estar atualizada.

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

A seção Animes ao vivo reúne as emissoras identificadas de anime da lista brasileira do IPTV-org. Esses canais mantêm as funções de TV ao vivo, e as opções de áudio e de legenda da seção sob demanda continuam dependentes das faixas confirmadas em cada título. Os canais identificados oferecem também a página oficial da Pluto TV quando a distribuição restringe a reprodução dentro do aplicativo.

## Canais testados e Rio Grande do Sul

A seção TV ao Vivo abre com o conjunto de sinais testados no Chromium. O filtro **Rio Grande do Sul** destaca TVE RS, TV Pampa e TV Passo Fundo. A lista do IPTV-org continua disponível no seletor. A resolução no player vem do vídeo recebido. Os nomes dos canais não exibem a resolução declarada no M3U.

Os links oficiais de iCarly e Bob Esponja oferecem acesso à Pluto TV quando o fluxo externo do canal não abre no navegador. Não há retransmissão do conteúdo pelo Velyon.
