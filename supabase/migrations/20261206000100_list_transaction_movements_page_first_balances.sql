-- perf(transactions): compute running balances only for the returned page.
--
-- list_transaction_movements used to evaluate balance_after_transaction()
-- (and account_running_balance() per split allocation) for EVERY movement in
-- the household before sorting and applying LIMIT/OFFSET. Each of those calls
-- scans the account's whole ledger under RLS, so a 25-row page cost
-- O(household rows x account rows) RLS checks and grew quadratically with
-- history. Balances and the allocations JSON never take part in filtering or
-- ordering, so this version filters/sorts/paginates first and computes them
-- for the page rows only. Signature, columns, filters and ordering are
-- unchanged.

CREATE OR REPLACE FUNCTION public.list_transaction_movements(p_household_id uuid, p_kind text DEFAULT NULL::text, p_account_id uuid DEFAULT NULL::uuid, p_source_account_id uuid DEFAULT NULL::uuid, p_destination_account_id uuid DEFAULT NULL::uuid, p_category_id uuid DEFAULT NULL::uuid, p_uncategorized boolean DEFAULT false, p_created_by uuid DEFAULT NULL::uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_sort text DEFAULT 'newest'::text, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0, p_exclude_transfers boolean DEFAULT false, p_search text DEFAULT NULL::text, p_min_amount numeric DEFAULT NULL::numeric, p_max_amount numeric DEFAULT NULL::numeric, p_account_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(movement_id uuid, movement_kind text, household_id uuid, transaction_id uuid, transfer_group_id uuid, source_transaction_id uuid, destination_transaction_id uuid, account_id uuid, source_account_id uuid, destination_account_id uuid, category_id uuid, created_by uuid, title text, notes text, merchant_name text, amount numeric, balance_after_transaction numeric, destination_balance_after_transaction numeric, is_split boolean, transaction_date timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, monthly_budget_run_id uuid, generated_by_rule_id uuid, recurring_execution_id uuid, budget_section public.monthly_budget_section, account jsonb, source_account jsonb, destination_account jsonb, category jsonb, created_by_profile jsonb, allocations jsonb, original_source_type text, original_account_id uuid, original_pot_id uuid, original_account jsonb, original_pot jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with transfer_integrity as (
    select t.transfer_group_id
    from public.transactions t
    where t.household_id = p_household_id
      and t.transfer_group_id is not null
    group by t.transfer_group_id
    having count(*) = 2
      and count(*) filter (where t.type = 'expense') = 1
      and count(*) filter (where t.type = 'income') = 1
  ),
  regular as (
    select
      t.id as movement_id,
      t.type::text as movement_kind,
      t.household_id,
      t.id as transaction_id,
      t.transfer_group_id,
      null::uuid as source_transaction_id,
      null::uuid as destination_transaction_id,
      t.account_id,
      null::uuid as source_account_id,
      null::uuid as destination_account_id,
      t.category_id,
      t.created_by,
      t.title,
      t.notes,
      t.merchant_name,
      t.amount,
      t.is_split,
      t.transaction_date,
      t.created_at,
      t.updated_at,
      t.monthly_budget_run_id,
      t.generated_by_rule_id,
      t.recurring_execution_id,
      t.budget_section,
      jsonb_build_object('id', a.id, 'name', a.name, 'owner_profile_id', a.owner_profile_id) as account,
      null::jsonb as source_account,
      null::jsonb as destination_account,
      case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon) end as category,
      case when p.id is null then null else jsonb_build_object('id', p.id, 'full_name', p.full_name) end as created_by_profile,
      t.original_source_type,
      t.original_account_id,
      t.original_pot_id,
      case when oa.id is null then null else jsonb_build_object('id', oa.id, 'name', oa.name, 'owner_profile_id', oa.owner_profile_id) end as original_account,
      case when op.id is null then null else jsonb_build_object('id', op.id, 'name', op.name) end as original_pot
    from public.transactions t
    join public.accounts a on a.id = t.account_id
    left join public.categories c on c.id = t.category_id
    left join public.profiles p on p.id = t.created_by
    left join public.accounts oa on oa.id = t.original_account_id
    left join public.saving_pots op on op.id = t.original_pot_id
    where t.household_id = p_household_id
      and t.transfer_group_id is null
  ),
  transfers as (
    select
      outgoing.transfer_group_id as movement_id,
      'transfer'::text as movement_kind,
      outgoing.household_id,
      null::uuid as transaction_id,
      outgoing.transfer_group_id,
      outgoing.id as source_transaction_id,
      incoming.id as destination_transaction_id,
      null::uuid as account_id,
      outgoing.account_id as source_account_id,
      incoming.account_id as destination_account_id,
      outgoing.category_id,
      outgoing.created_by,
      outgoing.title,
      outgoing.notes,
      outgoing.merchant_name,
      outgoing.amount,
      false as is_split,
      outgoing.transaction_date,
      greatest(outgoing.created_at, incoming.created_at) as created_at,
      greatest(outgoing.updated_at, incoming.updated_at) as updated_at,
      outgoing.monthly_budget_run_id,
      outgoing.generated_by_rule_id,
      outgoing.recurring_execution_id,
      outgoing.budget_section,
      null::jsonb as account,
      jsonb_build_object('id', source.id, 'name', source.name, 'owner_profile_id', source.owner_profile_id) as source_account,
      jsonb_build_object('id', destination.id, 'name', destination.name, 'owner_profile_id', destination.owner_profile_id) as destination_account,
      case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon) end as category,
      case when p.id is null then null else jsonb_build_object('id', p.id, 'full_name', p.full_name) end as created_by_profile,
      null::text as original_source_type,
      null::uuid as original_account_id,
      null::uuid as original_pot_id,
      null::jsonb as original_account,
      null::jsonb as original_pot
    from transfer_integrity valid
    join public.transactions outgoing
      on outgoing.transfer_group_id = valid.transfer_group_id and outgoing.household_id = p_household_id and outgoing.type = 'expense'
    join public.transactions incoming
      on incoming.transfer_group_id = valid.transfer_group_id and incoming.household_id = p_household_id and incoming.type = 'income'
    join public.accounts source on source.id = outgoing.account_id
    join public.accounts destination on destination.id = incoming.account_id
    left join public.categories c on c.id = outgoing.category_id
    left join public.profiles p on p.id = outgoing.created_by
  ),
  movements as (
    select * from regular
    union all
    select * from transfers
  ),
  page as materialized (
    select m.*
    from movements m
    where (p_kind is null or m.movement_kind = p_kind)
      and (not p_exclude_transfers or m.movement_kind <> 'transfer')
      and (
        p_account_id is null
        or m.account_id = p_account_id
        or m.source_account_id = p_account_id
        or m.destination_account_id = p_account_id
        or exists (
          select 1
          from public.transaction_allocations ta
          where ta.transaction_id = m.transaction_id
            and ta.account_id = p_account_id
        )
      )
      and (
        p_account_ids is null
        or m.account_id = any(p_account_ids)
        or m.source_account_id = any(p_account_ids)
        or m.destination_account_id = any(p_account_ids)
        or exists (
          select 1
          from public.transaction_allocations ta
          where ta.transaction_id = m.transaction_id
            and ta.account_id = any(p_account_ids)
        )
      )
      and (p_source_account_id is null or m.source_account_id = p_source_account_id)
      and (p_destination_account_id is null or m.destination_account_id = p_destination_account_id)
      and (not p_uncategorized or (m.movement_kind <> 'transfer' and m.category_id is null))
      and (
        p_uncategorized
        or p_category_id is null
        or m.category_id = p_category_id
        or m.category_id in (
          select c.id
          from public.categories c
          where c.parent_id = p_category_id
            and c.household_id = p_household_id
        )
      )
      and (p_created_by is null or m.created_by = p_created_by)
      and (p_from is null or m.transaction_date::date >= p_from)
      and (p_to is null or m.transaction_date::date <= p_to)
      and (
        p_search is null
        or btrim(p_search) = ''
        or m.title ilike '%' || p_search || '%'
        or m.notes ilike '%' || p_search || '%'
        or m.merchant_name ilike '%' || p_search || '%'
      )
      and (p_min_amount is null or m.amount >= p_min_amount)
      and (p_max_amount is null or m.amount <= p_max_amount)
    order by
      case when p_sort = 'amount_asc' then m.amount end asc,
      case when p_sort = 'amount_desc' then m.amount end desc,
      case when p_sort = 'title_asc' then lower(m.title) end asc,
      case when p_sort = 'title_desc' then lower(m.title) end desc,
      case when p_sort = 'oldest' then m.transaction_date end asc,
      case when p_sort in ('amount_asc', 'amount_desc') then m.transaction_date end desc,
      case when p_sort not in ('oldest', 'amount_asc', 'amount_desc', 'title_asc', 'title_desc') then m.transaction_date end desc,
      m.created_at desc,
      m.movement_id desc
    limit greatest(1, least(coalesce(p_limit, 25), 500))
    offset greatest(0, coalesce(p_offset, 0))
  )
  select
    pg.movement_id,
    pg.movement_kind,
    pg.household_id,
    pg.transaction_id,
    pg.transfer_group_id,
    pg.source_transaction_id,
    pg.destination_transaction_id,
    pg.account_id,
    pg.source_account_id,
    pg.destination_account_id,
    pg.category_id,
    pg.created_by,
    pg.title,
    pg.notes,
    pg.merchant_name,
    pg.amount,
    public.balance_after_transaction(bt) as balance_after_transaction,
    case when dt.id is null then null else public.balance_after_transaction(dt) end as destination_balance_after_transaction,
    pg.is_split,
    pg.transaction_date,
    pg.created_at,
    pg.updated_at,
    pg.monthly_budget_run_id,
    pg.generated_by_rule_id,
    pg.recurring_execution_id,
    pg.budget_section,
    pg.account,
    pg.source_account,
    pg.destination_account,
    pg.category,
    pg.created_by_profile,
    case
      when not pg.is_split then null
      else (
        select jsonb_agg(
          jsonb_build_object(
            'id', ta.id,
            'source_type', ta.source_type,
            'account_id', ta.account_id,
            'account_name', aa.name,
            'account_owner_profile_id', aa.owner_profile_id,
            'pot_id', ta.pot_id,
            'pot_name', sp.name,
            'amount', ta.amount,
            'running_balance', case
              when ta.source_type = 'account'
              then public.account_running_balance(ta.account_id, bt.transaction_date, bt.created_at, bt.id, ta.id)
              else null
            end,
            'original_source_type', ta.original_source_type,
            'original_account_id', ta.original_account_id,
            'original_account_name', oaa.name,
            'original_pot_id', ta.original_pot_id,
            'original_pot_name', osp.name
          )
          order by ta.sort_order
        )
        from public.transaction_allocations ta
        left join public.accounts aa on aa.id = ta.account_id
        left join public.saving_pots sp on sp.id = ta.pot_id
        left join public.accounts oaa on oaa.id = ta.original_account_id
        left join public.saving_pots osp on osp.id = ta.original_pot_id
        where ta.transaction_id = pg.transaction_id
      )
    end as allocations,
    pg.original_source_type,
    pg.original_account_id,
    pg.original_pot_id,
    pg.original_account,
    pg.original_pot
  from page pg
  -- regular rows: the transaction itself; transfers: the outgoing leg.
  join public.transactions bt on bt.id = coalesce(pg.transaction_id, pg.source_transaction_id)
  left join public.transactions dt on dt.id = pg.destination_transaction_id
  order by
    case when p_sort = 'amount_asc' then pg.amount end asc,
    case when p_sort = 'amount_desc' then pg.amount end desc,
    case when p_sort = 'title_asc' then lower(pg.title) end asc,
    case when p_sort = 'title_desc' then lower(pg.title) end desc,
    case when p_sort = 'oldest' then pg.transaction_date end asc,
    case when p_sort in ('amount_asc', 'amount_desc') then pg.transaction_date end desc,
    case when p_sort not in ('oldest', 'amount_asc', 'amount_desc', 'title_asc', 'title_desc') then pg.transaction_date end desc,
    pg.created_at desc,
    pg.movement_id desc;
$function$;
