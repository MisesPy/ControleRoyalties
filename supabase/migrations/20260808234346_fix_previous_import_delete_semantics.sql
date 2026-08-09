begin;

alter table public.imports
  drop constraint imports_previous_owner_fkey;

alter table public.imports
  add constraint imports_previous_owner_fkey
  foreign key (previous_import_id, owner_id)
  references public.imports (id, owner_id)
  on delete set null (previous_import_id);

commit;
