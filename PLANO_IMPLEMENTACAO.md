# Plano de implementação — Importador de Razão para Supabase

## Objetivo

Construir um aplicativo web local, moderno e seguro para transformar relatórios de Razão em `.xls` ou `.xlsx` em dados estruturados, validá-los e persistir versões auditáveis no Supabase.

O processamento pesado será executado localmente. O Supabase será usado para autenticação, Postgres e armazenamento privado dos arquivos originais.

## Referências validadas

- `Relatorio_RAZAO_PRINC_07_07_2026.xls`: três abas, 137.145 linhas físicas e ausência da coluna obrigatória `C. Result.`. Deve ser rejeitado antes de qualquer gravação em nuvem.
- `Relatorio_RAZAO_PRINC_07_07_2026 (1).xls`: três abas, 137.153 linhas físicas, 63.187 lançamentos, 243 contas, 44 centros de resultado e período de 01/04/2026 a 30/06/2026. Débitos e créditos totalizam R$ 164.316.808,82.
- As abas podem começar no meio de uma conta; o parser deve preservar o estado entre elas e ignorar cabeçalhos repetidos de paginação.
- Os dois exemplos possuem o mesmo núcleo de lançamentos, mas 1.633 históricos textuais diferentes. Fingerprints auxiliam comparação, mas nunca serão usados como chave única de lançamento.

## Arquitetura

- Frontend: React, TypeScript, Vite, Tailwind CSS, shadcn/ui, TanStack Query/Table/Virtual e Supabase Auth.
- Backend: Python, FastAPI, Pydantic, `xlrd` para `.xls` e `openpyxl` para `.xlsx`.
- Banco: Supabase Postgres com tabelas normalizadas, RLS por `owner_id`, grants mínimos para `authenticated`, views `security_invoker` e funções `security invoker`.
- Storage: bucket privado `ledger-source-files`, sem sobrescrita e com upload resumível TUS.
- Execução local: launchers `start.bat` e `start.ps1`, servindo o build do frontend e abrindo o navegador automaticamente.

## Fluxo de importação

1. Receber o arquivo no backend local, verificar extensão/tamanho, gerar SHA-256 e consultar duplicidade.
2. Detectar empresa, CNPJ, período, layout e todas as abas na ordem original.
3. Exigir as âncoras `Dt. Movto`, `Lote`, `Lanç`, `C.P. Histórico`, `C. Result.`, `Débito`, `Crédito` e `Saldo Acum.`.
4. Classificar linhas, carregar o contexto da conta entre abas e converter datas/valores com semântica brasileira.
5. Validar campos obrigatórios, consistência de contas, período, continuidade de saldos e igualdade entre débitos e créditos.
6. Rejeitar arquivos inválidos localmente, sem enviar original ou dados contábeis ao Supabase.
7. Para arquivos válidos, criar a versão, enviar o original ao Storage, gravar dados em lotes e finalizar com validação transacional no servidor.
8. Ativar a nova versão para a mesma empresa/período e manter versões anteriores consultáveis.

## Modelo de dados

- `companies`: empresa e CNPJ por proprietário.
- `imports`: versão, arquivo, hash, período, status, totais, comparação e ativação.
- `import_sheets`: linhagem e contagens por aba.
- `accounts`: cadastro canônico das contas.
- `import_accounts`: saldos, movimentação e contagem da conta naquela versão.
- `result_centers`: centros de resultado identificados no arquivo.
- `ledger_entries`: lançamentos normalizados com origem, valores e fingerprints.
- `import_issues`: erros e alertas estruturados.

## Interface

- Login por e-mail e senha, sem cadastro público.
- Upload por arrastar e soltar com progresso real por etapa.
- Resumo de validação com empresa, período, abas, contas, centros, lançamentos e conciliação.
- Histórico de versões, comparação e promoção da versão ativa.
- Razão virtualizado com filtros, busca, paginação por cursor e exportação CSV.
- Painel de linhagem com arquivo, aba e linha de origem.
- Tema corporativo claro, modo escuro opcional, layout responsivo e acessível.

## Segurança e desempenho

- Publishable key somente em `.env.local`; nenhuma service-role key no aplicativo.
- RLS em todas as tabelas, políticas com `(select auth.uid()) = owner_id`, `USING` e `WITH CHECK`.
- Nenhum acesso de dados para `anon`; grants explícitos e mínimos para `authenticated`.
- Índices em FKs, proprietário, versão, data, conta, centro de resultado e histórico normalizado.
- Inserções em lotes próximos de 1.000 registros e registros parciais invisíveis até a finalização.
- Arquivos originais válidos armazenados em caminhos imutáveis e privados.

## Critérios de aceite

- O arquivo sem `C. Result.` é rejeitado sem gravação contábil.
- O arquivo válido produz exatamente 63.187 lançamentos, 243 contas, 44 centros e diferença débito/crédito zero.
- O contexto contábil é preservado entre abas.
- Reenvio do mesmo hash não duplica dados.
- Falhas intermediárias não expõem importações parciais e podem ser retomadas.
- RLS impede acesso anônimo ou de outro usuário.
- Login, upload, progresso, histórico, consulta, filtros e exportação funcionam no aplicativo local.
- O arquivo de referência termina sem travar a interface e com progresso visível.

## Limites da primeira versão

- Uso individual, com modelo preparado para expansão futura.
- `C. Result.` obrigatório.
- Consultas sempre vinculadas a uma versão selecionada.
- Sem edição manual dos lançamentos, IA, dashboard contábil avançado ou processamento em nuvem.
- Sem exclusão automática dos originais ou versões.
