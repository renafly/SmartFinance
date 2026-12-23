-- Saves the order of a household's categories in one statement, so a failure
-- can't leave it half changed. SECURITY INVOKER: the "Members can manage
-- categories" policy decides which rows the caller may touch.
create or replace function public.reorder_categories(p_household_id uuid, p_category_ids uuid[])
returns void
language sql
security invoker
set search_path to ''
as $$
    update public.categories as c
       set sort_order = o.position - 1
      from unnest(p_category_ids) with ordinality as o(id, position)
     where c.id = o.id
       and c.household_id = p_household_id
       and c.sort_order is distinct from o.position - 1;
$$;

revoke all on function public.reorder_categories(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_categories(uuid, uuid[]) to authenticated;

comment on function public.reorder_categories(uuid, uuid[]) is 'Sets sort_order of the given categories to their position in the array. Ids outside the household, or not visible to the caller, are ignored.';
