-- Transfer pairing (plan §7.2, M2).
--
-- Money moved between the household's own accounts used to arrive from notifications and
-- statements as a plain expense on one account and a plain income on the other. A transfer
-- is still two transactions sharing transfer_group_id; this migration only adds ways to
-- make one out of what was captured:
--   * import_statement_batch rows may carry pair_transaction_id (an existing plain row on
--     another account becomes the other leg) or counterpart_account_id (the missing leg is
--     created there, as ETF rows already do);
--   * rollback_import_batch un-pairs such pre-existing rows (restoring their category)
--     instead of deleting them;
--   * pair_as_transfer / unpair_transfer do the same for rows already in Activity.

-- ----------------------------------------------------------------- what may become a transfer leg

-- Null when the plain transaction can become a transfer leg, otherwise the reason.
create or replace function public.transfer_pair_problem(p_transaction_id uuid)
returns text
language sql
stable
security invoker
set search_path to ''
as $$
  select case
    when t.id is null then 'not_found'
    when t.transfer_group_id is not null then 'already_transfer'
    when t.is_split then 'split_transaction'
    when t.reimbursement_id is not null then 'reimbursement_income'
    when exists (select 1 from public.transaction_reimbursements r where r.transaction_id = t.id) then 'has_reimbursements'
    when exists (select 1 from public.replenishment_allocations a where a.expense_id = t.id) then 'replenishment_links_exist'
  end
  from (select 1) one
  left join public.transactions t on t.id = p_transaction_id;
$$;

revoke all on function public.transfer_pair_problem(uuid) from public, anon;
grant execute on function public.transfer_pair_problem(uuid) to authenticated;

-- ----------------------------------------------------------------- import: pair or create the other leg

create or replace function public.import_statement_batch(p_batch_id uuid, p_rows jsonb, p_investment_account_id uuid default null)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
    v_batch public.transaction_import_batches%rowtype;
    v_row jsonb;
    v_src text;
    v_seen int[] := '{}';
    v_category uuid;
    v_date timestamptz;
    v_has_investment boolean := false;
    v_group uuid;
    v_count int := 0;
    v_counterpart uuid;
    v_pair uuid;
    v_pair_row public.transactions%rowtype;
    v_pairs_seen uuid[] := '{}';
    v_paired jsonb := '[]'::jsonb;
begin
    select * into v_batch from public.transaction_import_batches where id = p_batch_id for update;
    if not found then raise exception 'import_batch_not_found'; end if;
    -- A retry after a lost response: the first call already did the work.
    if v_batch.status = 'completed' then return v_batch.imported_rows; end if;
    if v_batch.status <> 'preview' then raise exception 'import_batch_not_preview'; end if;

    if (jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) > 0) is not true then
        raise exception 'invalid_rows' using detail = 'p_rows must be a non-empty JSON array';
    end if;
    if jsonb_array_length(p_rows) > v_batch.total_rows then
        raise exception 'invalid_rows' using detail = 'more rows than the statement has';
    end if;

    -- Validate every row before writing anything. Each check is NULL-safe: a missing field fails.
    for v_row in select value from jsonb_array_elements(p_rows) loop
        v_src := coalesce(v_row ->> 'source_row', '?');
        if (case when jsonb_typeof(v_row -> 'source_row') = 'number'
                 then (v_row ->> 'source_row')::numeric = trunc((v_row ->> 'source_row')::numeric)
                      and (v_row ->> 'source_row')::numeric between 2 and v_batch.total_rows + 1
                 else false end) is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: source_row', v_src);
        end if;
        if (v_row ->> 'source_row')::int = any(v_seen) then
            raise exception 'invalid_row' using detail = format('source_row %s: duplicate source_row', v_src);
        end if;
        v_seen := v_seen || (v_row ->> 'source_row')::int;
        if (jsonb_typeof(v_row -> 'fingerprint') = 'string' and btrim(v_row ->> 'fingerprint') <> '') is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: fingerprint', v_src);
        end if;
        if (jsonb_typeof(v_row -> 'title') = 'string' and btrim(v_row ->> 'title') <> '') is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: title', v_src);
        end if;
        if (case when jsonb_typeof(v_row -> 'amount') = 'number' then (v_row ->> 'amount')::numeric > 0 else false end) is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: amount', v_src);
        end if;
        if (jsonb_typeof(v_row -> 'type') = 'string' and v_row ->> 'type' in ('income', 'expense')) is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: type', v_src);
        end if;
        if (jsonb_typeof(v_row -> 'investment') = 'boolean') is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: investment', v_src);
        end if;
        if (coalesce(jsonb_typeof(v_row -> 'notes'), 'null') in ('null', 'string')) is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: notes', v_src);
        end if;
        if (jsonb_typeof(v_row -> 'transaction_date') = 'string') is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: transaction_date', v_src);
        end if;
        begin
            v_date := (v_row ->> 'transaction_date')::date;
        exception when others then
            raise exception 'invalid_row' using detail = format('source_row %s: transaction_date', v_src);
        end;
        v_category := null;
        if coalesce(jsonb_typeof(v_row -> 'category_id'), 'null') <> 'null' then
            begin
                v_category := (v_row ->> 'category_id')::uuid;
            exception when others then
                raise exception 'invalid_row' using detail = format('source_row %s: category_id', v_src);
            end;
            -- The categories FK is not household-scoped, so check ownership here.
            if not exists (select 1 from public.categories c
                            where c.id = v_category and c.household_id = v_batch.household_id and not c.is_archived) then
                raise exception 'invalid_row' using detail = format('source_row %s: category_id', v_src);
            end if;
        end if;

        -- Optional other leg: an existing plain row to pair with, or an account to create it on.
        v_counterpart := null;
        v_pair := null;
        begin
            if coalesce(jsonb_typeof(v_row -> 'counterpart_account_id'), 'null') <> 'null' then
                v_counterpart := (v_row ->> 'counterpart_account_id')::uuid;
            end if;
            if coalesce(jsonb_typeof(v_row -> 'pair_transaction_id'), 'null') <> 'null' then
                v_pair := (v_row ->> 'pair_transaction_id')::uuid;
            end if;
        exception when others then
            raise exception 'invalid_row' using detail = format('source_row %s: counterpart', v_src);
        end;
        if (v_counterpart is not null or v_pair is not null) and (v_row ->> 'investment')::boolean then
            raise exception 'invalid_row' using detail = format('source_row %s: counterpart on an investment row', v_src);
        end if;
        if v_counterpart is not null and (
            v_counterpart = v_batch.account_id
            or not exists (select 1 from public.accounts a
                            where a.id = v_counterpart and a.household_id = v_batch.household_id and not a.is_archived)
        ) then
            raise exception 'invalid_row' using detail = format('source_row %s: counterpart_account_id', v_src);
        end if;
        if v_pair is not null then
            select * into v_pair_row from public.transactions where id = v_pair for update;
            if not found
               or v_pair = any(v_pairs_seen)
               or v_pair_row.household_id <> v_batch.household_id
               or v_pair_row.account_id = v_batch.account_id
               or v_pair_row.type::text = v_row ->> 'type'
               or v_pair_row.amount <> (v_row ->> 'amount')::numeric
               or (v_counterpart is not null and v_counterpart <> v_pair_row.account_id)
               or public.transfer_pair_problem(v_pair) is not null then
                raise exception 'invalid_row' using detail = format('source_row %s: pair_transaction_id', v_src);
            end if;
            v_pairs_seen := v_pairs_seen || v_pair;
        end if;

        v_has_investment := v_has_investment or (v_row ->> 'investment')::boolean;
    end loop;

    if v_has_investment and (
        p_investment_account_id is null
        or p_investment_account_id = v_batch.account_id
        or not exists (select 1 from public.accounts a
                        where a.id = p_investment_account_id and a.household_id = v_batch.household_id and not a.is_archived)
    ) then
        raise exception 'invalid_investment_account';
    end if;

    -- Cross-batch idempotency: never import a statement row twice, even from a new batch.
    if exists (
        select 1
          from public.transactions t
          join jsonb_array_elements(p_rows) r on t.import_fingerprint = r.value ->> 'fingerprint'
         where t.household_id = v_batch.household_id
           and (t.account_id = v_batch.account_id or t.original_account_id = v_batch.account_id)
    ) then
        raise exception 'already_imported';
    end if;

    for v_row in select value from jsonb_array_elements(p_rows) loop
        v_date := ((v_row ->> 'transaction_date')::date)::timestamp at time zone 'UTC';
        v_pair := nullif(v_row ->> 'pair_transaction_id', '')::uuid;
        v_counterpart := coalesce(
            nullif(v_row ->> 'counterpart_account_id', '')::uuid,
            case when (v_row ->> 'investment')::boolean then p_investment_account_id end
        );
        v_group := case when v_pair is not null or v_counterpart is not null then gen_random_uuid() end;
        insert into public.transactions (
            household_id, account_id, category_id, transfer_group_id, title, notes, amount, type,
            transaction_date, created_by, import_batch_id, import_source_row, import_fingerprint
        ) values (
            v_batch.household_id, v_batch.account_id,
            case when v_group is null then (v_row ->> 'category_id')::uuid end,
            v_group, btrim(v_row ->> 'title'), v_row ->> 'notes', (v_row ->> 'amount')::numeric,
            (v_row ->> 'type')::public.transaction_type, v_date, v_batch.created_by,
            p_batch_id, (v_row ->> 'source_row')::int, v_row ->> 'fingerprint'
        );
        if v_pair is not null then
            -- The existing row becomes the other leg; its category is kept in the batch for undo.
            select category_id into v_category from public.transactions where id = v_pair;
            v_paired := v_paired || jsonb_build_array(jsonb_build_object('id', v_pair, 'category_id', v_category));
            update public.transactions set transfer_group_id = v_group, category_id = null where id = v_pair;
        elsif v_counterpart is not null then
            -- Counterpart leg: no provenance (the provenance CHECK/UNIQUE allow only one row per source row).
            insert into public.transactions (
                household_id, account_id, transfer_group_id, title, notes, amount, type, transaction_date, created_by
            ) values (
                v_batch.household_id, v_counterpart, v_group, btrim(v_row ->> 'title'), v_row ->> 'notes',
                (v_row ->> 'amount')::numeric,
                case when v_row ->> 'type' = 'income' then 'expense' else 'income' end::public.transaction_type,
                v_date, v_batch.created_by
            );
        end if;
        v_count := v_count + 1;
    end loop;

    update public.transaction_import_batches
       set status = 'completed', imported_rows = v_count, skipped_rows = greatest(0, total_rows - v_count), completed_at = now(),
           mapping = case when jsonb_array_length(v_paired) > 0
                          then coalesce(mapping, '{}'::jsonb) || jsonb_build_object('paired_transactions', v_paired)
                          else mapping end
     where id = p_batch_id;
    return v_count;
end;
$$;

-- ----------------------------------------------------------------- undo: un-pair instead of deleting what existed before

create or replace function public.rollback_import_batch(p_batch_id uuid)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
    v_batch public.transaction_import_batches%rowtype;
    v_paired uuid[];
    v_ids uuid[];
    v_deleted int;
begin
    select * into v_batch from public.transaction_import_batches where id = p_batch_id for update;
    if not found then raise exception 'import_batch_not_found'; end if;
    if v_batch.status <> 'completed' then raise exception 'import_batch_not_completed'; end if;

    -- Rows that existed before the import and were paired as the other leg: restored, not deleted.
    select coalesce(array_agg((p ->> 'id')::uuid), '{}') into v_paired
      from jsonb_array_elements(coalesce(v_batch.mapping -> 'paired_transactions', '[]'::jsonb)) p;

    -- Lock the imported rows and their counterpart legs before checking them, so nothing
    -- (an edit, a tag, a reimbursement) can attach between the checks and the delete.
    perform 1
       from public.transactions t
      where t.import_batch_id = p_batch_id
         or (t.import_batch_id is null and t.transfer_group_id in (
                select s.transfer_group_id from public.transactions s
                 where s.import_batch_id = p_batch_id and s.transfer_group_id is not null))
        for update;
    select array_agg(t.id) into v_ids
      from public.transactions t
     where (t.import_batch_id = p_batch_id
        or (t.import_batch_id is null and t.transfer_group_id in (
               select s.transfer_group_id from public.transactions s
                where s.import_batch_id = p_batch_id and s.transfer_group_id is not null)))
       and not t.id = any(v_paired);
    v_ids := coalesce(v_ids, '{}');

    -- Refuse rather than silently delete the user's later work (most references cascade).
    if exists (select 1 from public.transactions where (id = any(v_ids) or id = any(v_paired)) and updated_at > v_batch.completed_at)
       or exists (select 1 from public.replenishment_allocations
                   where inbound_leg_id = any(v_ids) or expense_id = any(v_ids) or inbound_leg_id = any(v_paired))
       or exists (select 1 from public.transfer_routings
                   where inbound_leg_id = any(v_ids) or outbound_leg_id = any(v_ids)
                      or inbound_leg_id = any(v_paired) or outbound_leg_id = any(v_paired))
       or exists (select 1 from public.transaction_reimbursements where transaction_id = any(v_ids))
       or exists (select 1 from public.transaction_allocations where transaction_id = any(v_ids))
       or exists (select 1 from public.transaction_splits where transaction_id = any(v_ids))
       or exists (select 1 from public.transaction_tag_assignments where transaction_id = any(v_ids))
       or exists (select 1 from public.attachments where transaction_id = any(v_ids))
       or exists (select 1 from public.planned_item_matches where transaction_id = any(v_ids))
       or exists (select 1 from public.recurring_expense_matches where transaction_id = any(v_ids)) then
        raise exception 'import_batch_modified';
    end if;

    delete from public.transactions where id = any(v_ids);
    get diagnostics v_deleted = row_count;
    update public.transactions t
       set transfer_group_id = null, category_id = (p ->> 'category_id')::uuid
      from jsonb_array_elements(coalesce(v_batch.mapping -> 'paired_transactions', '[]'::jsonb)) p
     where t.id = (p ->> 'id')::uuid;
    update public.transaction_import_batches set status = 'rolled_back', rolled_back_at = now() where id = p_batch_id;
    return v_deleted;
end;
$$;

-- ----------------------------------------------------------------- Activity: pair and un-pair existing rows

create or replace function public.pair_as_transfer(
  p_transaction_id uuid,
  p_counterpart_id uuid default null,
  p_counterpart_account_id uuid default null
) returns uuid
  language plpgsql
  security invoker
  set search_path to ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_tx public.transactions%rowtype;
  v_other public.transactions%rowtype;
  v_group uuid := gen_random_uuid();
begin
  if (p_counterpart_id is null) = (p_counterpart_account_id is null) then
    raise exception 'invalid_counterpart';
  end if;

  perform 1 from public.transactions t
   where t.id in (p_transaction_id, p_counterpart_id) order by t.id for update;
  select * into v_tx from public.transactions where id = p_transaction_id;
  if not found or v_user is null or not public.is_household_member(v_tx.household_id, v_user) then
    raise exception 'not_authorized';
  end if;
  if public.transfer_pair_problem(v_tx.id) is not null then
    raise exception '%', public.transfer_pair_problem(v_tx.id);
  end if;

  if p_counterpart_id is not null then
    select * into v_other from public.transactions where id = p_counterpart_id;
    if not found or v_other.household_id <> v_tx.household_id or v_other.account_id = v_tx.account_id
       or v_other.type = v_tx.type or v_other.amount <> v_tx.amount then
      raise exception 'invalid_counterpart';
    end if;
    if public.transfer_pair_problem(v_other.id) is not null then
      raise exception '%', public.transfer_pair_problem(v_other.id);
    end if;
    update public.transactions set transfer_group_id = v_group, category_id = null where id in (v_tx.id, v_other.id);
  else
    if p_counterpart_account_id = v_tx.account_id
       or not exists (select 1 from public.accounts a
                       where a.id = p_counterpart_account_id and a.household_id = v_tx.household_id and not a.is_archived) then
      raise exception 'invalid_counterpart';
    end if;
    update public.transactions set transfer_group_id = v_group, category_id = null where id = v_tx.id;
    insert into public.transactions (household_id, account_id, transfer_group_id, title, notes, amount, type, transaction_date, created_by)
    values (v_tx.household_id, p_counterpart_account_id, v_group, v_tx.title, v_tx.notes, v_tx.amount,
            case when v_tx.type = 'income' then 'expense' else 'income' end::public.transaction_type,
            v_tx.transaction_date, v_user);
  end if;
  return v_group;
end;
$$;

comment on function public.pair_as_transfer(uuid, uuid, uuid) is
'Turns a plain income/expense into a transfer leg: paired with an existing opposite row of the same amount on another account (p_counterpart_id), or with a new leg created on p_counterpart_account_id. Categories are cleared (transfers carry none of income/expense type). Errors: invalid_counterpart, not_authorized, already_transfer, split_transaction, reimbursement_income, has_reimbursements, replenishment_links_exist.';

create or replace function public.unpair_transfer(p_transfer_group_id uuid)
returns void
  language plpgsql
  security invoker
  set search_path to ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_household uuid;
  v_ids uuid[];
begin
  perform 1 from public.transactions t where t.transfer_group_id = p_transfer_group_id order by t.id for update;
  select min(t.household_id::text)::uuid, array_agg(t.id) into v_household, v_ids
    from public.transactions t where t.transfer_group_id = p_transfer_group_id;
  if v_household is null or v_user is null or not public.is_household_member(v_household, v_user) then
    raise exception 'not_authorized';
  end if;
  if exists (select 1 from public.replenishment_allocations a where a.inbound_leg_id = any(v_ids))
     or exists (select 1 from public.transfer_routings r where r.inbound_leg_id = any(v_ids) or r.outbound_leg_id = any(v_ids)) then
    raise exception 'replenishment_links_exist';
  end if;
  update public.transactions set transfer_group_id = null, category_id = null where id = any(v_ids);
end;
$$;

comment on function public.unpair_transfer(uuid) is
'Splits a transfer back into a plain expense and a plain income (uncategorised). Refused while replenishment links use it.';

revoke all on function public.pair_as_transfer(uuid, uuid, uuid) from public, anon;
grant execute on function public.pair_as_transfer(uuid, uuid, uuid) to authenticated;
revoke all on function public.unpair_transfer(uuid) from public, anon;
grant execute on function public.unpair_transfer(uuid) to authenticated;
