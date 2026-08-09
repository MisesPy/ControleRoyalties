begin;

-- Duplicidades materialmente iguais devem casar o conteúdo completo como multiconjunto.
-- Isso preserva os alertas materiais e torna a contagem derivada determinística.
create or replace function private.build_import_entry_changes(
  p_import_id bigint,
  p_baseline_import_id bigint,
  p_overlap_start date,
  p_overlap_end date
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner_id uuid;
  v_summary jsonb;
begin
  select owner_id into strict v_owner_id
  from public.imports
  where id = p_import_id;

  delete from public.import_entry_changes
  where import_id = p_import_id and owner_id = v_owner_id;

  with
  old_rows as (
    select
      le.id,
      le.source_ordinal,
      le.posting_date,
      le.account_id,
      a.account_code,
      a.reduced_code,
      a.description as account_description,
      le.result_center_id,
      rc.center_code as result_center_code,
      le.batch_code,
      le.journal_entry_code,
      le.history_raw,
      le.history_normalized,
      le.debit,
      le.credit,
      le.running_balance,
      le.balance_side,
      le.sheet_index,
      le.sheet_name,
      le.source_row,
      le.core_fingerprint,
      le.review_fingerprint,
      le.content_fingerprint,
      case when le.debit > 0 then 'debit' when le.credit > 0 then 'credit' else 'zero' end as nature,
      jsonb_build_object(
        'entry_id', le.id,
        'source_ordinal', le.source_ordinal,
        'posting_date', le.posting_date,
        'account_code', a.account_code,
        'reduced_code', a.reduced_code,
        'account_description', a.description,
        'result_center_code', rc.center_code,
        'batch_code', le.batch_code,
        'journal_entry_code', le.journal_entry_code,
        'history_raw', le.history_raw,
        'debit', le.debit,
        'credit', le.credit,
        'running_balance', le.running_balance,
        'balance_side', le.balance_side,
        'file_name', i.file_name,
        'sheet_index', le.sheet_index,
        'sheet_name', le.sheet_name,
        'source_row', le.source_row
      ) as snapshot
    from public.ledger_entries as le
    join public.imports as i
      on i.id = le.import_id and i.owner_id = le.owner_id
    join public.accounts as a
      on a.id = le.account_id and a.owner_id = le.owner_id
    join public.result_centers as rc
      on rc.id = le.result_center_id and rc.owner_id = le.owner_id
    where le.import_id = p_baseline_import_id
      and le.owner_id = v_owner_id
      and le.posting_date between p_overlap_start and p_overlap_end
  ),
  new_rows as (
    select
      le.id,
      le.source_ordinal,
      le.posting_date,
      le.account_id,
      a.account_code,
      a.reduced_code,
      a.description as account_description,
      le.result_center_id,
      rc.center_code as result_center_code,
      le.batch_code,
      le.journal_entry_code,
      le.history_raw,
      le.history_normalized,
      le.debit,
      le.credit,
      le.running_balance,
      le.balance_side,
      le.sheet_index,
      le.sheet_name,
      le.source_row,
      le.core_fingerprint,
      le.review_fingerprint,
      le.content_fingerprint,
      case when le.debit > 0 then 'debit' when le.credit > 0 then 'credit' else 'zero' end as nature,
      jsonb_build_object(
        'entry_id', le.id,
        'source_ordinal', le.source_ordinal,
        'posting_date', le.posting_date,
        'account_code', a.account_code,
        'reduced_code', a.reduced_code,
        'account_description', a.description,
        'result_center_code', rc.center_code,
        'batch_code', le.batch_code,
        'journal_entry_code', le.journal_entry_code,
        'history_raw', le.history_raw,
        'debit', le.debit,
        'credit', le.credit,
        'running_balance', le.running_balance,
        'balance_side', le.balance_side,
        'file_name', i.file_name,
        'sheet_index', le.sheet_index,
        'sheet_name', le.sheet_name,
        'source_row', le.source_row
      ) as snapshot
    from public.ledger_entries as le
    join public.imports as i
      on i.id = le.import_id and i.owner_id = le.owner_id
    join public.accounts as a
      on a.id = le.account_id and a.owner_id = le.owner_id
    join public.result_centers as rc
      on rc.id = le.result_center_id and rc.owner_id = le.owner_id
    where le.import_id = p_import_id
      and le.owner_id = v_owner_id
      and le.posting_date between p_overlap_start and p_overlap_end
  ),
  old_material_ranked as (
    select old_rows.*,
      row_number() over (
        partition by review_fingerprint order by source_ordinal, id
      ) as material_occurrence
    from old_rows
  ),
  new_material_ranked as (
    select new_rows.*,
      row_number() over (
        partition by review_fingerprint order by source_ordinal, id
      ) as material_occurrence
    from new_rows
  ),
  exact_pairs as (
    select
      o.id as old_id,
      n.id as new_id,
      o.content_fingerprint as old_content_fingerprint,
      n.content_fingerprint as new_content_fingerprint
    from old_material_ranked as o
    join new_material_ranked as n
      on n.review_fingerprint = o.review_fingerprint
     and n.material_occurrence = o.material_occurrence
  ),
  old_after_exact as (
    select o.* from old_rows as o
    where not exists (select 1 from exact_pairs as p where p.old_id = o.id)
  ),
  new_after_exact as (
    select n.* from new_rows as n
    where not exists (select 1 from exact_pairs as p where p.new_id = n.id)
  ),
  old_core_counts as (
    select core_fingerprint, count(*) as amount
    from old_after_exact group by core_fingerprint
  ),
  new_core_counts as (
    select core_fingerprint, count(*) as amount
    from new_after_exact group by core_fingerprint
  ),
  core_pairs as (
    select o.id as old_id, n.id as new_id, 'exact_core'::text as match_method
    from old_after_exact as o
    join new_after_exact as n using (core_fingerprint)
    join old_core_counts as oc using (core_fingerprint)
    join new_core_counts as nc using (core_fingerprint)
    where oc.amount = 1 and nc.amount = 1
  ),
  old_after_core as (
    select o.* from old_after_exact as o
    where not exists (select 1 from core_pairs as p where p.old_id = o.id)
  ),
  new_after_core as (
    select n.* from new_after_exact as n
    where not exists (select 1 from core_pairs as p where p.new_id = n.id)
  ),
  old_locator_counts as (
    select posting_date, account_id, batch_code, journal_entry_code, nature, count(*) as amount
    from old_after_core
    group by posting_date, account_id, batch_code, journal_entry_code, nature
  ),
  new_locator_counts as (
    select posting_date, account_id, batch_code, journal_entry_code, nature, count(*) as amount
    from new_after_core
    group by posting_date, account_id, batch_code, journal_entry_code, nature
  ),
  locator_pairs as (
    select o.id as old_id, n.id as new_id, 'unique_locator'::text as match_method
    from old_after_core as o
    join new_after_core as n
      using (posting_date, account_id, batch_code, journal_entry_code, nature)
    join old_locator_counts as oc
      using (posting_date, account_id, batch_code, journal_entry_code, nature)
    join new_locator_counts as nc
      using (posting_date, account_id, batch_code, journal_entry_code, nature)
    where oc.amount = 1 and nc.amount = 1
  ),
  all_modified_pairs as (
    select * from core_pairs
    union all
    select * from locator_pairs
  ),
  paired_changes as (
    select
      'modified'::text as change_type,
      p.match_method,
      o.id as old_entry_id,
      n.id as new_entry_id,
      array_remove(array[
        case when o.posting_date is distinct from n.posting_date then 'posting_date' end,
        case when o.account_id is distinct from n.account_id then 'account_code' end,
        case when o.batch_code is distinct from n.batch_code then 'batch_code' end,
        case when o.journal_entry_code is distinct from n.journal_entry_code then 'journal_entry_code' end,
        case when o.history_normalized is distinct from n.history_normalized then 'history' end,
        case when o.result_center_id is distinct from n.result_center_id then 'result_center_code' end,
        case when o.debit is distinct from n.debit then 'debit' end,
        case when o.credit is distinct from n.credit then 'credit' end
      ], null)::text[] as changed_fields,
      n.posting_date as effective_date,
      n.account_code,
      n.journal_entry_code,
      o.snapshot as before_data,
      n.snapshot as after_data,
      least(o.source_ordinal, n.source_ordinal) as source_sort
    from all_modified_pairs as p
    join old_rows as o on o.id = p.old_id
    join new_rows as n on n.id = p.new_id
  ),
  removed_changes as (
    select
      'removed'::text as change_type,
      'unmatched'::text as match_method,
      o.id as old_entry_id,
      null::bigint as new_entry_id,
      '{}'::text[] as changed_fields,
      o.posting_date as effective_date,
      o.account_code,
      o.journal_entry_code,
      o.snapshot as before_data,
      null::jsonb as after_data,
      o.source_ordinal as source_sort
    from old_after_core as o
    where not exists (select 1 from locator_pairs as p where p.old_id = o.id)
  ),
  added_changes as (
    select
      'added'::text as change_type,
      'unmatched'::text as match_method,
      null::bigint as old_entry_id,
      n.id as new_entry_id,
      '{}'::text[] as changed_fields,
      n.posting_date as effective_date,
      n.account_code,
      n.journal_entry_code,
      null::jsonb as before_data,
      n.snapshot as after_data,
      n.source_ordinal as source_sort
    from new_after_core as n
    where not exists (select 1 from locator_pairs as p where p.new_id = n.id)
  ),
  all_changes as (
    select * from paired_changes
    union all
    select * from removed_changes
    union all
    select * from added_changes
  ),
  ordered_changes as (
    select
      all_changes.*,
      row_number() over (
        order by
          effective_date,
          account_code,
          journal_entry_code,
          case change_type when 'modified' then 1 when 'removed' then 2 else 3 end,
          source_sort,
          coalesce(old_entry_id, new_entry_id)
      ) as change_ordinal
    from all_changes
  ),
  inserted as (
    insert into public.import_entry_changes (
      owner_id, import_id, baseline_import_id, change_ordinal,
      change_type, match_method, old_entry_id, new_entry_id,
      changed_fields, effective_date, account_code, journal_entry_code,
      before_data, after_data
    )
    select
      v_owner_id, p_import_id, p_baseline_import_id, change_ordinal,
      change_type, match_method, old_entry_id, new_entry_id,
      changed_fields, effective_date, account_code, journal_entry_code,
      before_data, after_data
    from ordered_changes
    returning change_type
  )
  select jsonb_build_object(
    'overlap_start', p_overlap_start,
    'overlap_end', p_overlap_end,
    'baseline_overlap_count', (select count(*) from old_rows),
    'candidate_overlap_count', (select count(*) from new_rows),
    'unchanged_count', (select count(*) from exact_pairs),
    'content_match_count', (
      select coalesce(sum(least(old_counts.amount, new_counts.amount)), 0)::bigint
      from (
        select content_fingerprint, count(*)::bigint as amount
        from old_rows
        group by content_fingerprint
      ) as old_counts
      join (
        select content_fingerprint, count(*)::bigint as amount
        from new_rows
        group by content_fingerprint
      ) as new_counts using (content_fingerprint)
    ),
    'derived_only_count', (select count(*) from exact_pairs) - (
      select coalesce(sum(least(old_counts.amount, new_counts.amount)), 0)::bigint
      from (
        select content_fingerprint, count(*)::bigint as amount
        from old_rows
        group by content_fingerprint
      ) as old_counts
      join (
        select content_fingerprint, count(*)::bigint as amount
        from new_rows
        group by content_fingerprint
      ) as new_counts using (content_fingerprint)
    ),
    'modified_count', count(*) filter (where change_type = 'modified'),
    'added_count', count(*) filter (where change_type = 'added'),
    'removed_count', count(*) filter (where change_type = 'removed'),
    'change_count', count(*)
  )
  into v_summary
  from inserted;

  return coalesce(v_summary, jsonb_build_object(
    'overlap_start', p_overlap_start,
    'overlap_end', p_overlap_end,
    'baseline_overlap_count', 0,
    'candidate_overlap_count', 0,
    'unchanged_count', 0,
    'derived_only_count', 0,
    'modified_count', 0,
    'added_count', 0,
    'removed_count', 0,
    'change_count', 0
  ));
end;
$$;

create or replace function private.finalize_import(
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
  v_overlap_start date;
  v_overlap_end date;
  v_review jsonb;
  v_change_count bigint := 0;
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

  if v_target.status in ('ready', 'awaiting_review', 'declined') then
    return v_target;
  end if;

  if v_target.status not in ('uploading', 'loading') then
    raise exception 'Status inválido para finalização: %', v_target.status;
  end if;

  if v_target.storage_object_path is null or btrim(v_target.storage_object_path) = '' then
    raise exception 'Arquivo original ainda não foi armazenado';
  end if;

  perform 1 from public.companies
  where id = v_target.company_id and owner_id = v_uid
  for update;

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
    and id <> v_target.id
    and status = 'ready'
    and is_active
    and period_start <= v_target.period_end
    and period_end >= v_target.period_start
  order by
    (period_start = v_target.period_start) desc,
    (least(period_end, v_target.period_end) - greatest(period_start, v_target.period_start)) desc,
    completed_at desc nulls last,
    id desc
  limit 1
  for update;

  if found then
    v_overlap_start := greatest(v_previous.period_start, v_target.period_start);
    v_overlap_end := least(v_previous.period_end, v_target.period_end);
    v_review := private.build_import_entry_changes(
      v_target.id,
      v_previous.id,
      v_overlap_start,
      v_overlap_end
    );
    v_change_count := coalesce((v_review ->> 'change_count')::bigint, 0);
    v_target.comparison := jsonb_build_object(
      'comparison_version', 2,
      'has_previous', true,
      'previous_import_id', v_previous.id,
      'previous_entry_count', v_previous.transaction_count,
      'requires_review', v_change_count > 0,
      'core_match_count', coalesce((v_review ->> 'candidate_overlap_count')::bigint, 0)
        - coalesce((v_review ->> 'added_count')::bigint, 0),
      'content_match_count', coalesce((v_review ->> 'content_match_count')::bigint, 0),
      'content_changed_estimate',
        coalesce((v_review ->> 'modified_count')::bigint, 0)
        + coalesce((v_review ->> 'derived_only_count')::bigint, 0),
      'added_rows', coalesce((v_review ->> 'added_count')::bigint, 0),
      'removed_rows', coalesce((v_review ->> 'removed_count')::bigint, 0)
    ) || v_review;
  else
    delete from public.import_entry_changes
    where import_id = v_target.id and owner_id = v_uid;
    v_target.comparison := jsonb_build_object(
      'comparison_version', 2,
      'has_previous', false,
      'requires_review', false,
      'change_count', 0
    );
  end if;

  perform set_config('app.finalizing_import_id', v_target.id::text, true);

  if v_change_count > 0 then
    update public.imports
    set
      status = 'awaiting_review',
      previous_import_id = v_previous.id,
      comparison = v_target.comparison,
      debit_total = v_debit,
      credit_total = v_credit,
      debit_credit_delta = v_debit - v_credit,
      is_active = false,
      review_decision = null,
      reviewed_at = null,
      reviewed_by = null,
      failure_message = null,
      completed_at = null
    where id = v_target.id and owner_id = v_uid
    returning * into v_target;

    return v_target;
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
  set
    status = 'ready',
    previous_import_id = case when v_previous.id is null then null else v_previous.id end,
    comparison = v_target.comparison,
    debit_total = v_debit,
    credit_total = v_credit,
    debit_credit_delta = v_debit - v_credit,
    is_active = true,
    review_decision = null,
    reviewed_at = null,
    reviewed_by = null,
    failure_message = null,
    completed_at = now()
  where id = v_target.id and owner_id = v_uid
  returning * into v_target;

  return v_target;
end;
$$;

commit;
