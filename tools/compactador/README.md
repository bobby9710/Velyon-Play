# Velyon Compactador

Ferramenta local para MP4 e WebM. Extraia o ZIP antes de abrir. Requer Python 3.9 ou superior com Tk, FFmpeg e FFprobe. O rclone é opcional.

## Windows

Instale Python 3 com Tcl/Tk e FFmpeg. Com o winget, execute no Terminal

    winget install -e --id Python.Python.3.12
    winget install -e --id Gyan.FFmpeg

Depois abra Iniciar.bat. Se o sistema não localizar o FFmpeg, copie ffmpeg.exe e ffprobe.exe para a mesma pasta do velyon.py.

## Linux Mint ou Ubuntu

No terminal, dentro da pasta extraída, execute

    sudo apt install python3 python3-tk ffmpeg
    sh iniciar.sh

## Como usar

1. Selecione a origem e um destino local existente fora dela. Reserve espaço para uma cópia completa. Mantenha os arquivos de origem inalterados durante o processo.
2. Clique em **Otimizar pasta**. Cada execução cria um lote Velyon-... com a pasta Videos e o Relatorio.csv. Subpastas e nomes são preservados. Outros formatos são ignorados.
3. Confira o relatório e teste os vídeos no aparelho. Mantenha seu backup. Se cancelar, os arquivos já concluídos permanecem no destino.

## Google Drive opcional

Instale o rclone com `winget install -e --id Rclone.Rclone` ou `sudo apt install rclone`. Execute `rclone config`, crie uma conexão chamada velyon do tipo Google Drive (drive), use uma conta com permissão de escrita e autorize no navegador. Use uma conexão sem pasta raiz personalizada. Guarde o arquivo de configuração em segurança.

Marque o envio no aplicativo e cole o link da pasta do Drive monitorada pelo Velyon. Teste primeiro com uma pasta pequena. Todos os vídeos processados, inclusive originais sem economia, serão enviados com as subpastas. O programa usa --immutable e --checksum. Arquivos iguais podem ser ignorados, e conflitos com arquivos diferentes devem gerar erro. Use uma pasta vazia para evitar conflitos. O aplicativo não apaga os arquivos do Drive nem altera compartilhamentos. A importação no catálogo depende da configuração do Velyon.

## O que é preservado

O FFmpeg reorganiza o contêiner com -map 0 e -c copy. Não há recodificação. A ferramenta só aceita uma versão menor se as verificações das faixas, hashes SHA-256 dos pacotes, tempos e capítulos coincidirem. Metadados gerais do contêiner podem mudar. Se a tentativa falhar ou não reduzir o tamanho, o programa copia o original e indica o motivo. Isso também pode copiar um arquivo que já estava corrompido. A ferramenta não repara vídeos nem converte codecs incompatíveis.

Não existe percentual mínimo de economia. Vídeos já comprimidos frequentemente ficam com o tamanho original. O ZIP é apenas para distribuir o programa.
