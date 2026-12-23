-- Automatic tracking: any household member may review a captured payment once it has an account,
-- shared or personal. Before, payments on a personal account stayed private to whoever captured them.
-- Payments without an account yet are still visible only to the member who captured them.

create or replace function public.can_act_on_transaction_candidate(p_household_id uuid, p_created_by uuid, p_account_id uuid)
returns boolean
language sql stable
set search_path to 'public', 'pg_temp'
as $$
    select public.is_household_member(p_household_id, (select auth.uid()))
       and (p_created_by = (select auth.uid()) or p_account_id is not null);
$$;

-- What was captured is a fact: only review fields (status, account, category, tags, batch) may change,
-- and only the member who captured a payment chooses its account (one of their own or a shared one).
create or replace function public.transaction_candidates_guard_update()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
begin
    if (new.household_id, new.created_by, new.capture_id, new.source, new.parser_id, new.parser_version, new.package_name,
        new.account_ref, new.kind, new.generic_title, new.type, new.amount, new.currency, new.title, new.occurred_on, new.posted_at)
       is distinct from
       (old.household_id, old.created_by, old.capture_id, old.source, old.parser_id, old.parser_version, old.package_name,
        old.account_ref, old.kind, old.generic_title, old.type, old.amount, old.currency, old.title, old.occurred_on, old.posted_at) then
        raise exception 'Only the review fields of a transaction candidate can change.' using errcode = '42501';
    end if;
    if new.account_id is not null and new.account_id is distinct from old.account_id
       and (new.created_by = (select auth.uid()) and public.is_usable_capture_account(new.household_id, new.account_id)) is not true then
        raise exception 'Only the member who captured a payment can choose its account.' using errcode = '42501';
    end if;
    return new;
end;
$$;

-- The account rule moved to the trigger: a policy cannot tell a changed account from an unchanged one,
-- so it would refuse every review of a payment on another member's account.
drop policy "Members can review the transaction candidates they may act on" on public.transaction_candidates;
create policy "Members can review the transaction candidates they may act on"
on public.transaction_candidates for update to authenticated
using (public.can_act_on_transaction_candidate(household_id, created_by, account_id))
with check (public.can_act_on_transaction_candidate(household_id, created_by, account_id));

comment on table public.transaction_candidates is
  'Automatic tracking: parsed bank-notification movements waiting for review (never raw notification text). Visible to the member who captured them, and to every household member once mapped to an account. Confirmed through import_statement_batch; purged after 30 days.';
