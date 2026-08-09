-- Prova transacional de atomicidade: linhas parciais ficam ocultas e a RPC libera tudo de uma vez.
begin;

insert into auth.users (id)
values ('33333333-3333-4333-8333-333333333333');

set local role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);

insert into public.companies (owner_id, cnpj, name)
values ('33333333-3333-4333-8333-333333333333', '33333333333333', 'Finalize RPC fixture');

insert into public.imports (
  owner_id, company_id, version_number, status, file_name, file_sha256,
  file_size_bytes, storage_object_path, schema_profile, period_start, period_end,
  physical_row_count, sheet_count, account_count, transaction_count,
  result_center_count, debit_total, credit_total, debit_credit_delta
)
select
  '33333333-3333-4333-8333-333333333333', id, 1, 'loading', 'fixture.xls',
  repeat('a', 64), 100, '33333333-3333-4333-8333-333333333333/fixture.xls',
  'razao-v1', date '2026-04-01', date '2026-04-30',
  2, 1, 1, 2, 1, 10.00, 10.00, 0.00
from public.companies
where cnpj = '33333333333333';

insert into public.accounts (
  owner_id, company_id, account_code, reduced_code, description, description_normalized
)
select
  '33333333-3333-4333-8333-333333333333', id, '1.1.1', '1', 'Conta teste', 'CONTA TESTE'
from public.companies
where cnpj = '33333333333333';

insert into public.result_centers (owner_id, company_id, center_code)
select '33333333-3333-4333-8333-333333333333', id, '01'
from public.companies
where cnpj = '33333333333333';

insert into public.ledger_entries (
  owner_id, import_id, account_id, result_center_id, source_ordinal,
  sheet_index, sheet_name, source_row, posting_date, batch_code,
  journal_entry_code, history_raw, history_normalized, debit, credit,
  running_balance, balance_side, core_fingerprint, review_fingerprint,
  content_fingerprint
)
select
  '33333333-3333-4333-8333-333333333333',
  i.id, a.id, rc.id, payload.ordinal,
  0, 'Page 1', payload.ordinal, date '2026-04-01', '1',
  payload.ordinal::text, payload.history, upper(payload.history),
  payload.debit, payload.credit, payload.balance, payload.side,
  repeat(payload.core_char, 64), repeat(payload.review_char, 64),
  repeat(payload.content_char, 64)
from public.imports i
join public.accounts a on a.owner_id = i.owner_id and a.company_id = i.company_id
join public.result_centers rc on rc.owner_id = i.owner_id and rc.company_id = i.company_id
cross join (
  values
    (1, 'Debito teste', 10.00::numeric, 0.00::numeric, 10.00::numeric, 'D', 'b', 'c', 'd'),
    (2, 'Credito teste', 0.00::numeric, 10.00::numeric, 0.00::numeric, 'D', 'c', 'd', 'e')
) as payload(
  ordinal, history, debit, credit, balance, side,
  core_char, review_char, content_char
)
where i.file_sha256 = repeat('a', 64);

do $test$
declare
  v_import_id bigint;
  v_before bigint;
  v_after bigint;
  v_status text;
begin
  select id into v_import_id
  from public.imports
  where file_sha256 = repeat('a', 64);

  select count(*) into v_before
  from public.ledger_entries
  where import_id = v_import_id;

  if v_before <> 0 then
    raise exception 'partial ledger rows were visible before finalization: %', v_before;
  end if;

  perform public.finalize_import(v_import_id, 2, 10.00, 10.00);

  select status into v_status
  from public.imports
  where id = v_import_id;

  select count(*) into v_after
  from public.ledger_entries
  where import_id = v_import_id;

  if v_status <> 'ready' or v_after <> 2 then
    raise exception 'finalization failed: status=%, visible rows=%', v_status, v_after;
  end if;
end
$test$;

rollback;
