-- Prova transacional da revisão retroativa, decisão atômica e isolamento RLS.
begin;

insert into auth.users (id)
values
  ('44444444-4444-4444-8444-444444444444'),
  ('55555555-5555-4555-8555-555555555555');

set local role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);

insert into public.companies (owner_id, cnpj, name)
values ('44444444-4444-4444-8444-444444444444', '44444444444444', 'Revisão retroativa fixture');

insert into public.accounts (
  owner_id, company_id, account_code, reduced_code, description, description_normalized
)
select
  '44444444-4444-4444-8444-444444444444', id,
  '1.1.1', '10', 'Conta de revisão', 'CONTA DE REVISAO'
from public.companies
where cnpj = '44444444444444';

insert into public.result_centers (owner_id, company_id, center_code)
select '44444444-4444-4444-8444-444444444444', id, '01'
from public.companies
where cnpj = '44444444444444';

-- Primeira versão: não há referência e a importação deve ser publicada diretamente.
insert into public.imports (
  owner_id, company_id, version_number, status, file_name, file_sha256,
  file_size_bytes, storage_object_path, schema_profile, period_start, period_end,
  physical_row_count, sheet_count, account_count, transaction_count,
  result_center_count, debit_total, credit_total, debit_credit_delta
)
select
  '44444444-4444-4444-8444-444444444444', id, 1, 'loading',
  'baseline.xls', repeat('a', 64), 100, '444/base/baseline.xls', 'razao-v1',
  date '2026-01-01', date '2026-01-31', 2, 1, 1, 2, 1, 10.00, 10.00, 0.00
from public.companies
where cnpj = '44444444444444';

insert into public.ledger_entries (
  owner_id, import_id, account_id, result_center_id, source_ordinal,
  sheet_index, sheet_name, source_row, posting_date, batch_code,
  journal_entry_code, history_raw, history_normalized, debit, credit,
  running_balance, balance_side, core_fingerprint, review_fingerprint,
  content_fingerprint
)
select
  '44444444-4444-4444-8444-444444444444', i.id, a.id, rc.id,
  payload.ordinal, 0, 'Page 1', payload.ordinal, payload.posting_date,
  payload.batch_code, payload.journal_code, payload.history_raw,
  payload.history_normalized, payload.debit, payload.credit,
  payload.running_balance, 'D', repeat(payload.core_char, 64),
  repeat(payload.review_char, 64), repeat(payload.content_char, 64)
from public.imports as i
join public.accounts as a on a.owner_id = i.owner_id and a.company_id = i.company_id
join public.result_centers as rc on rc.owner_id = i.owner_id and rc.company_id = i.company_id
cross join (
  values
    (1, date '2026-01-10', '10', '100', 'Débito original', 'DEBITO ORIGINAL',
      10.00::numeric, 0.00::numeric, 10.00::numeric, 'b', 'd', 'f'),
    (2, date '2026-01-10', '10', '101', 'Crédito original', 'CREDITO ORIGINAL',
      0.00::numeric, 10.00::numeric, 0.00::numeric, 'c', 'e', 'a')
) as payload(
  ordinal, posting_date, batch_code, journal_code, history_raw,
  history_normalized, debit, credit, running_balance,
  core_char, review_char, content_char
)
where i.file_sha256 = repeat('a', 64);

select public.finalize_import(
  (select id from public.imports where file_sha256 = repeat('a', 64)),
  2, 10.00, 10.00
);

do $test$
declare
  v_status text;
  v_active boolean;
begin
  select status, is_active into v_status, v_active
  from public.imports where file_sha256 = repeat('a', 64);
  if v_status <> 'ready' or not v_active then
    raise exception 'baseline was not published: status=%, active=%', v_status, v_active;
  end if;
end
$test$;

-- Arquivo cumulativo: julho/fevereiro é novo; só uma mudança de histórico em janeiro exige revisão.
insert into public.imports (
  owner_id, company_id, version_number, status, file_name, file_sha256,
  file_size_bytes, storage_object_path, schema_profile, period_start, period_end,
  physical_row_count, sheet_count, account_count, transaction_count,
  result_center_count, debit_total, credit_total, debit_credit_delta
)
select
  '44444444-4444-4444-8444-444444444444', id, 1, 'loading',
  'cumulative.xls', repeat('1', 64), 200, '444/base/cumulative.xls', 'razao-v1',
  date '2026-01-01', date '2026-02-28', 4, 1, 1, 4, 1, 15.00, 15.00, 0.00
from public.companies
where cnpj = '44444444444444';

insert into public.ledger_entries (
  owner_id, import_id, account_id, result_center_id, source_ordinal,
  sheet_index, sheet_name, source_row, posting_date, batch_code,
  journal_entry_code, history_raw, history_normalized, debit, credit,
  running_balance, balance_side, core_fingerprint, review_fingerprint,
  content_fingerprint
)
select
  '44444444-4444-4444-8444-444444444444', i.id, a.id, rc.id,
  payload.ordinal, 0, 'Page 1', payload.ordinal, payload.posting_date,
  payload.batch_code, payload.journal_code, payload.history_raw,
  payload.history_normalized, payload.debit, payload.credit,
  payload.running_balance, 'D', repeat(payload.core_char, 64),
  repeat(payload.review_char, 64), repeat(payload.content_char, 64)
from public.imports as i
join public.accounts as a on a.owner_id = i.owner_id and a.company_id = i.company_id
join public.result_centers as rc on rc.owner_id = i.owner_id and rc.company_id = i.company_id
cross join (
  values
    (1, date '2026-01-10', '10', '100', 'Débito alterado', 'DEBITO ALTERADO',
      10.00::numeric, 0.00::numeric, 10.00::numeric, 'b', '1', '2'),
    (2, date '2026-01-10', '10', '101', 'Crédito original', 'CREDITO ORIGINAL',
      0.00::numeric, 10.00::numeric, 99.00::numeric, 'c', 'e', '3'),
    (3, date '2026-02-10', '20', '200', 'Débito novo', 'DEBITO NOVO',
      5.00::numeric, 0.00::numeric, 5.00::numeric, '4', '5', '6'),
    (4, date '2026-02-10', '20', '201', 'Crédito novo', 'CREDITO NOVO',
      0.00::numeric, 5.00::numeric, 0.00::numeric, '7', '8', '9')
) as payload(
  ordinal, posting_date, batch_code, journal_code, history_raw,
  history_normalized, debit, credit, running_balance,
  core_char, review_char, content_char
)
where i.file_sha256 = repeat('1', 64);

select public.finalize_import(
  (select id from public.imports where file_sha256 = repeat('1', 64)),
  4, 15.00, 15.00
);

do $test$
declare
  v_import_id bigint;
  v_status text;
  v_comparison jsonb;
  v_visible bigint;
  v_changes bigint;
begin
  select id, status, comparison into v_import_id, v_status, v_comparison
  from public.imports where file_sha256 = repeat('1', 64);

  select count(*) into v_visible
  from public.ledger_entries where import_id = v_import_id;
  select count(*) into v_changes
  from public.import_entry_changes where import_id = v_import_id;

  if v_status <> 'awaiting_review' or v_visible <> 0 or v_changes <> 1 then
    raise exception 'review boundary failed: status=%, visible=%, changes=%',
      v_status, v_visible, v_changes;
  end if;
  if (v_comparison ->> 'modified_count')::bigint <> 1
     or (v_comparison ->> 'added_count')::bigint <> 0
     or (v_comparison ->> 'removed_count')::bigint <> 0
     or (v_comparison ->> 'derived_only_count')::bigint <> 1 then
    raise exception 'unexpected comparison summary: %', v_comparison;
  end if;
end
$test$;

-- Correspondência incerta deve permanecer como exclusão + inclusão e a recusa é terminal/idempotente.
insert into public.imports (
  owner_id, company_id, version_number, status, file_name, file_sha256,
  file_size_bytes, storage_object_path, schema_profile, period_start, period_end,
  physical_row_count, sheet_count, account_count, transaction_count,
  result_center_count, debit_total, credit_total, debit_credit_delta
)
select
  '44444444-4444-4444-8444-444444444444', id, 2, 'loading',
  'ambiguous.xls', repeat('2', 64), 100, '444/base/ambiguous.xls', 'razao-v1',
  date '2026-01-01', date '2026-01-31', 2, 1, 1, 2, 1, 10.00, 10.00, 0.00
from public.companies
where cnpj = '44444444444444';

insert into public.ledger_entries (
  owner_id, import_id, account_id, result_center_id, source_ordinal,
  sheet_index, sheet_name, source_row, posting_date, batch_code,
  journal_entry_code, history_raw, history_normalized, debit, credit,
  running_balance, balance_side, core_fingerprint, review_fingerprint,
  content_fingerprint
)
select
  '44444444-4444-4444-8444-444444444444', i.id, a.id, rc.id,
  payload.ordinal, 0, 'Page 1', payload.ordinal, date '2026-01-10', '10',
  payload.journal_code, payload.history_raw, payload.history_normalized,
  payload.debit, payload.credit, payload.running_balance, 'D',
  repeat(payload.core_char, 64), repeat(payload.review_char, 64),
  repeat(payload.content_char, 64)
from public.imports as i
join public.accounts as a on a.owner_id = i.owner_id and a.company_id = i.company_id
join public.result_centers as rc on rc.owner_id = i.owner_id and rc.company_id = i.company_id
cross join (
  values
    (1, '100', 'Débito original', 'DEBITO ORIGINAL', 10.00::numeric, 0.00::numeric,
      10.00::numeric, 'b', 'd', 'f'),
    (2, '999', 'Crédito substituto', 'CREDITO SUBSTITUTO', 0.00::numeric, 10.00::numeric,
      0.00::numeric, '3', '4', '5')
) as payload(
  ordinal, journal_code, history_raw, history_normalized, debit, credit,
  running_balance, core_char, review_char, content_char
)
where i.file_sha256 = repeat('2', 64);

select public.finalize_import(
  (select id from public.imports where file_sha256 = repeat('2', 64)),
  2, 10.00, 10.00
);

do $test$
declare
  v_import_id bigint;
  v_added bigint;
  v_removed bigint;
begin
  select id into v_import_id from public.imports where file_sha256 = repeat('2', 64);
  select count(*) filter (where change_type = 'added'),
         count(*) filter (where change_type = 'removed')
    into v_added, v_removed
  from public.import_entry_changes where import_id = v_import_id;
  if v_added <> 1 or v_removed <> 1 then
    raise exception 'ambiguous rows were guessed: added=%, removed=%', v_added, v_removed;
  end if;
end
$test$;

select public.resolve_import_review(
  (select id from public.imports where file_sha256 = repeat('2', 64)),
  'decline'
);
select public.resolve_import_review(
  (select id from public.imports where file_sha256 = repeat('2', 64)),
  'decline'
);

do $test$
declare
  v_status text;
  v_decision text;
  v_visible bigint;
begin
  select status, review_decision into v_status, v_decision
  from public.imports where file_sha256 = repeat('2', 64);
  select count(*) into v_visible
  from public.ledger_entries
  where import_id = (select id from public.imports where file_sha256 = repeat('2', 64));
  if v_status <> 'declined' or v_decision <> 'decline' or v_visible <> 0 then
    raise exception 'decline failed: status=%, decision=%, visible=%',
      v_status, v_decision, v_visible;
  end if;
end
$test$;

select public.resolve_import_review(
  (select id from public.imports where file_sha256 = repeat('1', 64)),
  'approve'
);

do $test$
declare
  v_status text;
  v_decision text;
  v_visible bigint;
begin
  select status, review_decision into v_status, v_decision
  from public.imports where file_sha256 = repeat('1', 64);
  select count(*) into v_visible
  from public.ledger_entries
  where import_id = (select id from public.imports where file_sha256 = repeat('1', 64));
  if v_status <> 'ready' or v_decision <> 'approve' or v_visible <> 4 then
    raise exception 'approval failed: status=%, decision=%, visible=%',
      v_status, v_decision, v_visible;
  end if;
end
$test$;

-- Uma nova versão materialmente idêntica, mesmo com saldos derivados diferentes, publica sem revisão.
insert into public.imports (
  owner_id, company_id, version_number, status, file_name, file_sha256,
  file_size_bytes, storage_object_path, schema_profile, period_start, period_end,
  physical_row_count, sheet_count, account_count, transaction_count,
  result_center_count, debit_total, credit_total, debit_credit_delta
)
select
  '44444444-4444-4444-8444-444444444444', id, 3, 'loading',
  'derived-only.xls', repeat('6', 64), 200, '444/base/derived-only.xls', 'razao-v1',
  date '2026-01-01', date '2026-02-28', 4, 1, 1, 4, 1, 15.00, 15.00, 0.00
from public.companies
where cnpj = '44444444444444';

insert into public.ledger_entries (
  owner_id, import_id, account_id, result_center_id, source_ordinal,
  sheet_index, sheet_name, source_row, posting_date, batch_code,
  journal_entry_code, history_raw, history_normalized, debit, credit,
  running_balance, balance_side, core_fingerprint, review_fingerprint,
  content_fingerprint
)
select
  source.owner_id, target.id, source.account_id, source.result_center_id,
  source.source_ordinal, source.sheet_index, source.sheet_name, source.source_row,
  source.posting_date, source.batch_code, source.journal_entry_code,
  source.history_raw, source.history_normalized, source.debit, source.credit,
  source.running_balance + 100, source.balance_side, source.core_fingerprint,
  source.review_fingerprint, repeat('6', 64)
from public.imports as target
join public.imports as baseline
  on baseline.owner_id = target.owner_id and baseline.file_sha256 = repeat('1', 64)
join public.ledger_entries as source
  on source.import_id = baseline.id and source.owner_id = baseline.owner_id
where target.file_sha256 = repeat('6', 64);

select public.finalize_import(
  (select id from public.imports where file_sha256 = repeat('6', 64)),
  4, 15.00, 15.00
);

do $test$
declare
  v_status text;
  v_active boolean;
  v_comparison jsonb;
begin
  select status, is_active, comparison into v_status, v_active, v_comparison
  from public.imports where file_sha256 = repeat('6', 64);
  if v_status <> 'ready' or not v_active
     or (v_comparison ->> 'change_count')::bigint <> 0
     or (v_comparison ->> 'derived_only_count')::bigint <> 3 then
    raise exception 'derived-only import was blocked: status=%, active=%, comparison=%',
      v_status, v_active, v_comparison;
  end if;
end
$test$;

-- A candidata fica pendente usando a versão 3 como referência.
insert into public.imports (
  owner_id, company_id, version_number, status, file_name, file_sha256,
  file_size_bytes, storage_object_path, schema_profile, period_start, period_end,
  physical_row_count, sheet_count, account_count, transaction_count,
  result_center_count, debit_total, credit_total, debit_credit_delta
)
select
  '44444444-4444-4444-8444-444444444444', id, 1, 'loading',
  'stale-candidate.xls', repeat('8', 64), 300, '444/base/stale-candidate.xls', 'razao-v1',
  date '2026-01-01', date '2026-03-31', 6, 1, 1, 6, 1, 20.00, 20.00, 0.00
from public.companies
where cnpj = '44444444444444';

insert into public.ledger_entries (
  owner_id, import_id, account_id, result_center_id, source_ordinal,
  sheet_index, sheet_name, source_row, posting_date, batch_code,
  journal_entry_code, history_raw, history_normalized, debit, credit,
  running_balance, balance_side, core_fingerprint, review_fingerprint,
  content_fingerprint
)
select
  source.owner_id, target.id, source.account_id, source.result_center_id,
  source.source_ordinal, source.sheet_index, source.sheet_name, source.source_row,
  source.posting_date, source.batch_code, source.journal_entry_code,
  case when source.source_ordinal = 1 then 'Débito alterado novamente' else source.history_raw end,
  case when source.source_ordinal = 1 then 'DEBITO ALTERADO NOVAMENTE' else source.history_normalized end,
  source.debit, source.credit, source.running_balance, source.balance_side,
  source.core_fingerprint,
  case when source.source_ordinal = 1 then repeat('8', 64) else source.review_fingerprint end,
  case when source.source_ordinal = 1 then repeat('8', 64) else source.content_fingerprint end
from public.imports as target
join public.imports as baseline
  on baseline.owner_id = target.owner_id and baseline.file_sha256 = repeat('6', 64)
join public.ledger_entries as source
  on source.import_id = baseline.id and source.owner_id = baseline.owner_id
where target.file_sha256 = repeat('8', 64);

insert into public.ledger_entries (
  owner_id, import_id, account_id, result_center_id, source_ordinal,
  sheet_index, sheet_name, source_row, posting_date, batch_code,
  journal_entry_code, history_raw, history_normalized, debit, credit,
  running_balance, balance_side, core_fingerprint, review_fingerprint,
  content_fingerprint
)
select
  target.owner_id, target.id, a.id, rc.id, payload.ordinal,
  0, 'Page 1', payload.ordinal, date '2026-03-10', '30', payload.journal_code,
  payload.history_raw, payload.history_normalized, payload.debit, payload.credit,
  payload.running_balance, 'D', repeat(payload.core_char, 64),
  repeat(payload.review_char, 64), repeat(payload.content_char, 64)
from public.imports as target
join public.accounts as a on a.owner_id = target.owner_id and a.company_id = target.company_id
join public.result_centers as rc on rc.owner_id = target.owner_id and rc.company_id = target.company_id
cross join (
  values
    (5, '300', 'Débito março', 'DEBITO MARCO', 5.00::numeric, 0.00::numeric,
      5.00::numeric, 'a', 'b', 'c'),
    (6, '301', 'Crédito março', 'CREDITO MARCO', 0.00::numeric, 5.00::numeric,
      0.00::numeric, 'd', 'e', 'f')
) as payload(
  ordinal, journal_code, history_raw, history_normalized, debit, credit,
  running_balance, core_char, review_char, content_char
)
where target.file_sha256 = repeat('8', 64);

select public.finalize_import(
  (select id from public.imports where file_sha256 = repeat('8', 64)),
  6, 20.00, 20.00
);

-- Outra versão materialmente idêntica substitui a referência enquanto a candidata está aberta.
insert into public.imports (
  owner_id, company_id, version_number, status, file_name, file_sha256,
  file_size_bytes, storage_object_path, schema_profile, period_start, period_end,
  physical_row_count, sheet_count, account_count, transaction_count,
  result_center_count, debit_total, credit_total, debit_credit_delta
)
select
  '44444444-4444-4444-8444-444444444444', id, 4, 'loading',
  'replacement-baseline.xls', repeat('7', 64), 200, '444/base/replacement-baseline.xls', 'razao-v1',
  date '2026-01-01', date '2026-02-28', 4, 1, 1, 4, 1, 15.00, 15.00, 0.00
from public.companies
where cnpj = '44444444444444';

insert into public.ledger_entries (
  owner_id, import_id, account_id, result_center_id, source_ordinal,
  sheet_index, sheet_name, source_row, posting_date, batch_code,
  journal_entry_code, history_raw, history_normalized, debit, credit,
  running_balance, balance_side, core_fingerprint, review_fingerprint,
  content_fingerprint
)
select
  source.owner_id, target.id, source.account_id, source.result_center_id,
  source.source_ordinal, source.sheet_index, source.sheet_name, source.source_row,
  source.posting_date, source.batch_code, source.journal_entry_code,
  source.history_raw, source.history_normalized, source.debit, source.credit,
  source.running_balance + 1, source.balance_side, source.core_fingerprint,
  source.review_fingerprint, repeat('7', 64)
from public.imports as target
join public.imports as baseline
  on baseline.owner_id = target.owner_id and baseline.file_sha256 = repeat('6', 64)
join public.ledger_entries as source
  on source.import_id = baseline.id and source.owner_id = baseline.owner_id
where target.file_sha256 = repeat('7', 64);

select public.finalize_import(
  (select id from public.imports where file_sha256 = repeat('7', 64)),
  4, 15.00, 15.00
);

-- O primeiro "aprovar" apenas recalcula contra a nova referência.
select public.resolve_import_review(
  (select id from public.imports where file_sha256 = repeat('8', 64)),
  'approve'
);

do $test$
declare
  v_status text;
  v_decision text;
  v_previous_hash text;
  v_comparison jsonb;
begin
  select candidate.status, candidate.review_decision, baseline.file_sha256, candidate.comparison
    into v_status, v_decision, v_previous_hash, v_comparison
  from public.imports as candidate
  left join public.imports as baseline on baseline.id = candidate.previous_import_id
  where candidate.file_sha256 = repeat('8', 64);

  if v_status <> 'awaiting_review' or v_decision is not null
     or v_previous_hash <> repeat('7', 64)
     or coalesce((v_comparison ->> 'review_stale')::boolean, false) is not true then
    raise exception 'stale review did not require reconfirmation: status=%, decision=%, baseline=%, comparison=%',
      v_status, v_decision, v_previous_hash, v_comparison;
  end if;
end
$test$;

-- A segunda confirmação aprova; repetir a mesma decisão é idempotente.
select public.resolve_import_review(
  (select id from public.imports where file_sha256 = repeat('8', 64)),
  'approve'
);
select public.resolve_import_review(
  (select id from public.imports where file_sha256 = repeat('8', 64)),
  'approve'
);

do $test$
declare
  v_status text;
  v_decision text;
begin
  select status, review_decision into v_status, v_decision
  from public.imports where file_sha256 = repeat('8', 64);
  if v_status <> 'ready' or v_decision <> 'approve' then
    raise exception 'reconfirmed review was not approved: status=%, decision=%', v_status, v_decision;
  end if;
end
$test$;

-- Outro usuário não vê diferenças e não consegue decidir a importação.
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);

do $test$
declare
  v_visible bigint;
begin
  select count(*) into v_visible from public.import_entry_changes;
  if v_visible <> 0 then
    raise exception 'RLS exposed another owner changes: %', v_visible;
  end if;

  begin
    perform public.resolve_import_review(
      (select id from public.imports where file_sha256 = repeat('1', 64)),
      'approve'
    );
    raise exception using message = 'unauthorized review succeeded', errcode = 'P0001';
  exception
    when others then
      if sqlerrm = 'unauthorized review succeeded' then
        raise;
      end if;
  end;
end
$test$;

rollback;
