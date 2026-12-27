# Homologação somente leitura do Google Drive

Execute apenas em Preview com credenciais de leitura já configuradas. Não habilite rotinas de escrita e não use a conta administrativa. O procedimento não altera, move, exclui nem compartilha arquivos.

1. Abra o estado da API com `GET /api/acervo?status=1` e confirme configuração esperada.
2. Liste o acervo com `GET /api/acervo` e localize o ID de um vídeo de teste.
3. Leia metadados com `GET https://www.googleapis.com/drive/v3/files/{ID}?fields=id,name,size,mimeType` usando o token de serviço no cabeçalho Authorization. Não inclua token nos logs.
4. Solicite somente cabeçalhos ao Velyon com `HEAD /api/acervo?id={ID}`. Compare Content-Type, Content-Length quando conhecido e Accept-Ranges com os metadados.
5. Leia um pequeno trecho com `GET /api/acervo?id={ID}` e `Range: bytes=0-1023`. Confirme 206, Content-Range correspondente e comprimento de 1024 bytes (ou menos se o arquivo for menor).
6. Abra o título no player e avance/retroceda. Confirme que o navegador solicita novos intervalos e mantém a reprodução.
7. Feche o player durante uma transferência e confirme que a leitura upstream é cancelada.
8. Carregue a miniatura e compare GET com HEAD. HEAD não deve retornar corpo.
9. Registre status, cabeçalhos sem credenciais, tempos e modelo do dispositivo. Nunca registre token, cookie ou URL privada.

A homologação usa apenas listagem, metadados, leitura de mídia, Range e miniatura. Se não houver credenciais disponíveis, não simule um resultado de Drive real.