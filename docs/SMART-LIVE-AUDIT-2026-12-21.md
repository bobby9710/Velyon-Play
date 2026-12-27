# Auditoria de canais brasileiros — 21/12/2026

Inventário atual: 403 identidades técnicas distintas. Primeira execução em
[GitHub Actions](https://github.com/bobby9710/Velyon-Play/actions/runs/50867083102)
produziu diagnóstico individual (artefato JSON, sem URLs, retenção sete dias).

| Resultado inicial | Quantidade |
|---|---:|
| Manifesto HLS reconhecido | 96 |
| Dos HLS, com CORS compatível | 95 |
| Redirecionamentos HTTP 301/302 | 113 |
| Sem HTTPS | 83 |
| Host não verificado | 30 |
| HTTP 403/404 | 62 |
| Demais erros ou formatos | 19 |

HLS + CORS não confirma vídeo, áudio, atualização do sinal nem autorização.
Não importar em massa. A auditoria permite apenas HTTPS com DNS público
(sem credenciais, TLS validado e IP fixado para cada conexão), consumo limitado
de bytes e até três redirecionamentos HTTPS verificados; sem leitura de segmentos.
As fontes existentes continuam preservadas. A terceira URL fornecida é 404.
As prioridades locais agora incluem cooldown de dois minutos após falha, sem
descartar alternativas. Testes automatizados corrigidos para selecionar canais
RS Sports por ID, não por texto parcial.

## Sinal novo aprovado tecnicamente em preview
TV LatinaSat: https://www.latinasat.com.br/ disponibiliza explicitamente seu
link M3U8 para players IPTV. O manifesto e um segmento responderam HTTP 200
com CORS *, FFmpeg decodificou quatro segundos (118 quadros H.264, 1280×720,
áudio AAC estéreo), logo oficial PNG 500×382 conferida. Identidade
TVLatinaSat.br preserva deduplicação com listas externas. A reprodução no
player do Velyon e estabilidade em aparelhos reais ainda exigem validação.

## Segunda execução
[GitHub Actions](https://github.com/bobby9710/Velyon-Play/actions/runs/50867484942)
também concluiu com 403 identidades. Após seguir redirecionamentos HTTPS
verificados, 209 manifestos identificados (104 com CORS e 105 sem CORS),
83 sem HTTPS, 30 hosts não verificados, 62 HTTP 403/404 e 19 outros erros.
Nenhum desses números é aprovação automática de reprodução ou direitos.
