-- ============================================================
-- Investment valuations: what an investment account was worth on a day.
-- ============================================================
-- Balances come from transactions (money in and out); an investment's market
-- value does not, so returns ("value vs money put in") need values recorded
-- separately. One value per account per day, entered by a household member.
-- Household data like transactions: every member can read and edit it, and the
-- account must belong to the same household (composite FK). value_enc /
-- enc_version follow the E2E migration pattern (docs/e2e-encryption-plan.md).

create table public.account_valuations (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households(id) on delete cascade,
    account_id uuid not null,
    as_of date not null,
    value numeric(14,2) not null,
    value_enc bytea,
    enc_version smallint not null default 0,
    created_by uuid not null default auth.uid() references public.profiles(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint account_valuations_value_non_negative check (value >= 0),
    constraint account_valuations_account_household_fkey
        foreign key (account_id, household_id) references public.accounts(id, household_id) on delete cascade,
    constraint account_valuations_one_per_day unique (account_id, as_of)
);

comment on table public.account_valuations is
  'Market value of an (investment) account on a given day, entered by a household member. Used with net money put in to show returns. Household-shared (RLS).';
comment on column public.account_valuations.value_enc is
  'Ciphertext of value, encrypted client-side with the household data key. NULL until this household completes the E2E migration. See docs/e2e-encryption-plan.md.';

create index idx_account_valuations_household on public.account_valuations (household_id);

create trigger set_account_valuations_updated_at
before update on public.account_valuations
for each row execute function public.update_updated_at();

alter table public.account_valuations enable row level security;

create policy "Household members can view account valuations"
on public.account_valuations for select to authenticated
using (public.is_household_member(household_id, (select auth.uid())));

create policy "Household members can add account valuations"
on public.account_valuations for insert to authenticated
with check (public.is_household_member(household_id, (select auth.uid())));

create policy "Household members can update account valuations"
on public.account_valuations for update to authenticated
using (public.is_household_member(household_id, (select auth.uid())))
with check (public.is_household_member(household_id, (select auth.uid())));

create policy "Household members can delete account valuations"
on public.account_valuations for delete to authenticated
using (public.is_household_member(household_id, (select auth.uid())));

grant select, insert, update, delete on public.account_valuations to authenticated;
