begin;

create index import_entry_changes_import_owner_fkey_idx
  on public.import_entry_changes (import_id, owner_id);

commit;
