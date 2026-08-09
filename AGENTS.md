# AGENTS.md

## Objetivo do repositório

Este projeto transforma relatórios de Razão `.xls`/`.xlsx` em versões estruturadas no Supabase. O parser e as validações rodam localmente; somente arquivos aprovados e seus dados podem ser enviados. Preserve esse limite de confiança em qualquer alteração.

## Mapa do código

- `backend/app/parser/razao.py`: detecção do formato, leitura multiaba, classificação das linhas, parse e validações.
- `backend/app/parser/models.py`: tipos internos e serialização do resultado.
- `backend/app/importer.py`: orquestra SHA-256, parser, TUS, lotes e finalização remota.
- `backend/app/api.py`: endpoints autenticados, SSE, consulta e CSV.
- `backend/app/auth.py`: validação do JWT pelo Supabase Auth.
- `backend/app/supabase_client.py`: cliente PostgREST/TUS limitado ao JWT do usuário.
- `frontend/src/pages`: upload, histórico e consulta.
- `frontend/src/types/database.ts`: tipos gerados do schema remoto; não manter manualmente divergente.
- `supabase/migrations`: histórico imutável das mudanças aplicadas.
- `tests`: unidades rápidas e aceite com os arquivos reais.

## Comandos de verificação

Use o Python do ambiente local e `pnpm.cmd` no Windows:

```powershell
.\.venv\Scripts\python.exe -m ruff check backend tests
.\.venv\Scripts\python.exe -m pytest -m "not integration" -q
.\.venv\Scripts\python.exe -m pytest -q
pnpm.cmd --dir frontend run lint
pnpm.cmd --dir frontend run build
```

Antes de entregar mudança de schema, aplique-a com uma nova migração, gere novamente os tipos TypeScript e execute os advisors de segurança e desempenho do Supabase.

## Invariantes do parser

- Detecte o tipo pelo conteúdo, não apenas pela extensão. Os exemplos `.xls` são OOXML.
- Percorra todas as abas na ordem original e carregue a conta atual para a aba seguinte.
- Não dependa dos nomes das abas.
- Valide as âncoras e os deslocamentos usando linhas reais antes de processar a aba.
- Preserve códigos, conta reduzida, lote, lançamento e centro de resultado como texto.
- Preserve `history_raw`; use `history_normalized` apenas para busca.
- Nunca use hash de conteúdo como chave única de lançamento. A identidade é `(import_id, source_ordinal)`.
- `core_fingerprint` não inclui histórico/centro; `review_fingerprint` acrescenta histórico normalizado e centro, mas exclui saldo acumulado/natureza; `content_fingerprint` inclui todos eles.
- A comparação retroativa considera somente a interseção histórica com uma versão `ready` e ativa da mesma empresa. Datas posteriores não são alterações retroativas.
- Pareamentos ambíguos permanecem `removed` + `added`; nunca transforme uma correspondência incerta em `modified`.
- Uma validação bloqueante impede upload do original e inserção contábil.
- A tolerância monetária máxima é R$ 0,01 e a continuidade de saldo usa sinal D/C.

O aceite da amostra válida é exato: 63.187 lançamentos, 243 contas, 44 centros, período 01/04/2026–30/06/2026 e R$ 164.316.808,82 em cada lado. A amostra sem `C. Result.` precisa permanecer rejeitada.

## Segurança e Supabase

- Nunca registre, exiba ou versione `.env.local`, tokens, senhas ou chaves privadas.
- Nunca introduza uma `service_role` no frontend ou backend local.
- Toda chamada de dados deve carregar o JWT do usuário; RLS é a fronteira de autorização.
- Tabelas públicas novas exigem RLS, políticas por `owner_id`, grants mínimos e testes de isolamento.
- Views expostas precisam de `security_invoker = true`.
- Funções expostas devem revogar `PUBLIC`, limitar `search_path` e conceder apenas a `authenticated` quando necessário.
- Objetos do Storage permanecem privados e sob `{owner_id}/{company_id}/{import_id}/...`.
- Não altere uma migração já aplicada. Crie uma nova, monotônica, com nome descritivo em snake_case.
- Não use DDL ad hoc no projeto remoto; utilize o mecanismo oficial de migração.

## Backend

- Endpoints de negócio são autenticados, exceto `/api/config`, `/api/health` e a entrega dos assets.
- Não inclua JWT, caminho temporário ou segredos nos snapshots de SSE.
- Trabalho pesado deve sair do event loop; mantenha progresso real por etapa.
- Inserts precisam ser em lotes com retry limitado e chaves idempotentes.
- Uma importação parcial nunca pode aparecer em `ledger_entries_ready`.
- Importações `awaiting_review` e `declined` nunca aparecem em `ledger_entries_ready`; somente `resolve_import_review` registra a decisão.
- Se `previous_import_id` mudar durante uma revisão aberta, recalcule `import_entry_changes` e exija nova confirmação.
- Erros remotos devem chegar ao usuário de forma específica, sem vazar payloads sensíveis.

## Frontend

- Mantenha a interface responsiva, navegável por teclado e legível nos temas claro/escuro.
- Não substitua a tabela virtualizada por renderização integral dos lançamentos.
- Consulta e exportação devem usar exatamente o mesmo estado de filtros.
- Mostre progresso, rejeições e falhas de conexão na própria interface.
- Resultados importantes devem permanecer no aplicativo, não somente no CSV.
- Rode build e lint depois de alterar tipos, rotas, componentes ou dependências.

## Documentação e entrega

Atualize `README.md`, `.env.example` e este arquivo quando o contrato operacional mudar. Valide o aplicativo servido pelo FastAPI, não apenas o Vite isolado. Em Windows, confira o fluxo real por `setup.bat` e `start.bat`, a porta 8795 e possíveis processos antigos antes de concluir.

O aceite retroativo real compara janeiro–junho com janeiro–julho: 117.757 lançamentos na interseção, 22.755 lançamentos novos fora dela, 2.568 divergências materiais e 38.059 diferenças somente de saldo/natureza. Rode também `supabase/tests/retroactive_review.sql` em transação antes de entregar mudanças nesse fluxo.
