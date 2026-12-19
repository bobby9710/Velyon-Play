# Catálogo individual — candidato 0.2.26

Status: **arquitetura aprovada para homologação isolada; candidato 0.2.26**. Base: 0.2.25, commit
`77faebb3e574e35148555f91fcdf308e19633dc7` ([PR #12](https://github.com/bobby9710/Velyon-Play/pull/12)).
Não integrar main, migrar dados reais ou publicar produção sem aprovação explícita.
Os manifestos Web/Android, Desktop (Tauri), Tizen e webOS estão alinhados em 0.2.26; nenhuma alteração nativa de protocolo.

## Problema e contrato

A PR #12 elevou o limite operacional de 1 para 3 MiB, sem alterar o fato de
`shared_catalogs` guardar toda a lista em um documento por ambiente. O documento
BSON do MongoDB tem teto de 16 MiB; o transporte e a ponte nativa possuem tetos
menores. Elevar repetidamente o limite não resolve a arquitetura.

Novo armazenamento (por ambiente `catalog-development|preview|production`):

- `shared_catalog_v2_state`: revisão global, destaques, ordem/visibilidade das
  prateleiras e presença de edições do acervo; **não contém a lista**.
- `shared_catalog_v2_entries`: um documento por vídeo (filme, série, anime, curta,
  etc.) ou edição de metadados de Drive; guarda a identidade estável, posição e
  chaves de fonte e episódio. Nenhuma alteração no formato dos vídeos retornados.
- `shared_catalogs`: snapshot legado congelado durante v2, marcado `migrated:true`.
  A existência do estado v2, e não uma variável de ambiente, define a origem de
  verdade. Se o estado sumir mas o marcador permanecer, falha fechada: não
  retornamos silenciosamente um snapshot antigo.

Índices: identidade única (scope/grupo/chave), posição única (scope/grupo/posição)
para paginação keyset, episódio único (scope/kind/seriesId/temporada/episódio
serializados), fonte, tipo/Kids, série/temporada/episódio. Fonte não única protege
a migração de duplicatas manuais históricas; novos conflitos de fonte são
rejeitados. As regras existentes de importação e reclassificação permanecem.
As posições dos registros existentes são mantidas em edição, append, prepend e
remoção; reordenação arbitrária pode exigir rebalanceamento.

## Compatibilidade e API

O endpoint permanece `/api/catalog-shared` GET/POST/OPTIONS. O Admin continua
autenticado pela mesma chave; nenhuma regra de aprovação Kids, moderação Shorts
ou acesso ao Drive muda. O `Accept: application/json; velyon-catalog=2` é
encaminhado pela ponte **já existente** no Android (ao contrário de cabeçalhos
personalizados). Não há alterações nativas previstas.

- Sem v2 ativo, a API entrega o catálogo v1 e aceita POST v1. O cliente novo
  automaticamente usa esse contrato, inclusive contra servidor antigo.
- Com v2 ativo, um cliente atualizado recebe
  `{format:2,version:1,revision,settings,items,driveEdits?,nextCursor}`.
  Continua com `?cursor=<token>` e o mesmo Accept. Até 200 registros por página;
  alvo 768 KiB, teto real de 3 MiB (entrada individual limitada a 2 MiB).
  O cursor inclui ambiente, revisão e visibilidade do Drive. Revisão ou
  autorização diferente retorna 409. O cliente reinicia uma vez, sem misturar
  páginas. O Drive particular nunca é enviado ao público.
- POST moderno: `{format:2,revision,items:{upsert,remove,order?},driveEdits:{upsert,remove,order?},hasDriveEdits,settings}`.
  Resposta compacta `{format:2,revision}`. Revisão obsoleta: 409. Lote acima
  de 3 MiB: 413, sem publicar parcialmente. A aplicação divide importações Kids
  nos lotes existentes 5/10/20; outros lotes grandes devem ser divididos.
- O POST v1 continua convertível em operações individuais enquanto os catálogos
  atual e resultante couberem em 3 MiB. Campos opcionais não enviados por um
  cliente antigo mantêm os valores existentes. GET v1 mantém o formato
  `{version:1,revision,items,...}`. Acima de 3 MiB, retorna 413 com pedido de
  atualização; **não há como manter entrega integral ilimitada para um binário
  antigo sem atualizar seu protocolo**. O cliente legado pode exibir o catálogo
  local estático em vez do erro, conforme seu tratamento preexistente.
- Comunidade: publicação e mudança de status persistidas na mesma transação.
  A aprovação moderna retorna revisão, e o Admin recarrega o catálogo paginado.
  A aprovação legada retorna `catalog` como antes, se couber; rejeita excesso
  antes de aprovar. O fluxo de arquivos/capas e autorização de compartilhamento
  existente não é alterado (a operação externa de compartilhamento não é
  transacional com MongoDB).
- O cliente continua montando o catálogo completo em memória **apenas depois**
  de todas as páginas para preservar pesquisa, filtros, agrupamento, recomendações,
  favoritos, prateleiras e Kids. Já há paginação visual no Admin e no Admin Kids.
  Esta proposta escala armazenamento e transporte, não é ainda navegação
  lazy-loaded por consulta nem sincronização incremental entre revisões.
  O servidor lê a revisão completa para validar invariantes e deduplicação antes
  de um write, embora escreva só os registros alterados. Limite de validação
  atual: 10.000 itens e até 10.000 edições de Drive; novos limites exigem testes.

## Migração reversível e proteção operacional

**Nenhuma migração automática no carregamento, deploy ou API.** Script
`scripts/migrate-catalog-v2.mjs` só conecta a URI explícita
`VELYON_CATALOG_MIGRATION_URI` (não reutiliza variável de produção). Não coloque
credenciais no shell history, argumentos, logs ou repositório. Requer replica set
e permissão de criação de índices no momento autorizado.

Sequência recomendada após aprovação, primeiro em réplica de homologação com
dados fictícios:

1. Atualizar **servidor e clientes** com o código compatível, mantendo o estado
   legado; verificar navegação e fluxo editorial sem migrar. Não permitir que
   instâncias antigas ou URLs de deploy antigas escrevam no banco após cutover.
   A aplicação 0.2.25 anterior ao patch **não conhece o marcador**.
2. Pausar gravações administrativas e aprovações Comunidade durante o cutover,
   conferir o escopo alvo, permissões e snapshot/backup seguro da base.
3. Rodar somente dry-run:
   `node scripts/migrate-catalog-v2.mjs --scope catalog-preview --mode dry-run`.
   Valida e informa contagens, revisão e bytes; não cria índices nem grava.
4. Exportar (arquivo privado, criado com 0600, sem sobrescrever):
   `node scripts/migrate-catalog-v2.mjs --scope catalog-preview --mode export --out backup-preview.json`.
5. Aplicar **somente após autorização**:
   `node scripts/migrate-catalog-v2.mjs --scope catalog-preview --mode apply --confirm catalog-preview`.
   Cria índices idempotentes; transação insere documentos, marca o legado, grava
   o estado e valida equivalência semântica antes do commit. Se falhar, o catálogo
   não muda (índices já criados podem permanecer). Reexecução não duplica dados.
6. Conferir contagem por grupo, revisão, conteúdo/ordem, Kids, Drive privado,
   prateleiras, fontes, duplicatas, edição individual, importação e Comunidade.
   Liberar escrita apenas com paridade confirmada. Testar Android e TV físicos
   antes de ultrapassar o teto legado.
7. Reversão prévia: `--mode rollback-dry-run`. Para reverter, pausar gravações,
   exportar revisão atual e executar `--mode rollback --confirm catalog-preview`.
   Em uma transação, reconstrói a **última edição completa**, aumenta revisão
   (invalida clientes/cursors antigos), substitui o documento legado e remove
   estado/entradas v2 daquele ambiente. Preserva mudanças após a migração.
   Idempotente. Não faz rollback se o legado estiver inconsistente.
8. Se a revisão atual ultrapassar 3 MiB, **rollback para 0.2.25 é impossível
   sem perder capacidade**. O comando bloqueia sem alterar dados. Exportar
   revisão integral, manter API v2 e avaliar correção para frente. Não restaurar
   o snapshot anterior descartando mudanças. Se já estiver usando v2 é preciso
   reverter os dados antes de voltar a um deploy antigo.

Para produção, trocar o escopo explicitamente apenas quando Robert autorizar,
repetindo toda a sequência. Não utilizar a URI da base real para os testes.

## Validação reproduzível

`node --test scripts/tests/catalog-v2.test.mjs scripts/tests/catalog-client.test.mjs scripts/tests/catalog-shared.test.mjs scripts/tests/catalog-import.test.mjs scripts/tests/community.test.mjs scripts/tests/discovery.test.mjs scripts/tests/metadata.test.mjs`.

O teste v2 executa o mesmo contrato contra:
- funções puras e simulador transacional determinístico (não comprova a engine);
- MongoDB 7.0 replica set real em CI, com `VELYON_TEST_MONGO_URI` apontando
  **exclusivamente** para loopback e banco descartável de nome aleatório.
  O CI não recebe segredos nem usa dados do Velyon.

Inclui migração seca e idempotente, cópia congelada, reversão com edições
posteriores, conflito concorrente, limites, paginador, privacidade, filtros e
metadados, duplicatas de fonte/episódio, publicação Comunidade e abortamento
transacional. Gera 10.000 itens fictícios (fontes example.invalid), maior que
16 MiB, cresce por lotes e recarrega todas as páginas sem perder conteúdo.
O teste unitário mede bytes, não promete latência de produção. Testes de
dispositivo, rede lenta, memória de TV/Fire Stick e CI real são portões antes de
produção e ampliação real. Não alterar a versão pública nessa proposta.

## GitHub Actions: operação manual de produção

Workflow **Catalog production cutover (manual)**, apenas branch main, sem
gatilho de push/deploy/PR. Configurar em Settings → Environments →
catalog-migration (restringir a main e exigir revisor se disponível) os
segredos de ambiente:
- `VELYON_CATALOG_MIGRATION_URI`: URI SRV Atlas do mesmo cluster da produção,
  com usuário temporário autorizado a ler/escrever a base velyon_play e criar
  índices. Não reusar credenciais em argumentos, logs, commits ou chat.
- `VELYON_CATALOG_BACKUP_KEY`: 32 bytes criptograficamente aleatórios em Base64
  (por exemplo `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
  em computador confiável). Guardar cópia em gerenciador de senhas; o segredo
  não poderá ser lido de volta no GitHub. Não reutilizar senha do banco.

Se o Atlas bloquear a rede do runner, interromper e usar runner aprovado com IP
fixo/privado permitido; não abrir a rede para todos os endereços. A CLI expõe
somente diagnósticos sanitizados. O deploy Vercel permanece 0.2.26; a operação
valida a versão e o catálogo público para confirmar o escopo.

1. Pausar as importações e alterações do Admin e as aprovações da Comunidade.
   Garantir que nenhuma URL de deploy antiga tenha permissão de gravar.
2. Actions → workflow → Run workflow; **main**, operation=migrate, mode=plan,
   fingerprint e confirm vazios. Simulação sem índices ou escrita no banco;
   verifica API legada e negociada, lê snapshot consistente e cria backup AES-256-GCM.
3. Conferir contagem, revisão e fingerprint no log da etapa Dry run. Baixar
   o artefato criptografado, guardar privadamente com a chave em separado
   (Actions conserva o artefato por sete dias). Testar a recuperação local:
   `node scripts/catalog-backup-decrypt.mjs arquivo.enc.json caminho-privado.json`,
   com a chave na variável do ambiente local; a saída não sobrescreve arquivos.
4. Novo Run workflow: operation=migrate, mode=apply, fingerprint idêntico ao
   plano, confirm=catalog-production. O workflow repete backup, valida que o
   upload criptografado foi bem-sucedido e só então escreve em transação.
   A assinatura da revisão corrente e do backup é verificada novamente dentro
   da transação; divergências abortam. Índices podem permanecer se a transação
   falhar. Em caso de erro pós-commit, não repetir automaticamente: manter
   Admin/Comunidade pausados, conferir revisão e investigar. Não descartar o backup.
5. Conferir o resultado de paridade de API antiga e remontagem de todas as
   páginas v2, revisar Kids, prateleiras, metadados, acesso
   via clientes anteriores e dispositivos físicos. Liberar edições só após a
   verificação. Não ultrapassar 3 MiB enquanto houver clientes v1.
6. Para reversão, mesmo processo com operation=rollback e novo plan/fingerprint,
   sempre usando os dados mais recentes. Se ultrapassar 3 MiB, a reversão é
   bloqueada; manter v2 e resolver para frente. Nenhuma restauração automática
   de snapshot antigo.
7. Após a operação, remover/revogar o usuário temporário e os segredos do
   ambiente conforme política; conservar o backup criptografado e a chave
   separadamente. Não remover a coleção legada enquanto houver necessidade
   de rollback.

O workflow não testa acesso real antes de configurar os segredos, e não é uma
garantia de desempenho em dispositivos físicos. A pausa editorial é uma
ação operacional, não um bloqueio automático de todas as URLs antigas.
