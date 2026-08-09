begin;

-- Allow a retry to resume only non-ready imports. Ownership is still checked
-- both against the row and against the parent import.
drop policy if exists import_sheets_insert_owner on public.import_sheets;
create policy import_sheets_insert_owner
on public.import_sheets
for insert
to authenticated
with check (
  (select auth.uid()) = owner_id
  and exists (
    select 1
    from public.imports as i
    where i.id = import_sheets.import_id
      and i.owner_id = (select auth.uid())
      and i.status in ('uploading', 'loading', 'failed')
  )
);

drop policy if exists import_accounts_insert_owner on public.import_accounts;
create policy import_accounts_insert_owner
on public.import_accounts
for insert
to authenticated
with check (
  (select auth.uid()) = owner_id
  and exists (
    select 1
    from public.imports as i
    where i.id = import_accounts.import_id
      and i.owner_id = (select auth.uid())
      and i.status in ('uploading', 'loading', 'failed')
  )
);

drop policy if exists ledger_entries_insert_owner on public.ledger_entries;
create policy ledger_entries_insert_owner
on public.ledger_entries
for insert
to authenticated
with check (
  (select auth.uid()) = owner_id
  and exists (
    select 1
    from public.imports as i
    where i.id = ledger_entries.import_id
      and i.owner_id = (select auth.uid())
      and i.status in ('uploading', 'loading', 'failed')
  )
);

commit;
