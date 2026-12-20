# Velyon Live 0.2.33 — revisão do preview
Após a falha reportada por Robert, a lista especulativa de oito canais do YouTube foi removida. A busca sob demanda dependia de credenciais e disponibilidade, e não havia comprovação de reprodução. Os canais de assinatura e as transmissões ocasionais não são tratados como canais contínuos. O endpoint de busca, o cache e o player experimental foram removidos; o Guardian administrativo original permanece intacto.

## Fontes aceitas
A lista **Fontes oficiais testadas** contém sinais HLS publicados pelos próprios operadores públicos. Não usa proxy de retransmissão, extrai mídia do YouTube ou acessa sinais pagos.
| Emissora | Página oficial | Resultado real no player Velyon (20/12/2026) |
| --- | --- | --- |
| TV Assembleia RS (nova) | https://ww4.al.rs.gov.br/tv-assembleia | 1280×720, +3,51 s, +105 quadros |
| TVE RS (fonte oficial atualizada) | https://www.tve.com.br/inicial | 1920×1080, +3,46 s, +210 quadros |
| TV Câmara Federal (existente) | https://www.camara.leg.br/tv/como-sintonizar | 1920×1080, +3,51 s, +105 quadros |
| TV Brasil (existente) | https://tvbrasil.ebc.com.br/webtv | 1280×720, +3,44 s, +105 quadros |
| Canal Gov (novo) | https://canalgov.ebc.com.br/ao-vivo | 1280×720, +3,45 s, +105 quadros |

Teste em Chromium com build Velyon local, HLS real sem interceptação de mídias ou respostas falsas; cada imagem oficial foi decodificada, vídeo em movimento e zero erros de rede na janela medida. Ambiente de teste usa proxy HTTPS gerenciado com tratamento de certificado limitado ao Chromium de teste, não ao aplicativo nem à produção. A qualidade é observada e pode variar. Não é garantia 24/7, nem teste de hardware físico.
O script opt-in `node scripts/check-live-real.mjs` executa a validação em uma rede com HTTPS e Chromium disponíveis após `npm run build`. Não é incorporado à suíte CI determinística por depender de sinais externos variáveis. O teste deve medir avanço e quadros adicionais, não apenas manifesto ou iframe.

Logotipos publicados nas páginas oficiais foram disponibilizados como arquivos locais, para evitar a marca genérica do Velyon e falhas de imagens externas. Fundos contrastantes preservam legibilidade. Mantidos canais preexistentes e fontes alternativas, Kids, comunidade, catálogo e dados de usuários. CNN, SBT News e Record News não são promovidos à lista oficial sem confirmação real; Discovery/History/Discovery Kids e TV Câmara Porto Alegre não foram confirmados. Não houve ampliação de fontes pagas ou alterações no MongoDB real.
