-- ============================================================
-- Atomic edit of a planned item and its destinations.
-- ============================================================
-- The app used to edit a planned item in three PostgREST requests (update
-- the item, delete every destination, insert the new set). Each request is
-- its own transaction, so the deferred check_planned_item_destinations_deferred
-- trigger ran right after the delete -- with no destinations left -- and a
-- custom_amount item (e.g. one movement split across several accounts)
-- could never be edited: "Destination amounts (0.00) must sum exactly to
-- the planned item amount". Worse, the item update had already committed,
-- leaving the item's amount out of step with its destinations.
--
-- This function does all of it in one transaction, so the deferred check
-- sees only the final state. Destinations are synced in place by
-- destination account (unique per item) instead of delete-and-reinsert, so
-- rows that stay keep their id and the planned_item_occurrence_destinations
-- that point at them stay valid.
--
-- security invoker: the caller's RLS policies on planned_items and
-- planned_item_destinations apply exactly as they did to the old requests.
-- Only the editable columns below are taken from p_item; id, household_id,
-- created_by, versions and timestamps stay owned by the table and triggers.

create or replace function public.update_planned_item_with_destinations(
    p_item_id uuid,
    p_item jsonb,
    p_destinations jsonb default null
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
    v_merged public.planned_items%rowtype;
    v_found boolean;
begin
    select (jsonb_populate_record(t, p_item)).*
        into v_merged
        from public.planned_items t
        where t.id = p_item_id
        for update;
    v_found := found;
    if not v_found then
        raise exception 'Planned item % not found', p_item_id using errcode = 'P0002';
    end if;

    update public.planned_items set
        name = v_merged.name,
        direction = v_merged.direction,
        amount = v_merged.amount,
        source_account_id = v_merged.source_account_id,
        category_id = v_merged.category_id,
        owner_member_id = v_merged.owner_member_id,
        is_estimate = v_merged.is_estimate,
        allocation_mode = v_merged.allocation_mode,
        recurrence_type = v_merged.recurrence_type,
        recurrence_months = v_merged.recurrence_months,
        recurrence_interval_months = v_merged.recurrence_interval_months,
        one_time_month = v_merged.one_time_month,
        start_month = v_merged.start_month,
        end_month = v_merged.end_month,
        is_active = v_merged.is_active,
        notes = v_merged.notes
    where id = p_item_id;

    -- null = leave the destination set untouched (e.g. a rename).
    if p_destinations is null then
        return;
    end if;

    -- Drop destinations whose account is no longer in the set.
    delete from public.planned_item_destinations d
    where d.planned_item_id = p_item_id
      and d.destination_account_id not in (
          select (e->>'destination_account_id')::uuid
          from jsonb_array_elements(p_destinations) e
      );

    -- Update the ones that stay (keeping their id), insert the new ones.
    insert into public.planned_item_destinations (
        planned_item_id, destination_account_id, amount, percent, category_id, sort_order
    )
    select
        p_item_id,
        (e->>'destination_account_id')::uuid,
        (e->>'amount')::numeric,
        (e->>'percent')::numeric,
        (e->>'category_id')::uuid,
        coalesce((e->>'sort_order')::smallint, 0)
    from jsonb_array_elements(p_destinations) e
    on conflict (planned_item_id, destination_account_id) do update set
        amount = excluded.amount,
        percent = excluded.percent,
        category_id = excluded.category_id,
        sort_order = excluded.sort_order;
end;
$$;

revoke all on function public.update_planned_item_with_destinations(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.update_planned_item_with_destinations(uuid, jsonb, jsonb) to authenticated;
