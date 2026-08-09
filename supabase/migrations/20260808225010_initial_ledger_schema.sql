begin;

create extension if not exists pg_trgm with schema extensions;

create table public.companies (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  cnpj text not null check (cnpj ~ '^[0-9]{14}$'),
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint companies_owner_cnpj_key unique (owner_id, cnpj),
  constraint companies_id_owner_key unique (id, owner_id)
);

create table public.imports (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  company_id bigint not null,
  previous_import_id bigint,
  version_number integer not null default 1 check (version_number > 0),
  status text not null default 'queued' check (
    status in ('queued', 'parsing', 'validating', 'uploading', 'loading', 'ready', 'rejected', 'failed')
  ),
  file_name text not null check (btrim(file_name) <> ''),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_size_bytes bigint not null check (file_size_bytes > 0),
  storage_object_path text,
  schema_profile text not null check (btrim(schema_profile) <> ''),
  period_start date not null,
  period_end date not null,
  physical_row_count bigint not null check (physical_row_count >= 0),
  sheet_count integer not null check (sheet_count > 0),
  account_count integer not null check (account_count > 0),
  transaction_count bigint not null check (transaction_count > 0),
  result_center_count integer not null check (result_center_count > 0),
  debit_total numeric(20,2) not null check (debit_total >= 0),
  credit_total numeric(20,2) not null check (credit_total >= 0),
  debit_credit_delta numeric(20,2) not null,
  is_active boolean not null default false,
  comparison jsonb not null default '{}'::jsonb,
  failure_message text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint imports_period_order_check check (period_start <= period_end),
  constraint imports_sha_owner_key unique (owner_id, file_sha256),
  constraint imports_company_period_version_key unique (
    owner_id, company_id, period_start, period_end, version_number
  ),
  constraint imports_id_owner_key unique (id, owner_id),
  constraint imports_company_owner_fkey foreign key (company_id, owner_id)
    references public.companies(id, owner_id) on delete restrict,
  constraint imports_previous_owner_fkey foreign key (previous_import_id, owner_id)
    references public.imports(id, owner_id) on delete set null
);

create table public.import_sheets (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  import_id bigint not null,
  sheet_index integer not null check (sheet_index >= 0),
  sheet_name text not null check (btrim(sheet_name) <> ''),
  physical_row_count integer not null check (physical_row_count >= 0),
  transaction_count integer not null check (transaction_count >= 0),
  header_row_count integer not null default 0 check (header_row_count >= 0),
  account_header_row_count integer not null default 0 check (account_header_row_count >= 0),
  blank_row_count integer not null default 0 check (blank_row_count >= 0),
  created_at timestamptz not null default now(),
  constraint import_sheets_import_index_key unique (import_id, sheet_index),
  constraint import_sheets_id_owner_key unique (id, owner_id),
  constraint import_sheets_import_owner_fkey foreign key (import_id, owner_id)
    references public.imports(id, owner_id) on delete cascade
);

create table public.accounts (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  company_id bigint not null,
  account_code text not null check (btrim(account_code) <> ''),
  reduced_code text not null check (btrim(reduced_code) <> ''),
  description text not null check (btrim(description) <> ''),
  description_normalized text not null check (btrim(description_normalized) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint accounts_company_code_key unique (owner_id, company_id, account_code),
  constraint accounts_id_owner_key unique (id, owner_id),
  constraint accounts_company_owner_fkey foreign key (company_id, owner_id)
    references public.companies(id, owner_id) on delete cascade
);

create table public.result_centers (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  company_id bigint not null,
  center_code text not null check (btrim(center_code) <> ''),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint result_centers_company_code_key unique (owner_id, company_id, center_code),
  constraint result_centers_id_owner_key unique (id, owner_id),
  constraint result_centers_company_owner_fkey foreign key (company_id, owner_id)
    references public.companies(id, owner_id) on delete cascade
);

create table public.import_accounts (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  import_id bigint not null,
  account_id bigint not null,
  opening_balance numeric(20,2) not null check (opening_balance >= 0),
  opening_side text not null check (opening_side in ('D', 'C')),
  total_debit numeric(20,2) not null check (total_debit >= 0),
  total_credit numeric(20,2) not null check (total_credit >= 0),
  closing_balance numeric(20,2) not null check (closing_balance >= 0),
  closing_side text not null check (closing_side in ('D', 'C')),
  transaction_count bigint not null check (transaction_count >= 0),
  first_sheet_name text not null,
  first_source_row integer not null check (first_source_row > 0),
  created_at timestamptz not null default now(),
  constraint import_accounts_import_account_key unique (import_id, account_id),
  constraint import_accounts_id_owner_key unique (id, owner_id),
  constraint import_accounts_import_owner_fkey foreign key (import_id, owner_id)
    references public.imports(id, owner_id) on delete cascade,
  constraint import_accounts_account_owner_fkey foreign key (account_id, owner_id)
    references public.accounts(id, owner_id) on delete restrict
);

create table public.ledger_entries (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  import_id bigint not null,
  account_id bigint not null,
  result_center_id bigint not null,
  source_ordinal bigint not null check (source_ordinal > 0),
  sheet_index integer not null check (sheet_index >= 0),
  sheet_name text not null check (btrim(sheet_name) <> ''),
  source_row integer not null check (source_row > 0),
  posting_date date not null,
  batch_code text not null check (btrim(batch_code) <> ''),
  journal_entry_code text not null check (btrim(journal_entry_code) <> ''),
  history_raw text not null check (btrim(history_raw) <> ''),
  history_normalized text not null check (btrim(history_normalized) <> ''),
  debit numeric(20,2) not null check (debit >= 0),
  credit numeric(20,2) not null check (credit >= 0),
  running_balance numeric(20,2) not null check (running_balance >= 0),
  balance_side text not null check (balance_side in ('D', 'C')),
  core_fingerprint text not null check (core_fingerprint ~ '^[0-9a-f]{64}$'),
  content_fingerprint text not null check (content_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  constraint ledger_entries_source_identity_key unique (import_id, source_ordinal),
  constraint ledger_entries_id_owner_key unique (id, owner_id),
  constraint ledger_entries_import_owner_fkey foreign key (import_id, owner_id)
    references public.imports(id, owner_id) on delete cascade,
  constraint ledger_entries_account_owner_fkey foreign key (account_id, owner_id)
    references public.accounts(id, owner_id) on delete restrict,
  constraint ledger_entries_result_center_owner_fkey foreign key (result_center_id, owner_id)
    references public.result_centers(id, owner_id) on delete restrict
);

create table public.import_issues (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  import_id bigint not null,
  severity text not null check (severity in ('warning', 'error')),
  issue_code text not null check (btrim(issue_code) <> ''),
  message text not null check (btrim(message) <> ''),
  sheet_name text,
  source_row integer check (source_row is null or source_row > 0),
  field_name text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint import_issues_id_owner_key unique (id, owner_id),
  constraint import_issues_import_owner_fkey foreign key (import_id, owner_id)
    references public.imports(id, owner_id) on delete cascade
);

create unique index imports_one_active_version_idx
  on public.imports (owner_id, company_id, period_start, period_end)
  where is_active and status = 'ready';
create index imports_owner_created_idx on public.imports (owner_id, created_at desc, id desc);
create index imports_company_period_idx
  on public.imports (owner_id, company_id, period_start desc, period_end desc, status);
create index imports_previous_import_idx on public.imports (previous_import_id) where previous_import_id is not null;
create index import_sheets_import_idx on public.import_sheets (import_id, sheet_index);
create index accounts_company_reduced_idx on public.accounts (owner_id, company_id, reduced_code);
create index accounts_description_trgm_idx
  on public.accounts using gin (description_normalized extensions.gin_trgm_ops);
create index result_centers_company_idx on public.result_centers (owner_id, company_id, center_code);
create index import_accounts_import_idx on public.import_accounts (import_id, account_id);
create index import_accounts_account_idx on public.import_accounts (account_id, import_id);
create index ledger_entries_import_cursor_idx on public.ledger_entries (import_id, source_ordinal, id);
create index ledger_entries_owner_import_date_idx
  on public.ledger_entries (owner_id, import_id, posting_date, id);
create index ledger_entries_account_date_idx
  on public.ledger_entries (owner_id, import_id, account_id, posting_date, id);
create index ledger_entries_center_date_idx
  on public.ledger_entries (owner_id, import_id, result_center_id, posting_date, id);
create index ledger_entries_batch_journal_idx
  on public.ledger_entries (owner_id, import_id, batch_code, journal_entry_code, id);
create index ledger_entries_debit_idx
  on public.ledger_entries (owner_id, import_id, debit, id) where debit > 0;
create index ledger_entries_credit_idx
  on public.ledger_entries (owner_id, import_id, credit, id) where credit > 0;
create index ledger_entries_history_trgm_idx
  on public.ledger_entries using gin (history_normalized extensions.gin_trgm_ops);
create index ledger_entries_core_fingerprint_idx
  on public.ledger_entries (import_id, core_fingerprint);
create index ledger_entries_content_fingerprint_idx
  on public.ledger_entries (import_id, content_fingerprint);
create index import_issues_import_idx on public.import_issues (import_id, severity, id);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger companies_touch_updated_at
before update on public.companies
for each row execute function public.touch_updated_at();
create trigger imports_touch_updated_at
before update on public.imports
for each row execute function public.touch_updated_at();
create trigger accounts_touch_updated_at
before update on public.accounts
for each row execute function public.touch_updated_at();
create trigger result_centers_touch_updated_at
before update on public.result_centers
for each row execute function public.touch_updated_at();

create or replace function public.guard_import_ready_transition()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.is_active and new.status <> 'ready' then
    raise exception 'Somente uma importação pronta pode ser ativa';
  end if;

  if new.status = 'ready'
     and (tg_op = 'INSERT' or old.status is distinct from 'ready')
     and coalesce(current_setting('app.finalizing_import_id', true), '') <> new.id::text then
    raise exception 'Use finalize_import para concluir uma importação';
  end if;

  return new;
end;
$$;

create trigger imports_guard_ready
before insert or update on public.imports
for each row execute function public.guard_import_ready_transition();

alter table public.companies enable row level security;
alter table public.imports enable row level security;
alter table public.import_sheets enable row level security;
alter table public.accounts enable row level security;
alter table public.result_centers enable row level security;
alter table public.import_accounts enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.import_issues enable row level security;

create policy companies_select_owner on public.companies for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy companies_insert_owner on public.companies for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy companies_update_owner on public.companies for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create policy imports_select_owner on public.imports for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy imports_insert_owner on public.imports for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy imports_update_owner on public.imports for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create policy import_sheets_select_ready_owner on public.import_sheets for select to authenticated
  using (
    (select auth.uid()) = owner_id and exists (
      select 1 from public.imports i
      where i.id = import_id and i.owner_id = (select auth.uid()) and i.status = 'ready'
    )
  );
create policy import_sheets_insert_owner on public.import_sheets for insert to authenticated
  with check (
    (select auth.uid()) = owner_id and exists (
      select 1 from public.imports i
      where i.id = import_id and i.owner_id = (select auth.uid())
        and i.status in ('uploading', 'loading')
    )
  );

create policy accounts_select_owner on public.accounts for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy accounts_insert_owner on public.accounts for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy accounts_update_owner on public.accounts for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create policy result_centers_select_owner on public.result_centers for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy result_centers_insert_owner on public.result_centers for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy result_centers_update_owner on public.result_centers for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create policy import_accounts_select_ready_owner on public.import_accounts for select to authenticated
  using (
    (select auth.uid()) = owner_id and exists (
      select 1 from public.imports i
      where i.id = import_id and i.owner_id = (select auth.uid()) and i.status = 'ready'
    )
  );
create policy import_accounts_insert_owner on public.import_accounts for insert to authenticated
  with check (
    (select auth.uid()) = owner_id and exists (
      select 1 from public.imports i
      where i.id = import_id and i.owner_id = (select auth.uid())
        and i.status in ('uploading', 'loading')
    )
  );

create policy ledger_entries_select_ready_owner on public.ledger_entries for select to authenticated
  using (
    (select auth.uid()) = owner_id and exists (
      select 1 from public.imports i
      where i.id = import_id and i.owner_id = (select auth.uid()) and i.status = 'ready'
    )
  );
create policy ledger_entries_insert_owner on public.ledger_entries for insert to authenticated
  with check (
    (select auth.uid()) = owner_id and exists (
      select 1 from public.imports i
      where i.id = import_id and i.owner_id = (select auth.uid())
        and i.status in ('uploading', 'loading')
    )
  );

create policy import_issues_select_owner on public.import_issues for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy import_issues_insert_owner on public.import_issues for insert to authenticated
  with check (
    (select auth.uid()) = owner_id and exists (
      select 1 from public.imports i
      where i.id = import_id and i.owner_id = (select auth.uid())
    )
  );

create view public.ledger_entries_ready
with (security_invoker = true)
as
select
  le.id,
  le.import_id,
  i.version_number,
  i.is_active,
  i.period_start,
  i.period_end,
  i.file_name,
  le.source_ordinal,
  le.sheet_index,
  le.sheet_name,
  le.source_row,
  le.posting_date,
  a.account_code,
  a.reduced_code,
  a.description as account_description,
  rc.center_code as result_center_code,
  le.batch_code,
  le.journal_entry_code,
  le.history_raw,
  le.history_normalized,
  le.debit,
  le.credit,
  le.running_balance,
  le.balance_side,
  le.core_fingerprint,
  le.content_fingerprint,
  le.owner_id
from public.ledger_entries le
join public.imports i on i.id = le.import_id and i.owner_id = le.owner_id
join public.accounts a on a.id = le.account_id and a.owner_id = le.owner_id
join public.result_centers rc on rc.id = le.result_center_id and rc.owner_id = le.owner_id
where i.status = 'ready';

create view public.import_history
with (security_invoker = true)
as
select
  i.*,
  c.cnpj,
  c.name as company_name
from public.imports i
join public.companies c on c.id = i.company_id and c.owner_id = i.owner_id;

create or replace function public.activate_import(p_import_id bigint)
returns public.imports
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.imports%rowtype;
begin
  if v_uid is null then
    raise exception 'Autenticação obrigatória';
  end if;

  select * into v_target
  from public.imports
  where id = p_import_id and owner_id = v_uid and status = 'ready'
  for update;

  if not found then
    raise exception 'Importação pronta não encontrada';
  end if;

  update public.imports
  set is_active = false
  where owner_id = v_uid
    and company_id = v_target.company_id
    and period_start = v_target.period_start
    and period_end = v_target.period_end
    and id <> v_target.id
    and is_active;

  update public.imports
  set is_active = true
  where id = v_target.id and owner_id = v_uid
  returning * into v_target;

  return v_target;
end;
$$;

create or replace function public.finalize_import(
  p_import_id bigint,
  p_expected_entries bigint,
  p_expected_debit numeric,
  p_expected_credit numeric
)
returns public.imports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.imports%rowtype;
  v_previous public.imports%rowtype;
  v_entry_count bigint;
  v_account_count bigint;
  v_center_count bigint;
  v_debit numeric(20,2);
  v_credit numeric(20,2);
  v_core_match bigint := 0;
  v_content_match bigint := 0;
begin
  if v_uid is null then
    raise exception 'Autenticação obrigatória';
  end if;

  select * into v_target
  from public.imports
  where id = p_import_id and owner_id = v_uid
  for update;

  if not found then
    raise exception 'Importação não encontrada';
  end if;

  if v_target.status = 'ready' then
    return v_target;
  end if;

  if v_target.status not in ('uploading', 'loading') then
    raise exception 'Status inválido para finalização: %', v_target.status;
  end if;

  if v_target.storage_object_path is null or btrim(v_target.storage_object_path) = '' then
    raise exception 'Arquivo original ainda não foi armazenado';
  end if;

  select
    count(*),
    count(distinct account_id),
    count(distinct result_center_id),
    coalesce(sum(debit), 0)::numeric(20,2),
    coalesce(sum(credit), 0)::numeric(20,2)
  into v_entry_count, v_account_count, v_center_count, v_debit, v_credit
  from public.ledger_entries
  where import_id = p_import_id and owner_id = v_uid;

  if v_entry_count <> p_expected_entries or v_entry_count <> v_target.transaction_count then
    raise exception 'Contagem divergente: banco %, esperado %', v_entry_count, p_expected_entries;
  end if;
  if v_account_count <> v_target.account_count then
    raise exception 'Quantidade de contas divergente: banco %, esperado %', v_account_count, v_target.account_count;
  end if;
  if v_center_count <> v_target.result_center_count then
    raise exception 'Quantidade de centros divergente: banco %, esperado %', v_center_count, v_target.result_center_count;
  end if;
  if abs(v_debit - p_expected_debit) > 0.01 or abs(v_debit - v_target.debit_total) > 0.01 then
    raise exception 'Total de débitos divergente';
  end if;
  if abs(v_credit - p_expected_credit) > 0.01 or abs(v_credit - v_target.credit_total) > 0.01 then
    raise exception 'Total de créditos divergente';
  end if;
  if abs(v_debit - v_credit) > 0.01 then
    raise exception 'Débitos e créditos não conciliam';
  end if;

  select * into v_previous
  from public.imports
  where owner_id = v_uid
    and company_id = v_target.company_id
    and period_start = v_target.period_start
    and period_end = v_target.period_end
    and id <> v_target.id
    and status = 'ready'
  order by is_active desc, version_number desc, id desc
  limit 1;

  if found then
    with current_counts as (
      select core_fingerprint, count(*)::bigint as amount
      from public.ledger_entries where import_id = v_target.id
      group by core_fingerprint
    ), previous_counts as (
      select core_fingerprint, count(*)::bigint as amount
      from public.ledger_entries where import_id = v_previous.id
      group by core_fingerprint
    )
    select coalesce(sum(least(c.amount, p.amount)), 0)::bigint into v_core_match
    from current_counts c join previous_counts p using (core_fingerprint);

    with current_counts as (
      select content_fingerprint, count(*)::bigint as amount
      from public.ledger_entries where import_id = v_target.id
      group by content_fingerprint
    ), previous_counts as (
      select content_fingerprint, count(*)::bigint as amount
      from public.ledger_entries where import_id = v_previous.id
      group by content_fingerprint
    )
    select coalesce(sum(least(c.amount, p.amount)), 0)::bigint into v_content_match
    from current_counts c join previous_counts p using (content_fingerprint);

    v_target.comparison := jsonb_build_object(
      'has_previous', true,
      'previous_import_id', v_previous.id,
      'previous_entry_count', v_previous.transaction_count,
      'core_match_count', v_core_match,
      'content_match_count', v_content_match,
      'content_changed_estimate', greatest(v_core_match - v_content_match, 0),
      'added_rows', greatest(v_entry_count - v_core_match, 0),
      'removed_rows', greatest(v_previous.transaction_count - v_core_match, 0)
    );
  else
    v_target.comparison := jsonb_build_object('has_previous', false);
  end if;

  perform set_config('app.finalizing_import_id', v_target.id::text, true);

  update public.imports
  set is_active = false
  where owner_id = v_uid
    and company_id = v_target.company_id
    and period_start = v_target.period_start
    and period_end = v_target.period_end
    and id <> v_target.id
    and is_active;

  update public.imports
  set
    status = 'ready',
    previous_import_id = case when v_previous.id is null then null else v_previous.id end,
    comparison = v_target.comparison,
    debit_total = v_debit,
    credit_total = v_credit,
    debit_credit_delta = v_debit - v_credit,
    is_active = true,
    failure_message = null,
    completed_at = now()
  where id = v_target.id and owner_id = v_uid
  returning * into v_target;

  return v_target;
end;
$$;

revoke all on public.companies from anon;
revoke all on public.imports from anon;
revoke all on public.import_sheets from anon;
revoke all on public.accounts from anon;
revoke all on public.result_centers from anon;
revoke all on public.import_accounts from anon;
revoke all on public.ledger_entries from anon;
revoke all on public.import_issues from anon;
revoke all on public.ledger_entries_ready from anon;
revoke all on public.import_history from anon;

grant select, insert, update on public.companies to authenticated;
grant select, insert on public.imports to authenticated;
grant update (status, storage_object_path, failure_message, started_at, completed_at, is_active)
  on public.imports to authenticated;
grant select, insert on public.import_sheets to authenticated;
grant select, insert, update on public.accounts to authenticated;
grant select, insert, update on public.result_centers to authenticated;
grant select, insert on public.import_accounts to authenticated;
grant select, insert on public.ledger_entries to authenticated;
grant select, insert on public.import_issues to authenticated;
grant select on public.ledger_entries_ready to authenticated;
grant select on public.import_history to authenticated;

grant usage, select on sequence public.companies_id_seq to authenticated;
grant usage, select on sequence public.imports_id_seq to authenticated;
grant usage, select on sequence public.import_sheets_id_seq to authenticated;
grant usage, select on sequence public.accounts_id_seq to authenticated;
grant usage, select on sequence public.result_centers_id_seq to authenticated;
grant usage, select on sequence public.import_accounts_id_seq to authenticated;
grant usage, select on sequence public.ledger_entries_id_seq to authenticated;
grant usage, select on sequence public.import_issues_id_seq to authenticated;

revoke execute on function public.touch_updated_at() from public, anon, authenticated;
revoke execute on function public.guard_import_ready_transition() from public, anon, authenticated;
revoke execute on function public.activate_import(bigint) from public, anon;
grant execute on function public.activate_import(bigint) to authenticated;
revoke execute on function public.finalize_import(bigint, bigint, numeric, numeric) from public, anon;
grant execute on function public.finalize_import(bigint, bigint, numeric, numeric) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ledger-source-files',
  'ledger-source-files',
  false,
  262144000,
  array[
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy ledger_source_files_select_owner
on storage.objects for select to authenticated
using (
  bucket_id = 'ledger-source-files'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy ledger_source_files_insert_owner
on storage.objects for insert to authenticated
with check (
  bucket_id = 'ledger-source-files'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

commit;
