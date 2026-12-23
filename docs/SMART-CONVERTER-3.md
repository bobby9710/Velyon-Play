# Velyon Smart Converter 3.0 — preview

- No paid conversion service or separate software installation is required by the browser conversion path.
- MP4 and WebM follow the existing upload/approval flow unchanged. MKV files up to 10 GiB may be selected, with the existing 5 GiB limit for the final MP4; the existing daily and batch quotas still apply.
- Small MKV files retain the previous FFmpeg/WASM path, including support for text subtitles. Large MKV files use a dedicated worker, read-only FFprobe/WORKERFS inspection and Mediabunny packet-by-packet conversion. A 4 MiB write buffer stores the output in origin-private disk storage (OPFS). Compatible H264/AAC can be copied without re-encoding. AC3/EAC3 can be decoded with the bundled software codec and encoded to AAC; existing channel count and language must match.
- WebCodecs transcoding depends on the codecs available on the device. Multiple video tracks, unsupported or unrecognized tracks, missing storage, and incomplete conversions fail before upload. The initial 3.0 release blocked internal subtitles on large MKV files instead of dropping them; the follow-up preview below adds text subtitle extraction. Small MKV text subtitles use the old converter.
- Original file remains untouched. Temporary output is released after transfer or single-file reset; stale abandoned files are cleared from the dedicated OPFS directory after 48 hours. Retrying within the same screen retains the already-completed conversion and existing resumable upload ticket.
- HTTPS direct MKV links can be submitted for review or imported by admin; Android uses its existing Media3 player, desktop may use existing MPV when installed. Playback on web/TV depends on container and codecs. Direct MKV files are not accepted by the Drive upload API: the automatic converter outputs MP4 to retain compatibility. Never approve a direct link without testing it.
- Preview only: no production deployment, database migration, new credentials, or additional paid service. No real media was used in testing. Physical Android/TV/Fire Stick devices are not covered by browser automation.

## Tests

```sh
npm ci
npm run build
node --test scripts/tests/*.test.mjs
npx playwright test tests/community-batch.spec.mjs tests/community-mkv.spec.mjs tests/smart-converter-stream.spec.mjs
# Optional larger fixture (~4.7 GiB, requires sufficient local disk)
VELYON_LARGE_FIXTURE_SECONDS=900 npx playwright test tests/smart-converter-stream.spec.mjs --grep 'MKV grande'
```

The multi-GiB tests use synthetic H264 media, Chromium with a persistent isolated browser profile (OPFS quota), and FFprobe/FFmpeg only for generating and independently decoding the test fixtures. They do not upload to Drive or any network media service.

Optional boundary case: `VELYON_TEST_10GB=1 npx playwright test tests/smart-converter-stream.spec.mjs --grep 'aproximadamente 10 GB'`. This creates a real 10 GB synthetic MKV and verifies that a lossless output exceeding 5 GiB is blocked with no partial temporary output.

Local validation (2026-12-22): 2,024,481,888 → 2,024,463,475 bytes and 5,062,046,615 → 5,062,007,500 bytes converted; duration and sampled decoding at the start/end verified. A 10,124,654,543-byte file was safely rejected by the output cap. Separate dual-audio 5.1 AC3/AAC conversion preserved Portuguese/English and channel count. Web build passed; 187 unit tests passed, 2 environment-dependent tests skipped; 16 Community/storage browser scenarios passed after updating the expected source-format list.

## Revisão de 23/12/2026 — homologação de identificação e legendas
- O formulário de lote mostra capa, ano, gênero, duração, fonte e sinopse retornados na identificação; título/ano podem ser revisados e consultados novamente. Sem correspondência confiável, não inventa metadados. Se faltar capa oficial, tenta obter um quadro local após a conversão.
- O conversor incremental extrai legendas internas de texto em WebVTT por WORKERFS (limites de memória explícitos), incorpora as faixas no MP4 e valida quantidade e idiomas antes do envio. O vídeo original nunca é alterado. Legendas gráficas continuam bloqueadas, e estilos ASS/SSA podem não ser mantidos.
- A presença da faixa WebVTT no contêiner não garante que todos os players/clientes a exponham. Validar seleção e renderização de legendas em dispositivos reais antes de liberar em produção.
- Testes sintéticos cobrem áudio duplo com legendas em dois idiomas, metadados em lote e integridade de saída. O fluxo continua sujeito à autorização de distribuição e aprovação administrativa.

### Gate de reprodução multifaixa
- Teste local de remux em disco: MKV sintético 2.030.979.351 bytes, duração 360 s, H264, dois AAC em português e inglês e duas legendas em texto. Áudios foram decodificados separadamente (440 Hz e 880 Hz); o texto e o idioma de cada legenda foram inspecionados nos pacotes. É um teste do muxer em Node/FFmpeg, não a execução integral do worker browser.
- O último cue podia se estender até o fim do MP4 em alguns leitores. A revisão preenche o intervalo final com cue transparente, preservando o tempo do último texto. O teste automatizado passa a verificar a duração, não só a presença da faixa.
- O player agora expõe a seleção nativa de áudio em MP4 quando o navegador oferece AudioTrackList. A compatibilidade precisa ser comprovada no Chromium/WebView e nos demais clientes; a existência das faixas no contêiner não comprova que o player as reproduza ou permita trocá-las. O teste de aceitação com MP4 real convertido deve passar antes do merge.

## Reprodução multifaixa — experimental (preview)
O conversor incremental mantém as faixas no MP4 e grava um índice WebVTT
limitado em uma caixa MP4 ignorável, evitando milhares de requisições somente
para recuperar legendas. O reprodutor experimental usa HTTP Range em envios
aprovados da Comunidade, e seleciona uma trilha AAC sem recodificação ou
modificação do arquivo armazenado (as demais trilhas são marcadas como
`free` na visão virtual do MP4). O servidor limita o índice, valida os
intervalos e não aceita URLs arbitrárias. Links externos e arquivos que não
integram o armazenamento gerenciado continuam no player oficial do Drive.

A rota fica desligada por padrão e só aceita `VERCEL_ENV=preview` com
`VELYON_MANAGED_PLAYBACK=1`. O frontend experimental usa
`VITE_MANAGED_PLAYBACK=1`. Antes de habilitar produção, é obrigatório validar
reprodução real do Drive, troca de áudio/legenda com mídia de mais de 1,8 GiB,
consumo de banda/latência e compatibilidade física Android/TV. A simulação
Playwright não substitui a validação do Drive. MP4 fragmentado, legendas
gráficas ou tabelas/edições incompatíveis não são silenciosamente aceitos.
