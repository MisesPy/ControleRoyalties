begin;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

alter function public.finalize_import(bigint, bigint, numeric, numeric) set schema private;
revoke execute on function private.finalize_import(bigint, bigint, numeric, numeric) from public, anon;
grant execute on function private.finalize_import(bigint, bigint, numeric, numeric) to authenticated;

create or replace function public.finalize_import(
  p_import_id bigint,
  p_expected_entries bigint,
  p_expected_debit numeric,
  p_expected_credit numeric
)
returns public.imports
language sql
security invoker
set search_path = ''
as $$
  select private.finalize_import(
    p_import_id,
    p_expected_entries,
    p_expected_debit,
    p_expected_credit
  );
$$;

revoke execute on function public.finalize_import(bigint, bigint, numeric, numeric) from public, anon;
grant execute on function public.finalize_import(bigint, bigint, numeric, numeric) to authenticated;

create index accounts_company_owner_fkey_idx
  on public.accounts (company_id, owner_id);
create index result_centers_company_owner_fkey_idx
  on public.result_centers (company_id, owner_id);
create index imports_company_owner_fkey_idx
  on public.imports (company_id, owner_id);
create index imports_previous_owner_fkey_idx
  on public.imports (previous_import_id, owner_id)
  where previous_import_id is not null;
create index import_sheets_import_owner_fkey_idx
  on public.import_sheets (import_id, owner_id);
create index import_sheets_owner_fkey_idx
  on public.import_sheets (owner_id);
create index import_accounts_import_owner_fkey_idx
  on public.import_accounts (import_id, owner_id);
create index import_accounts_account_owner_fkey_idx
  on public.import_accounts (account_id, owner_id);
create index import_accounts_owner_fkey_idx
  on public.import_accounts (owner_id);
create index ledger_entries_import_owner_fkey_idx
  on public.ledger_entries (import_id, owner_id);
create index ledger_entries_account_owner_fkey_idx
  on public.ledger_entries (account_id, owner_id);
create index ledger_entries_result_center_owner_fkey_idx
  on public.ledger_entries (result_center_id, owner_id);
create index import_issues_import_owner_fkey_idx
  on public.import_issues (import_id, owner_id);
create index import_issues_owner_fkey_idx
  on public.import_issues (owner_id);

commit;
