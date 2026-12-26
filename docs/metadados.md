# Metadados do Velyon Play

Configure as seguintes variáveis **no servidor da Vercel**, nos ambientes desejados. Nunca use prefixo VITE_ nem salve as chaves no repositório.

| Variável | Provedor |
| --- | --- |
| TMDB_READ_TOKEN | TMDB (token de leitura existente) |
| TVDB_API_KEY | TheTVDB v4 |
| TVDB_PIN | Opcional, apenas para chaves que exigem PIN de assinante |
| OMDB_API_KEY | OMDb |
| FANART_API_KEY | Fanart.tv (chave de projeto) |

TVmaze não exige chave. Em Admin → Metadados, **Testar conexões** faz consultas reais e informa falhas de autorização ou limite. A busca de teste não modifica dados.

O identificador da Comunidade, o editor e a importação em lote priorizam o TMDB. Provedores alternativos complementam campos vazios quando título, ano ou identificadores compatíveis confirmam a obra. Resultados ambíguos exigem revisão. Fanart.tv requer um ID conhecido da obra; o pôster oficial tem prioridade, e imagens alternativas podem ser escolhidas no editor. Quando não há arte externa, permanece a extração local do vídeo/miniatura do Drive. A origem dos metadados acompanha o item no MongoDB.

Consultas de busca são reutilizadas na instância do servidor por até 10 minutos. Todas têm prazo limitado; chaves ausentes e falhas externas não impedem os demais provedores de funcionar. O teste de conexão ignora o cache de busca. A cobertura e o idioma dependem das fontes.

## Licenças e atribuição

- [TMDB](https://www.themoviedb.org/)
- [TheTVDB](https://thetvdb.com/api-information): observar a modalidade da licença e atribuir a fonte.
- [TVmaze](https://www.tvmaze.com/api): dados CC BY-SA; atribuição e compartilhamento das adaptações nos termos aplicáveis.
- [OMDb](https://www.omdbapi.com/apikey.aspx): plano gratuito com limite diário, licença CC BY-NC. A API dedicada de pôsteres exige patronato.
- [Fanart.tv](https://api.fanart.tv/): chave gratuita com atraso de acesso a novas imagens.

Metadados e imagens não concedem direitos de reprodução ou distribuição das obras. Verifique as licenças aplicáveis antes de ampliar o uso ou monetizar o aplicativo.
