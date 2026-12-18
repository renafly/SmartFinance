-- create_transfer authorization fix.
--
-- All three overloads are SECURITY DEFINER and executable by `authenticated`, but
-- checked neither the caller nor household membership: any signed-in user could
-- insert transfer legs into another household (with a forged created_by), because
-- transactions.account_id has no household-scoped FK.
--
-- Now the 12-argument overload (the one the app calls) requires:
--   * an authenticated caller who is a member of p_household_id;
--   * both accounts, and any category / budget run / budget rule, in that household.
-- created_by is always the caller; p_created_by is kept for signature compatibility
-- and ignored. The 8- and 9-argument overloads delegate to it, so every path is guarded
-- (in practice they can't be called on their own: an 8- or 9-argument call is ambiguous
-- with the defaulted 12-argument overload, "function is not unique").
-- Grants are unchanged (CREATE OR REPLACE keeps them).

create or replace function public.create_transfer(
  p_household_id uuid,
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_title text,
  p_notes text,
  p_transaction_date timestamp with time zone,
  p_created_by uuid,
  p_category_id uuid default null::uuid,
  p_monthly_budget_run_id uuid default null::uuid,
  p_generated_by_rule_id uuid default null::uuid,
  p_budget_section public.monthly_budget_section default null::public.monthly_budget_section
) returns uuid
  language plpgsql security definer
  set search_path to ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_transfer_group_id uuid := gen_random_uuid();
  v_category_type public.category_type;
begin
  if v_user_id is null or not public.is_household_member(p_household_id, v_user_id) then
    raise exception 'Not authorized for this household';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Transfer amount must be greater than zero';
  end if;

  if p_from_account_id = p_to_account_id then
    raise exception 'Source and destination accounts must be different';
  end if;

  if (select count(*) from public.accounts a
       where a.id in (p_from_account_id, p_to_account_id)
         and a.household_id = p_household_id) <> 2 then
    raise exception 'Transfer accounts are invalid for this household';
  end if;

  if p_category_id is not null then
    select c.type into v_category_type
      from public.categories c
     where c.id = p_category_id
       and c.household_id = p_household_id;

    if v_category_type is null then
      raise exception 'Transfer category is invalid for this household';
    end if;

    if v_category_type <> 'account' then
      raise exception 'Transfer category must be of type account';
    end if;
  end if;

  if p_monthly_budget_run_id is not null and not exists (
    select 1 from public.monthly_budget_runs r
     where r.id = p_monthly_budget_run_id and r.household_id = p_household_id
  ) then
    raise exception 'Monthly budget run is invalid for this household';
  end if;

  if p_generated_by_rule_id is not null and not exists (
    select 1 from public.budget_rules br
      join public.budget_configs bc on bc.id = br.budget_config_id
     where br.id = p_generated_by_rule_id and bc.household_id = p_household_id
  ) then
    raise exception 'Budget rule is invalid for this household';
  end if;

  insert into public.transactions (
    household_id, account_id, category_id, transfer_group_id,
    monthly_budget_run_id, generated_by_rule_id, budget_section,
    title, notes, amount, type, transaction_date, created_by
  )
  values (
    p_household_id, p_from_account_id, p_category_id, v_transfer_group_id,
    p_monthly_budget_run_id, p_generated_by_rule_id, p_budget_section,
    p_title, p_notes, p_amount, 'expense', p_transaction_date, v_user_id
  );

  insert into public.transactions (
    household_id, account_id, category_id, transfer_group_id,
    monthly_budget_run_id, generated_by_rule_id, budget_section,
    title, notes, amount, type, transaction_date, created_by
  )
  values (
    p_household_id, p_to_account_id, p_category_id, v_transfer_group_id,
    p_monthly_budget_run_id, p_generated_by_rule_id, p_budget_section,
    p_title, p_notes, p_amount, 'income', p_transaction_date, v_user_id
  );

  return v_transfer_group_id;
end;
$$;

create or replace function public.create_transfer(
  p_household_id uuid,
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_title text,
  p_notes text,
  p_transaction_date timestamp with time zone,
  p_created_by uuid,
  p_category_id uuid default null::uuid
) returns uuid
  language plpgsql security definer
  set search_path to ''
as $$
begin
  return public.create_transfer(
    p_household_id, p_from_account_id, p_to_account_id, p_amount, p_title, p_notes,
    p_transaction_date, p_created_by, p_category_id,
    null::uuid, null::uuid, null::public.monthly_budget_section
  );
end;
$$;

create or replace function public.create_transfer(
  p_household_id uuid,
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_title text,
  p_notes text,
  p_transaction_date timestamp with time zone,
  p_created_by uuid
) returns uuid
  language plpgsql security definer
  set search_path to ''
as $$
begin
  return public.create_transfer(
    p_household_id, p_from_account_id, p_to_account_id, p_amount, p_title, p_notes,
    p_transaction_date, p_created_by, null::uuid,
    null::uuid, null::uuid, null::public.monthly_budget_section
  );
end;
$$;
