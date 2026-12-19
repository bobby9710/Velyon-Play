# Velyon Admin Pro 0.2.29 — somente preview
Base: Discovery 0.2.28; sem integração ou publicação em produção até aprovação explícita.

## Visão geral
A aba Visão geral é acessível após a autenticação administrativa existente; Biblioteca continua como entrada. Estatísticas do catálogo compartilhado, obras agrupadas, tipos e fontes; o acervo externo aparece apenas como quantidade disponível na sessão. Diagnóstico de ano, áudio, duração, sinopse, possível divulgação, miniaturas/capas padrão, homônimos, fontes repetidas e intervalos entre episódios de uma mesma temporada. São sinais heurísticos, não prova de erro nem de indisponibilidade. Nenhuma exclusão, classificação Kids, alteração automática, consulta de mídia ou chamada de IA. Relatório JSON de títulos/IDs e sinais; não contém links de reprodução, chaves, credenciais ou dados de usuários. Monitoramento de fontes, Comunidade, importação e Storage continuam nas ferramentas existentes.

## Lotes e prateleiras
- Seleção explícita de até 100 registros compartilhados, não Shorts/Drive. Gênero, ano, adição de idioma de áudio e inclusão/retirada da legenda PT-BR. Campos em branco e outros idiomas são preservados. Sem edição de títulos, links, temporadas, episódios, aprovações Kids, identidade, licença ou provedores. Revisão dos valores antes/depois para todos os registros selecionados; nenhum POST até confirmar. A revisão do catálogo e o protocolo existente impedem a sobrescrita concorrente; erros exigem atualizar a lista, sem retry automático. Limite de payload do servidor continua válido.
- Prateleiras existentes podem ser reordenadas com arrastar e soltar ou setas de acessibilidade; prévia local usa o mesmo algoritmo da Home com catálogo compartilhado (sem canais, Drive, favoritos ou recomendações individuais). Descartar rascunho não publica; salvar usa API existente.
- Sem alteração de esquema, índices, novas permissões ou segredos. Sem nova auditoria persistente de alterações, testes de disponibilidade em massa, ou restauração automática. Os clientes legados continuam usando protocolo anterior quando necessário.

## Validação
Teste unitário de integridade, diagnóstico, proteção de seleção e 10.000 conteúdos fictícios, delta de 100. Teste de navegador com API simulada v2: autenticação, revisão sem escrita, delta, conflito de revisão e prévia/descartar de prateleiras. CI de regressão e hardware físico a verificar. Nenhum catálogo real deve ser editado durante a homologação.
