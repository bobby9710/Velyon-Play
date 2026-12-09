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
