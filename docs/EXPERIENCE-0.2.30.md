# Velyon Experience 0.2.30 — preview

Base: Admin Pro 0.2.29 (PR #17). A produção permanece inalterada; esta evolução não exige migração, novas variáveis, acesso ao MongoDB real, nem alterações no contrato de API.

## Retomada
- Uma entrada por série e categoria, representando a posição positiva mais recente do histórico. Filmes permanecem independentes. A busca por identidade usa um índice em memória, não uma varredura por episódio.
- Remover uma série da prateleira grava uma marca local por perfil e obra, sem apagar posições dos episódios. Desfazer remove apenas a marca correspondente; reproduzir a obra novamente ou receber outra posição/episódio invalida a ocultação. O comportamento de remoção e desfazer de filmes é mantido.
- Detalhe da série oferece uma ação explícita para continuar o episódio anterior quando diferente do selecionado. Não muda silenciosamente o episódio selecionado.
- Marca local por conta/perfil/dispositivo; não é sincronizada entre aparelhos. O progresso existente continua com sua sincronização normal.

## Velocidade
- Players HTML5 de VOD e Drive lembram a velocidade selecionada por perfil/dispositivo (0,5×–2× em passos suportados), reaplicando-a após carregamento de metadados. Padrão 1×.
- Sem alteração da persistência de Kids ou música, de YouTube, do player nativo Samsung ou de transmissões ao vivo. Dispositivos que não suportam a velocidade podem manter a velocidade disponível.
- Nenhuma mudança de preferência no banco de produção.

## Validação
- Testes unitários de agrupamento, integridade da marca, velocidade inválida e 10 mil episódios fictícios.
- Testes Playwright de remoção/reload/retomada sem perda de posições e velocidade persistente, além do conjunto de regressão existente.
- Aprovação dos pacotes não equivale a teste em Android, Fire Stick, LG ou Samsung físicos.
- Manter PR em rascunho/preview até aprovação explícita de integração e publicação.
