# Smart Live — revisão das fontes (21/12/2026)

- https://iptv-org.github.io/iptv/index.m3u: 11.594 entradas na data da consulta; índice de descoberta, não prova de autorização nem de funcionamento. A lista brasileira já é uma fonte do Velyon; não importar globalmente.
- https://github.com/iptv-com/iptv/raw/refs/heads/main/lists/brazil.m3u: 21 entradas, fonte já configurada. Foram encontrados manifestos HLS acessíveis e também respostas 403/404, HTTP inseguro e fontes sem CORS. Manifesto acessível não confirma reprodução de vídeo, áudio ou autorização.
- https://github.com/SEU-USUARIO/iptv-com/raw/main/lists/abertos.m3u: HTTP 404; requer URL real.
- Novas fontes de cinema independente: https://ortv.com.br/ publica dois canais abertos; ambos os players oficiais apontaram para HLS HTTPS com CORS. Manifesto e segmento acessíveis; FFmpeg decodificou vídeo H.264 1280×720 e áudio AAC em ambos. Validação no player do aplicativo permanece necessária.
- Player YouTube: tentativa de áudio primeiro; se a API oficial sinalizar bloqueio de autoplay, uma única tentativa sem áudio, com gesto para restaurá-lo e confirmação de PLAYING. Nenhuma extração de mídia do YouTube nem mascaramento de branding obrigatório.
- Critério de publicação: verificar reprodução real de vídeo e áudio de cada canal no preview configurado, não apenas o ID YouTube ou HTTP 200. Não publicar se algum resultado estiver pendente ou falhar. Nenhuma mudança de banco de dados, segredos ou catálogo de conteúdo sob demanda.
