-- G5: link budget transfers automatically when an account has several incomes in the month.
-- Before, any second income (for example two salaries) turned every link into a suggestion.
-- Now the incomes are used largest first when together they cover the account's transfers.
-- When they do not, which income paid for what is a guess, so it stays a suggestion.

create or replace function public.route_monthly_budget_batch(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.monthly_budget_batches%rowtype;
  v_account_id uuid;
  v_in record;
  v_out record;
  v_in_ids uuid[];
  v_open_in numeric;
  v_open_out numeric;
  v_amount numeric;
  v_allocations jsonb;
  v_routings jsonb;
  v_new_routes int;
  v_rows int;
  v_routed int := 0;
  v_suggestions int := 0;
begin
  select * into v_batch from public.monthly_budget_batches where id = p_batch_id;
  if not found then raise exception 'batch_not_found'; end if;
  if v_batch.status <> 'active' then raise exception 'batch_not_active'; end if;
  if (select auth.uid()) is null
     or not public.is_household_member(v_batch.household_id, (select auth.uid())) then
    raise exception 'not_authorized';
  end if;

  for v_account_id, v_in_ids, v_open_in in
    select i.account_id,
           array_agg(i.id),
           sum(i.amount
             - coalesce((select sum(a.amount) from public.replenishment_allocations a where a.inbound_leg_id = i.id), 0)
             - coalesce((select sum(r.amount) from public.transfer_routings r where r.inbound_leg_id = i.id), 0))
      from public.transactions i
     where i.monthly_budget_batch_id = p_batch_id
       and i.type = 'income'
       and i.reimbursement_id is null
       and i.account_id is not null
     group by i.account_id
  loop
    select coalesce(sum(o.amount
             - coalesce((select sum(r.amount) from public.transfer_routings r where r.outbound_leg_id = o.id), 0)), 0)
      into v_open_out
      from public.transactions o
     where o.monthly_budget_batch_id = p_batch_id
       and o.type = 'expense'
       and o.transfer_group_id is not null
       and o.account_id = v_account_id;

    if cardinality(v_in_ids) = 1 or v_open_in >= v_open_out then
      for v_in in
        select i.id, i.amount
          from public.transactions i
         where i.id = any(v_in_ids)
         order by i.amount desc, i.created_at, i.id
      loop
        select coalesce(jsonb_agg(jsonb_build_object('expense_id', a.expense_id, 'amount', a.amount)), '[]'::jsonb),
               v_in.amount - coalesce(sum(a.amount), 0)
          into v_allocations, v_open_in
          from public.replenishment_allocations a
         where a.inbound_leg_id = v_in.id;
        select coalesce(jsonb_agg(jsonb_build_object('outbound_leg_id', r.outbound_leg_id, 'amount', r.amount)), '[]'::jsonb),
               v_open_in - coalesce(sum(r.amount), 0)
          into v_routings, v_open_in
          from public.transfer_routings r
         where r.inbound_leg_id = v_in.id;

        v_new_routes := 0;
        for v_out in
          select o.id,
                 o.amount - coalesce((select sum(r.amount) from public.transfer_routings r where r.outbound_leg_id = o.id), 0) as amount_left
            from public.transactions o
           where o.monthly_budget_batch_id = p_batch_id
             and o.type = 'expense'
             and o.transfer_group_id is not null
             and o.account_id = v_account_id
             and not exists (
               select 1 from public.transaction_suggestions s
                where s.household_id = v_batch.household_id
                  and s.kind = 'routing'
                  and s.suggestion_key = 'g5:' || o.id::text
                  and s.status = 'rejected'
             )
           order by o.created_at, o.id
        loop
          v_amount := least(v_open_in, v_out.amount_left);
          if v_amount > 0 then
            v_routings := v_routings || jsonb_build_object('outbound_leg_id', v_out.id, 'amount', v_amount);
            v_open_in := v_open_in - v_amount;
            v_new_routes := v_new_routes + 1;
          end if;
        end loop;

        if v_new_routes > 0 then
          -- save_replenishment_links replaces the whole set and takes each transfer once.
          select jsonb_agg(jsonb_build_object('outbound_leg_id', merged.id, 'amount', merged.amount))
            into v_routings
            from (
              select item ->> 'outbound_leg_id' as id, sum((item ->> 'amount')::numeric) as amount
                from jsonb_array_elements(v_routings) item
               group by 1
            ) merged;
          perform public.save_replenishment_links(v_in.id, v_allocations, v_routings);
          v_routed := v_routed + v_new_routes;
        end if;
      end loop;
    else
      for v_out in
        select o.id,
               o.amount - coalesce((select sum(r.amount) from public.transfer_routings r where r.outbound_leg_id = o.id), 0) as amount_left
          from public.transactions o
         where o.monthly_budget_batch_id = p_batch_id
           and o.type = 'expense'
           and o.transfer_group_id is not null
           and o.account_id = v_account_id
         order by o.created_at, o.id
      loop
        select open_in.id, open_in.amount_left
          into v_in
          from (
            select i.id, i.created_at,
                   i.amount
                     - coalesce((select sum(a.amount) from public.replenishment_allocations a where a.inbound_leg_id = i.id), 0)
                     - coalesce((select sum(r.amount) from public.transfer_routings r where r.inbound_leg_id = i.id), 0) as amount_left
              from public.transactions i
             where i.id = any(v_in_ids)
          ) open_in
         where open_in.amount_left > 0
         order by (open_in.amount_left = v_out.amount_left) desc, open_in.amount_left desc, open_in.created_at, open_in.id
         limit 1;

        if found and v_out.amount_left > 0 then
          v_amount := least(v_in.amount_left, v_out.amount_left);
          insert into public.transaction_suggestions
            (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin, created_by)
          values (
            v_batch.household_id, v_in.id, 'routing',
            'g5:' || v_out.id::text,
            jsonb_build_object('inbound_leg_id', v_in.id, 'outbound_leg_id', v_out.id, 'amount', v_amount),
            'possible', 'deterministic', (select auth.uid())
          )
          on conflict (transaction_id, kind, suggestion_key) do update
            set payload = excluded.payload
          where public.transaction_suggestions.status = 'pending';
          get diagnostics v_rows = row_count;
          v_suggestions := v_suggestions + v_rows;
        end if;
      end loop;
    end if;
  end loop;

  return jsonb_build_object('routed', v_routed, 'suggestions', v_suggestions);
end;
$$;
