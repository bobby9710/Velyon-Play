# Smart Live MultiSource — 21/12/2026

## Inventário
Auditoria offline de todas as entradas das listas disponíveis, executada com
`node scripts/audit-live-playlists.mjs global.m3u br.m3u brazil.m3u abertos.m3u`.

| Lista | Entradas | Identificadores brasileiros | HTTPS | Outros |
|---|---:|---:|---:|---:|
| IPTV-ORG index | 11594 | 407 | 320 | 87 |
| IPTV-ORG countries/br | 410 | 402 | 315 | 87 |
| IPTV-COM Brazil | 21 | 21 | 17 | 4 |

A lista abertos aponta para SEU-USUARIO e retorna 404. 403 identidades brasileiras distintas; 320 têm HTTPS; nenhuma possui mais de um URL HTTPS distinto nas três listas quando agrupadas por identidade técnica. Oito entradas na lista br têm identificadores estrangeiros (por exemplo, feeds em português), portanto não contam como emissoras brasileiras. HTTPS não significa autorização, reprodução, HD ou estabilidade. Não foi feita importação em massa, nem conexão a cada emissora não verificada. As duas listas brasileiras existentes continuam configuradas; não há novos VOD.

## Novos canais
RS Sports 2, 3 e 4 — fontes oficiais divulgadas para provedores:
https://www.rsnewswebtv.com.br/pagina/links-m3u8rtmp-dos-canais-da-rs-news
HTTP 200, CORS *, FFmpeg decodificou vídeo e áudio por quatro segundos (234, 110 e 219 quadros respectivamente). Programações distintas, não devem servir de alternativa uma à outra. Validação do player Velyon ainda necessária. A alternativa existente TVE RS (PROCERGS) também decodificou 240 quadros e áudio em quatro segundos.

## Comportamento
- Deduplica variantes técnicas SD/HD/4K; preserva identificadores regionais e primeiro card. Mantém fontes distintas; uma variante externa que já tenha sido favoritada por ID antigo pode exigir refavoritar.
- URL HTTPS validado (sem credenciais); preferência de reprodução por engine, armazenada localmente por até sete dias com chave compacta, sem copiar URLs para armazenamento. O navegador testa hosts independentes antes de variantes do mesmo host.
- Player web e AVPlay tentam próxima fonte após erro, finalização inesperada ou ausência de avanço; confirmação web exige vídeo decodificado e avanço. Prévia usa mesma ordem, um decoder de cada vez. Pausas intencionais não devem acionar troca. Sem sondagem automática de milhares de streams: atualização periódica das listas e observações durante reprodução real.
- Admin/TV ao Vivo: inventário paginado de fontes, atualizar listas, testar canal, redefinir prioridade local. Guardian: última observação por fonte (sem expor URL/token).
- YouTube continua fallback oficial para canais selecionados, com as proteções Kids existentes. Sem extrair URLs do serviço; nenhum novo feed não revisado entra no Kids.

## Condição de publicação
Aguardar CI e reprodução real de canais novos e alternativos, regressão da seleção YouTube, e confirmação em dispositivos. Não avançar a produção se houver falhas ou pendências. Monitor central de disponibilidade por fonte e edição compartilhada das prioridades não foram implementados.
