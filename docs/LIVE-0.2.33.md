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

## Expansão de 20/12/2026 — revisão em preview
Seis canais passam a integrar a lista oficial (quatro já existentes no catálogo geral, com IDs preservados, e dois inéditos). Fontes previamente testadas foram revalidadas.
| Emissora | Classificação | Fonte oficial | Reprodução real Velyon |
| --- | --- | --- | --- |
| TV Pampa | RS, regional, notícias, variedades | https://www.tvpampa.com.br/aovivo/ | 1920×1080, +3,51 s, +106 quadros |
| Masper TV | RS, regional, variedades | https://www.maspertv.com.br/ao-vivo/ | 1920×1080, +3,51 s, +105 quadros |
| Rede Brasil | variedades, filmes, séries, desenhos, notícias | https://www.redebrasileiradetv.com.br/ | 1280×720, +3,51 s, +104 quadros |
| TV Cultura | cultura/educação, desenhos, notícias | https://tvcultura.com.br/aovivo/ | 960×540, +3,50 s, +105 quadros |
| RS Sports | esportes (não classificada como Rio Grande do Sul) | https://www.rsnewswebtv.com.br/pagina/links-m3u8rtmp-dos-canais-da-rs-news | 1280×720, +3,51 s, +87 quadros |
| Rede QDM | variedades | https://redeqdmdetelevisao.com.br/dados-pra-operadora/ | 768×432, +3,46 s, +106 quadros |

Aprovados 11/11 sinais reais e imagens no build Velyon Chromium, em lotes de três; zero erros de rede na execução final. Primeiro lote simultâneo de 11 provocou erros de conexão do ambiente, então foi repetido com limite de concorrência e bloqueio apenas de imagens/fontes externas não relacionadas (sem interceptação de mídia). Logotipos locais extraídos dos sites oficiais; RS Sports usa a marca do grupo RS News Play, não uma marca inventada. A grade dos canais mistos permite múltiplos filtros sem duplicação nem promessa de programação específica a todo instante. RS Sports não é do RS apenas pelo nome. TV Litoral falhou parsing do manifesto; RS Series apresentou futebol, portanto não listado como séries; RS TV e RS News não foram incluídas por ausência de classificação e marca específicos confirmados; TV Sonata reproduziu, mas termos exigem autorização de parceiros para retransmissão, não confirmada. Não incluídas grades pagas ou fontes restritas. 
Testes: 113 unitários/API aprovados, 2 integrações Mongo isoladas ignoradas; 3/3 E2E focados (desktop, celular, TV simulada), catálogo e build aprovados. Preservados dados reais, canais anteriores e produção. Não houve teste físico ou garantia de disponibilidade contínua.

## Guia de programação e canais selecionados por Robert
- 33 canais explícitos do YouTube, em fonte própria e na Seleção Velyon; não classificados como sinais testados até reprodução real. Identidade Velyon, guia responsivo, categorias, mini prévia silenciosa por foco/hover, alternativa em cartões. Apenas grade XMLTV real; sem inventar dados futuros.
- API com autenticação obrigatória em produção e acesso limitado à lista pública no preview de perfil local (rota existente /api/music?live=1, reutilizada para evitar função serverless adicional) resolve handle/ID e busca em search.list com eventType=live, confere pelo videos.list transmissão efetivamente iniciada, não encerrada, pública, incorporável e disponível no Brasil. Revalida antes da reprodução e a cada minuto, não usa IDs de gravações como fallback. Erro ou indisponibilidade interrompe reprodução. Sem scraping, downloads ou proxy de mídia.
- Logotipos oficiais de channels.list carregados à medida que as linhas ficam visíveis; letras neutras se não houver imagem. Cache técnico em youtube_live_resolution_v1 e orçamento compartilhado em youtube_live_budget_v1, separados dos dados do catálogo. Usa as variáveis de servidor já existentes VELYON_YOUTUBE_API_KEY, VELYON_MONGODB_URI, sessão de conta; limite próprio conservador de 45 buscas e 4000 consultas/dia; cache negativo até 60 minutos. Preview anônimo limitado por janela de 10 minutos com endereço de rede pseudonimizado por HMAC e orçamento global; nenhum acesso a dados pessoais ou de catálogo. Não garante disponibilidade 24h.
- Kids: guia separado, respeita permissão YouTube dos responsáveis; lista restrita e confirmação por vídeo de madeForKids, sem conteúdo etário restrito. Rick and Morty e canais não identificados ficam fora. A classificação feita pelo YouTube não substitui avaliação dos responsáveis; player incorporado pode exibir recursos próprios da plataforma.
- Testes determinísticos do novo fluxo comprovam rejeição de transmissão encerrada, troca de ID, tratamento de ausência de live, filtros, navegação e prévia. A reprodução real dos novos canais requer credencial/API e uma live ativa; não alegar confirmação real sem evidência. Não publicar em produção até aprovação.
