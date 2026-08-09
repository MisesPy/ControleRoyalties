# ControleRoyalties

## Razão Cloud

Aplicativo local para importar relatórios de Razão em `.xls` ou `.xlsx`, validar a integridade contábil e publicar somente versões válidas no Supabase. O processamento pesado acontece no computador; autenticação, dados estruturados e arquivos originais ficam no projeto Supabase.

Repositório: [MisesPy/ControleRoyalties](https://github.com/MisesPy/ControleRoyalties).

## Início rápido

### Clone novo

Pré-requisitos: Python 3.12 ou superior, Node.js 22 ou superior e `pnpm` 11.

```powershell
git clone https://github.com/MisesPy/ControleRoyalties.git
cd ControleRoyalties
.\setup.bat
```

O `setup.bat` cria o ambiente Python, instala as dependências fixadas e compila o frontend quando necessário. Em seguida, preencha `.env.local` com o projeto Supabase:

```dotenv
SUPABASE_URL=https://seu-project-ref.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_sua_chave
```

No [Supabase Dashboard](https://supabase.com/dashboard), abra **Authentication > Users** e crie o primeiro usuário com e-mail e senha. A aplicação não oferece cadastro público. Nunca use uma `service_role` no aplicativo. A publishable key não concede acesso aos dados sem um JWT de usuário autenticado e as políticas RLS correspondentes.

Execute `start.bat` por duplo clique. O navegador abrirá em `http://127.0.0.1:8795` assim que o backend estiver pronto. O arquivo `.env.local` é ignorado pelo Git e nunca deve ser commitado.

As opções locais são `APP_HOST`, `APP_PORT`, `APP_MAX_UPLOAD_MB` (1–1.024), `APP_IMPORT_BATCH_SIZE` (100–1.000) e `APP_ENVIRONMENT`.

## O que o aplicativo faz

O fluxo de uma importação é:

1. recebe o arquivo local e calcula seu SHA-256;
2. percorre todas as abas na ordem original e mantém a conta corrente entre páginas;
3. reconhece cabeçalhos, contas, lançamentos, totais e linhas vazias;
4. normaliza datas e valores, preservando códigos e histórico original;
5. executa validações estruturais e contábeis bloqueantes;
6. rejeita localmente arquivos inválidos, sem enviar o original ou lançamentos;
7. envia um original válido ao bucket privado por TUS, em blocos de 6 MB;
8. grava dimensões e lançamentos em lotes idempotentes;
9. confere contagens e totais novamente no Postgres;
10. compara as datas sobrepostas com a versão ativa da empresa;
11. publica diretamente quando não há mudança material ou abre uma revisão bloqueante quando há divergências retroativas.

As telas disponíveis são:

- **Nova importação:** arrastar e soltar, progresso por SSE, diagnóstico, resumo contábil e revisão bloqueante;
- **Histórico:** versões, hash, período, status, comparação, retomada da revisão e ativação manual;
- **Consulta do Razão:** tabela virtualizada, filtros, exportação CSV e rastreabilidade até arquivo, aba e linha de origem;
- **Tema:** claro por padrão e escuro opcional.

## Regras de validação

Uma importação só avança quando todas as seguintes condições são verdadeiras:

- o perfil possui `Dt. Movto`, `Lote`, `Lanç`, `C.P. Histórico`, `C. Result.`, `Débito`, `Crédito` e `Saldo Acum.`;
- `C. Result.` está preenchido em todos os lançamentos;
- CNPJ, empresa e período são consistentes entre os cabeçalhos;
- há ao menos uma conta e um lançamento reconhecidos;
- as datas são válidas e pertencem ao período declarado;
- conta, lote, lançamento, histórico e valores são parseáveis;
- débitos e créditos fecham com tolerância máxima de R$ 0,01;
- o saldo acumulado é contínuo por conta, considerando a natureza D/C;
- descrição e conta reduzida são consistentes para cada código contábil.

Contas, códigos reduzidos, lotes, lançamentos e centros de resultado são armazenados como texto. A identidade de cada lançamento é `(import_id, source_ordinal)`, portanto lançamentos repetidos legítimos não são eliminados.

## Revisão de alterações retroativas

Ao importar novamente uma empresa com datas já publicadas, o banco escolhe a versão ativa de referência com prioridade para o mesmo início de período, maior interseção de datas e versão concluída mais recente. Somente a interseção histórica é comparada; datas novas de um arquivo cumulativo não geram alerta.

Disparam revisão alterações em data, conta, lote, número do lançamento, histórico normalizado, centro de resultado, débito ou crédito. Saldo acumulado e natureza D/C permanecem armazenados e visíveis, mas diferenças somente nesses campos são informativas e não bloqueiam a publicação.

O pareamento é conservador: fingerprints materiais iguais são considerados inalterados; resíduos únicos aparecem como alteração; casos ambíguos permanecem separados como exclusão e inclusão. A interface mostra os valores anterior e novo, destaca os campos alterados e oferece uma única decisão para a versão inteira:

- **Sim, substituir pela nova versão:** publica a candidata completa;
- **Não, manter a versão atual:** encerra a candidata como `declined`, preservando arquivo, lançamentos, diferenças e auditoria.

Enquanto aguarda decisão, a candidata fica em `awaiting_review` e não aparece em consulta nem exportação. Se outra versão se tornar referência antes da aprovação, as diferenças são recalculadas e o aplicativo exige nova confirmação. Reenviar o mesmo hash reutiliza uma versão `ready`, reabre uma `awaiting_review` ou apresenta a decisão terminal de uma `declined`.

## Aceite com os arquivos de referência

Os testes de integração usam exemplos fornecidos fora do repositório:

| Arquivo | Resultado esperado |
| --- | --- |
| `Relatorio_RAZAO_PRINC_07_07_2026.xls` | rejeitado por ausência de `C. Result.`, sem gravação contábil |
| `Relatorio_RAZAO_PRINC_07_07_2026 (1).xls` | 3 abas, 63.187 lançamentos, 243 contas, 44 centros, 01/04/2026–30/06/2026 e R$ 164.316.808,82 em cada lado |
| `Relatorio_RAZAO_PRINC_08_08_2026 (1).xls` versus `Relatorio_RAZAO_PRINC_08_08_2026.xls` | 117.757 lançamentos na interseção, 22.755 lançamentos novos, 2.568 divergências materiais e 38.059 diferenças somente de saldo/natureza |

Apesar da extensão `.xls`, os dois primeiros exemplos são contêineres OOXML. O parser detecta o formato pelo conteúdo, corrige dimensões de planilha incorretas e continua funcionando com `.xls` binário verdadeiro via `xlrd`.

## Arquitetura

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, componentes shadcn/ui, TanStack Query, Table e Virtual.
- **Backend:** Python, FastAPI, Pydantic, `openpyxl` em leitura otimizada e `xlrd`.
- **Nuvem:** Supabase Auth, Postgres, PostgREST e Storage privado.
- **Execução:** o build React é servido pelo FastAPI em `127.0.0.1`; não há Edge Function para parsing.

As dependências Python estão fixadas em `requirements.lock`; as dependências web estão fixadas em `frontend/pnpm-lock.yaml`, com `pnpm@11.16.0` declarado em `frontend/package.json`.

## Banco e segurança

As migrações em `supabase/migrations` criam as tabelas, views, funções, índices, políticas RLS e o bucket privado necessários ao fluxo. Views expostas usam `security_invoker`; RPCs de publicação e revisão ficam disponíveis somente para `authenticated`.

O Storage segue o caminho privado `{owner_id}/{company_id}/{import_id}/...`. Não há grants de dados para `anon`, e importações em carregamento, `awaiting_review`, `declined` ou com falha não aparecem na view de consulta. Uma importação só recebe status `ready` após a conferência no servidor ou uma aprovação válida.

Para aplicar as migrações em outro projeto:

```powershell
pnpm.cmd dlx supabase@2.50.5 link --project-ref SEU_PROJECT_REF
pnpm.cmd dlx supabase@2.50.5 db push
```

Depois, gere novamente os tipos do banco em `frontend/src/types/database.ts` com o CLI ou conector oficial do Supabase.

## Desenvolvimento e testes

Backend:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --port 8795
.\.venv\Scripts\python.exe -m ruff check backend tests
.\.venv\Scripts\python.exe -m pytest -m "not integration" -q
.\.venv\Scripts\python.exe -m pytest -q
```

Frontend:

```powershell
pnpm.cmd --dir frontend install --frozen-lockfile
pnpm.cmd --dir frontend run lint
pnpm.cmd --dir frontend run build
```

Os testes marcados como `integration` leem os arquivos nas rotas definidas em `tests/test_parser_examples.py`. Ajuste essas constantes se os exemplos forem movidos. `supabase/tests/retroactive_review.sql` executa os cenários de publicação, revisão, aprovação, recusa, idempotência, referência obsoleta e isolamento RLS dentro de uma transação revertida ao final.

O workflow do GitHub executa o lint Python, os testes sem fixtures externas, o lint TypeScript e o build do frontend em cada push e pull request. Os arquivos de referência contábil não são versionados; quando estão disponíveis nas rotas esperadas, os testes de integração podem ser executados localmente.

A documentação interativa da API local fica em `http://127.0.0.1:8795/api/docs`.

## Recuperação de erros

- **Falta de C. Result.:** corrija a extração no sistema de origem e reenvie; nenhuma linha do arquivo rejeitado é publicada.
- **Falha de conexão:** confirme internet, URL/chave do `.env.local` e o estado do projeto Supabase; `/api/health` mostra a conectividade.
- **Falha no carregamento:** reenvie o mesmo arquivo. O SHA-256 e as chaves idempotentes evitam duplicação e linhas parciais permanecem invisíveis.
- **Revisão pendente:** abra a importação em **Histórico** para retomar a análise; fechar o navegador ou reiniciar o aplicativo não perde a decisão pendente.
- **Referência alterada durante a revisão:** confira as diferenças recalculadas e confirme novamente; a primeira aprovação não publica uma comparação obsoleta.
- **Conflito de conta entre versões:** confira descrição e conta reduzida no sistema de origem; o arquivo é rejeitado antes do upload do original.
- **Porta 8795 ocupada:** feche o processo que usa a porta ou altere `APP_PORT` no `.env.local`.
- **Frontend ausente:** execute `setup.bat` ou `setup.ps1 -RebuildFrontend`.
- **Servidor em execução:** mantenha a janela de `start.bat` aberta; `Ctrl+C` encerra o backend.

## Estrutura

```text
backend/app/               API, autenticação, importador e parser
frontend/src/              interface React
supabase/migrations/       schema, RLS, grants, RPCs e Storage
supabase/tests/            verificações transacionais de isolamento RLS
tests/                     testes unitários e integração com os exemplos
.github/workflows/ci.yml   validação automática no GitHub
PLANO_IMPLEMENTACAO.md     plano aprovado e contrato funcional
setup.bat / setup.ps1      preparação do ambiente
start.bat / start.ps1      inicialização por duplo clique
```
