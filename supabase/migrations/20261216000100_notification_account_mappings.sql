-- ============================================================
-- Automatic tracking: which account each bank app (and account digits) belongs to.
-- ============================================================
-- One row per person, household, bank app and (optionally) the last 4 digits of the account
-- or card shown in the bank's notification. account_ref = '' means "the whole bank app".
-- Private to the person who set it (it describes their phone's bank apps), and only ever
-- pointing to one of their own or a shared, active account of that household -- enforced here,
-- not only in the app. Full account numbers can never be stored: account_ref is '' or 4 digits.

create table public.notification_account_mappings (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households(id) on delete cascade,
    profile_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
    package_name text not null,
    account_ref text not null default '',
    account_id uuid not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint notification_account_mappings_package_length check (char_length(package_name) between 1 and 255),
    constraint notification_account_mappings_account_ref check (account_ref = '' or account_ref ~ '^[0-9]{4}$'),
    constraint notification_account_mappings_account_household_fkey
        foreign key (account_id, household_id) references public.accounts(id, household_id) on delete cascade,
    constraint notification_account_mappings_key unique (household_id, profile_id, package_name, account_ref)
);

comment on table public.notification_account_mappings is
  'Automatic tracking (bank notification capture): bank app package (+ last 4 account digits, or '''' for the whole app) -> account, per person and household. Private to profile_id; account must be shared or owned by profile_id and not archived (RLS).';

create index idx_notification_account_mappings_account on public.notification_account_mappings (account_id, household_id);

create trigger set_notification_account_mappings_updated_at
before update on public.notification_account_mappings
for each row execute function public.update_updated_at();

alter table public.notification_account_mappings enable row level security;

create policy "Owners can view their notification account mappings"
on public.notification_account_mappings for select to authenticated
using (profile_id = (select auth.uid()) and public.is_household_member(household_id, (select auth.uid())));

create policy "Owners can delete their notification account mappings"
on public.notification_account_mappings for delete to authenticated
using (profile_id = (select auth.uid()) and public.is_household_member(household_id, (select auth.uid())));

create policy "Owners can create notification account mappings to their or shared accounts"
on public.notification_account_mappings for insert to authenticated
with check (
    profile_id = (select auth.uid())
    and public.is_household_member(household_id, (select auth.uid()))
    and exists (
        select 1 from public.accounts a
         where a.id = notification_account_mappings.account_id
           and a.household_id = notification_account_mappings.household_id
           and not a.is_archived
           and (a.owner_profile_id is null or a.owner_profile_id = (select auth.uid()))
    )
);

create policy "Owners can update notification account mappings to their or shared accounts"
on public.notification_account_mappings for update to authenticated
using (profile_id = (select auth.uid()) and public.is_household_member(household_id, (select auth.uid())))
with check (
    profile_id = (select auth.uid())
    and public.is_household_member(household_id, (select auth.uid()))
    and exists (
        select 1 from public.accounts a
         where a.id = notification_account_mappings.account_id
           and a.household_id = notification_account_mappings.household_id
           and not a.is_archived
           and (a.owner_profile_id is null or a.owner_profile_id = (select auth.uid()))
    )
);

grant select, insert, update, delete on public.notification_account_mappings to authenticated;
