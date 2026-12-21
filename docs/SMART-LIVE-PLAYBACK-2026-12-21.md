# MultiSource — reprodução individual (21/12/2026)

[AUDIT 104](https://github.com/bobby9710/Velyon-Play/actions/runs/50870198118)
testou 104 identidades de uma auditoria anterior. 93 decodificaram vídeo e áudio;
6 em revisão de direitos; 5 não aprovadas (2 limite de amostra; 1 HTTP 404;
1 vídeo/áudio ausente; 1 falha de decodificação). Amostras temporárias de HLS
sem criptografia, com CORS no manifesto e segmentos, conexão HTTPS pública
validada a cada salto, FFmpeg sem acesso à rede. Não foram exportadas mídias.

Metadados de idioma: 3 por, 85 unknown, 2 und, 2 eng, 1 las.
A origem brasileira é catalogada por identidade e dados do IPTV-org, não é
uma afirmação de idioma de todas as atrações nem de autorização da emissora.
Não adicionar canais pagos, não presumir autorização em links de terceiros.
Monitoramento e prioridades: alterações isoladas do catálogo real; preferências
compartilhadas por identidade e hash da fonte, autenticação admin, revisão
otimista, limite 512, failover local permanece; métricas de fonte por canal,
retenção 7 dias, produção com configuração explícita e sessão autenticada.

Os 93 decodificados correspondem a 90 candidatos de identidade BR sem
metadado explicitamente em idioma estrangeiro, 87 presentes nas duas listas
já configuradas. O novo filtro IPTV · amostras validadas destaca esses
canais preexistentes e só inclui a fonte com identidade/hash correspondente.
Não importa novamente nem altera a seleção padrão. Três candidatos ausentes
das listas configuradas (CINDIE, IMPD TV Worldwide, Rede Impacto Gospel)
não serão importados de um índice global sem confirmar a fonte autorizada.
