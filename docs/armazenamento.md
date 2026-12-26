# Armazenamento da Comunidade

## Configuração inicial

1. No Google Cloud, habilite a API Google Drive e configure a tela de consentimento. Adicione os administradores que conectarão Drives como usuários de teste se o aplicativo estiver em teste.
2. Crie um cliente OAuth 2.0 para aplicativo da Web. Cadastre exatamente o URI exibido em **Admin → Armazenamento**. Para o domínio de produção padrão, use `https://velyon-play.vercel.app/api/storage`. O fluxo pede o escopo `https://www.googleapis.com/auth/drive.file`.
3. Configure `GOOGLE_DRIVE_CLIENT_ID` e `GOOGLE_DRIVE_CLIENT_SECRET` no servidor da Vercel e reimplante. Mantenha o segredo de sessão `VELYON_ACCOUNT_SESSION_SECRET` existente. Ele deriva a chave de criptografia dos tokens de renovação. Uma troca exige reconectar as contas. Não use o prefixo VITE para segredos.
4. Em **Admin → Armazenamento**, clique em **Conectar Google Drive**, autorize a conta e clique em **Atualizar contas**. Repita para cada destino. Use contas pessoais com cota disponível. O acervo de leitura anterior continua separado.
5. Não compartilhe, apague ou mova a pasta privada **Velyon Comunidade**. A aprovação libera leitura por link apenas para o arquivo aprovado. A recusa não exclui arquivos nem libera espaço. Para retirar uma publicação, revise também a permissão do arquivo no Drive.

## Teste com uma conta de destino

Envie um pequeno MP4 próprio em **Comunidade → Enviar arquivo**. Confira a detecção dos dados e a transferência. Antes da aprovação, verifique com outra conta que o vídeo não aparece no catálogo e permanece privado. Em **Admin → Contribuições**, abra a fonte com a conta de destino indicada, confira os direitos e a capa e aprove. Verifique a reprodução com outra conta Velyon após o processamento do Google. Pause a conta em Armazenamento e confira se o próximo envio usa outro Drive.

## Operação

Em **Admin → Armazenamento**, **Remover conta** exige confirmação e exclui o cadastro e o token de renovação no MongoDB, sem excluir arquivos, alterar permissões no Google ou remover títulos publicados. A ação é bloqueada enquanto houver sessões de envio válidas e pendentes ou contribuições aguardando revisão nessa conta. Pause os envios antes de resolver as pendências. É possível conectar a conta novamente; será criada uma nova pasta privada para novos envios, e os arquivos anteriores permanecem na pasta original. Para retirar também a autorização OAuth no Google, gerencie os aplicativos conectados na própria conta Google.

Os novos uploads ficam organizados em **Velyon Comunidade → Filmes / Séries / Doramas / Animes / Curtas / Documentários → título da obra → Temporada NN** (temporada apenas para episódios). O destino é mostrado antes do envio. Curtas podem ser selecionados explicitamente ou identificados pela duração menor que 40 minutos; o navegador tenta ler a duração do arquivo local e o colaborador pode corrigir os metadados. A API reutiliza pastas privadas existentes na conta escolhida e registra reservas de IDs no MongoDB para evitar duplicação em envios simultâneos. Os arquivos recebem nomes de título e, quando aplicável, SxxExx, com um sufixo único para evitar colisões. A distribuição continua por espaço livre e pode separar uma obra entre contas distintas. Arquivos anteriores permanecem na localização em que foram enviados. Alterações posteriores de metadados na moderação não movem fisicamente o arquivo. Não mova, renomeie ou compartilhe as pastas gerenciadas.

Cada início de transferência reserva espaço por até 24 horas. O app consulta cotas, desconta reservas e usa a conta ativa disponível com maior saldo. O limite é de cinco inícios por conta Velyon por dia UTC e 5 GiB por vídeo MP4 ou WebM. Se o navegador não concluir o PUT direto, o servidor pode mediar a retomada em blocos de 2 MiB. Mantenha a aba aberta. A retomada manual depende da sessão mantida nessa tela e não sobrevive ao fechamento da página. O servidor verifica proprietário, pasta, tamanho, tipo declarado e identificador da transferência. O administrador ainda precisa conferir o conteúdo.

A conexão usa as coleções storage_accounts, storage_oauth, storage_folders, storage_transfers e storage_limits do banco velyon_play, além de community_submissions e shared_catalogs. O banco deve suportar transações. Não registre URLs de sessão de upload, códigos OAuth ou tokens.

[OAuth para aplicações web](https://developers.google.com/identity/protocols/oauth2/web-server) · [Uploads do Drive](https://developers.google.com/workspace/drive/api/guides/manage-uploads)
