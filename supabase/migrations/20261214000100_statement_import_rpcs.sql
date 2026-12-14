-- Bank statement import: atomic import of a confirmed preview, and a safe undo.
-- Both are SECURITY INVOKER so RLS keeps every read and write inside the caller's household.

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
        v_group := case when (v_row ->> 'investment')::boolean then gen_random_uuid() end;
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
        if v_group is not null then
            -- Counterpart leg: no provenance (the provenance CHECK/UNIQUE allow only one row per source row).
            insert into public.transactions (
                household_id, account_id, transfer_group_id, title, notes, amount, type, transaction_date, created_by
            ) values (
                v_batch.household_id, p_investment_account_id, v_group, btrim(v_row ->> 'title'), v_row ->> 'notes',
                (v_row ->> 'amount')::numeric,
                case when v_row ->> 'type' = 'income' then 'expense' else 'income' end::public.transaction_type,
                v_date, v_batch.created_by
            );
        end if;
        v_count := v_count + 1;
    end loop;

    update public.transaction_import_batches
       set status = 'completed', imported_rows = v_count, skipped_rows = greatest(0, total_rows - v_count), completed_at = now()
     where id = p_batch_id;
    return v_count;
end;
$$;

comment on function public.import_statement_batch(uuid, jsonb, uuid) is
'Imports the selected rows of a statement preview into the batch account in one transaction. ETF rows (investment = true) become transfer pairs with p_investment_account_id; only the statement-account leg carries import provenance. Idempotent: a completed batch returns its count, and fingerprints already on the account raise already_imported. Every row is validated (NULL-safe) before anything is written.';

create or replace function public.rollback_import_batch(p_batch_id uuid)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
    v_batch public.transaction_import_batches%rowtype;
    v_ids uuid[];
    v_deleted int;
begin
    select * into v_batch from public.transaction_import_batches where id = p_batch_id for update;
    if not found then raise exception 'import_batch_not_found'; end if;
    if v_batch.status <> 'completed' then raise exception 'import_batch_not_completed'; end if;

    -- Lock the imported rows and their ETF counterpart legs before checking them, so nothing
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
     where t.import_batch_id = p_batch_id
        or (t.import_batch_id is null and t.transfer_group_id in (
               select s.transfer_group_id from public.transactions s
                where s.import_batch_id = p_batch_id and s.transfer_group_id is not null));
    v_ids := coalesce(v_ids, '{}');

    -- Refuse rather than silently delete the user's later work (most references cascade).
    if exists (select 1 from public.transactions where id = any(v_ids) and updated_at > v_batch.completed_at)
       or exists (select 1 from public.replenishment_run_transactions where transaction_id = any(v_ids))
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
    update public.transaction_import_batches set status = 'rolled_back', rolled_back_at = now() where id = p_batch_id;
    return v_deleted;
end;
$$;

comment on function public.rollback_import_batch(uuid) is
'Undoes a completed statement import: deletes its rows and their ETF counterpart legs in one transaction. Refuses with import_batch_modified if any of them changed after the import or is referenced by tags, reimbursements, allocations, splits, attachments, matches or a replenishment.';

revoke all on function public.import_statement_batch(uuid, jsonb, uuid) from public, anon;
grant execute on function public.import_statement_batch(uuid, jsonb, uuid) to authenticated;
revoke all on function public.rollback_import_batch(uuid) from public, anon;
grant execute on function public.rollback_import_batch(uuid) to authenticated;
