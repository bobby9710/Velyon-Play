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

Cada início de transferência reserva espaço por até 24 horas. O app consulta cotas, desconta reservas e usa a conta ativa disponível com maior saldo. O limite é de cinco inícios por conta Velyon por dia UTC e 5 GiB por vídeo MP4 ou WebM. Se o navegador não concluir o PUT direto, o servidor pode mediar a retomada em blocos de 2 MiB. Mantenha a aba aberta. A retomada manual depende da sessão mantida nessa tela e não sobrevive ao fechamento da página. O servidor verifica proprietário, pasta, tamanho, tipo declarado e identificador da transferência. O administrador ainda precisa conferir o conteúdo.

A conexão usa as coleções storage_accounts, storage_oauth, storage_transfers e storage_limits do banco velyon_play, além de community_submissions e shared_catalogs. O banco deve suportar transações. Não registre URLs de sessão de upload, códigos OAuth ou tokens.

[OAuth para aplicações web](https://developers.google.com/identity/protocols/oauth2/web-server) · [Uploads do Drive](https://developers.google.com/workspace/drive/api/guides/manage-uploads)
