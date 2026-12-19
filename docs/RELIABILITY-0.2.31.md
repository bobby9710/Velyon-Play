# Velyon Reliability 0.2.31 — preview

Base: Experience 0.2.30 (PR #18, seis workflows aprovados). Nenhuma alteração de banco, credencial, contrato HTTP, política de Kids ou publicação de produção.

## Interface solicitada
- Meus interesses: botão discreto alinhado à direita, sem cartão vazio; painel e filtros apenas quando aberto. Preferências do perfil preservadas.
- Ocultar barras nativas na interface (CSS padrão, WebKit e fallback Microsoft), sem trocar overflow por hidden. Mouse, touch, teclado, controle remoto e setas de prateleiras continuam funcionando.
- Remover barra visual de progresso nos cartões de programação da TV; nomes e horários de agora/a seguir preservados, bem como a barra de reprodução de vídeo. Trata-se de uma mudança explícita de apresentação, não da grade EPG.

## Recuperação e diagnóstico
- Falha do catálogo compartilhado: botão de nova tentativa sem reload nas telas de catálogo e recuperação de leitura ao evento online. Sem loop de polling, sem repetição de mutações, sem retenção de cache privado, sem ignorar revisões. Mantém conteúdo local/independente disponível; catálogo compartilhado precisa ser revalidado.
- Um erro inesperado de renderização passa a exibir tela de recuperação com reabertura deliberada, sem ignorar autenticação/perfis Kids; não promete preservar edição não salva. Erros assíncronos não capturados pelo React continuam fora do escopo dessa barreira.
- Monitoramento local (sessão corrente) de leituras concluídas/falhas, último resultado/duração e média de sucesso no diagnóstico já existente. Sem URLs, títulos, contas, credenciais, logs de erro ou envio adicional ao servidor.
- Não equivale a monitoramento externo 24/7 nem garantia de disponibilidade das fontes.

## Testes
- Unidade para métricas agregadas, isolamento e tempos inválidos.
- Playwright: painel compacto, CSS de barras invisíveis com rolagem preservada, remoção visual da barra EPG, retry manual e online, sem mutações, recuperação de módulo e diagnóstico. Executar suite completa e pipelines de pacotes/contrato/comparativo em GitHub Actions.
- Teste físico Android/TV/Fire Stick é separado da simulação.
