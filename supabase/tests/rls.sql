-- Teste transacional: qualquer falha gera erro e o rollback remove todos os dados sintéticos.
begin;

insert into auth.users (id)
values
  ('11111111-1111-4111-8111-111111111111'),
  ('22222222-2222-4222-8222-222222222222');

insert into public.companies (owner_id, cnpj, name)
values
  ('11111111-1111-4111-8111-111111111111', '11111111111111', 'RLS owner fixture'),
  ('22222222-2222-4222-8222-222222222222', '22222222222222', 'RLS other fixture');

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

do $test$
declare
  visible_rows bigint;
  other_rows bigint;
begin
  select count(*) into visible_rows
  from public.companies
  where cnpj in ('11111111111111', '22222222222222');

  select count(*) into other_rows
  from public.companies
  where owner_id = '22222222-2222-4222-8222-222222222222';

  if visible_rows <> 1 or other_rows <> 0 then
    raise exception 'RLS select isolation failed: visible=%, other=%', visible_rows, other_rows;
  end if;

  insert into public.companies (owner_id, cnpj, name)
  values ('11111111-1111-4111-8111-111111111111', '33333333333333', 'RLS own insert');

  begin
    insert into public.companies (owner_id, cnpj, name)
    values ('22222222-2222-4222-8222-222222222222', '44444444444444', 'RLS forbidden insert');
    raise exception using message = 'RLS WITH CHECK accepted another owner', errcode = 'P0001';
  exception
    when insufficient_privilege then
      null;
  end;
end
$test$;

reset role;

do $test$
begin
  if has_table_privilege('anon', 'public.companies', 'select') then
    raise exception 'anon unexpectedly has SELECT on public.companies';
  end if;

  if (select count(*) from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname in (
          'companies', 'imports', 'import_sheets', 'accounts',
          'import_accounts', 'result_centers', 'ledger_entries', 'import_issues',
          'import_entry_changes'
        )
        and c.relrowsecurity) <> 9 then
    raise exception 'not every application table has RLS enabled';
  end if;

  if has_table_privilege('authenticated', 'public.import_entry_changes', 'insert')
     or has_table_privilege('authenticated', 'public.import_entry_changes', 'update')
     or has_table_privilege('authenticated', 'public.import_entry_changes', 'delete') then
    raise exception 'authenticated can mutate import_entry_changes directly';
  end if;
end
$test$;

rollback;
