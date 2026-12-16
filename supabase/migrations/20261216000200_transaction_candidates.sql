-- ============================================================
-- Automatic tracking: movements read from bank notifications, waiting for review.
-- ============================================================
-- Rows are uploaded by the phone that captured them (only parsed fields; the raw notification
-- text never leaves the phone) and become transactions only when a member confirms them through
-- the statement-import RPC. Who can see and act on a row (RLS):
--   * the member who captured it, always;
--   * any member, once it is mapped to a SHARED account of the household.
-- Rows on another member's personal account, or not mapped yet, stay private to whoever
-- captured them. Retention: purged 30 days after review, or 30 days after capture if never
-- reviewed (pg_cron, below).

create table public.transaction_candidates (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households(id) on delete cascade,
    created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
    capture_id text not null,
    source text not null default 'android_notification',
    parser_id text not null,
    parser_version integer not null,
    package_name text not null,
    account_ref text not null default '',
    account_id uuid,
    kind text,
    generic_title boolean not null default false,
    type public.transaction_type not null,
    amount numeric(14,2) not null,
    currency text not null,
    title text not null,
    occurred_on date not null,
    posted_at timestamptz not null,
    category_id uuid references public.categories(id) on delete set null,
    category_cleared boolean not null default false,
    tag_ids uuid[] not null default '{}',
    status text not null default 'pending',
    import_batch_id uuid references public.transaction_import_batches(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint transaction_candidates_capture_id_length check (char_length(capture_id) between 1 and 512),
    constraint transaction_candidates_source check (source in ('android_notification')),
    constraint transaction_candidates_parser_version check (parser_version > 0),
    constraint transaction_candidates_package_length check (char_length(package_name) between 1 and 255),
    constraint transaction_candidates_account_ref check (account_ref = '' or account_ref ~ '^[0-9]{4}$'),
    constraint transaction_candidates_kind check (kind is null or kind in ('withdrawal')),
    constraint transaction_candidates_type check (type in ('income', 'expense')),
    constraint transaction_candidates_amount check (amount > 0),
    constraint transaction_candidates_currency check (currency ~ '^[A-Z]{3}$'),
    constraint transaction_candidates_title_length check (char_length(btrim(title)) between 1 and 255),
    constraint transaction_candidates_status check (status in ('pending', 'dismissed', 'imported')),
    constraint transaction_candidates_account_household_fkey
        foreign key (account_id, household_id) references public.accounts(id, household_id) on delete set null (account_id),
    constraint transaction_candidates_capture_unique unique (household_id, created_by, capture_id)
);

comment on table public.transaction_candidates is
  'Automatic tracking: parsed bank-notification movements waiting for review (never raw notification text). Visible to the member who captured them, and to every member once mapped to a shared account. Confirmed through import_statement_batch; purged after 30 days.';

create index idx_transaction_candidates_review on public.transaction_candidates (household_id, status, posted_at desc);
create index idx_transaction_candidates_account on public.transaction_candidates (account_id, household_id) where account_id is not null;

create trigger set_transaction_candidates_updated_at
before update on public.transaction_candidates
for each row execute function public.update_updated_at();

-- What was captured is a fact: only review fields (status, account, category, tags, batch) may change.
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
    return new;
end;
$$;

create trigger transaction_candidates_guard_update
before update on public.transaction_candidates
for each row execute function public.transaction_candidates_guard_update();

-- A capture can be mapped only to one of the caller's own or a shared, active account of the household.
create or replace function public.is_usable_capture_account(p_household_id uuid, p_account_id uuid)
returns boolean
language sql stable
set search_path to 'public', 'pg_temp'
as $$
    select p_account_id is null or exists (
        select 1 from public.accounts a
         where a.id = p_account_id and a.household_id = p_household_id and not a.is_archived
           and (a.owner_profile_id is null or a.owner_profile_id = (select auth.uid()))
    );
$$;

-- Who may see and act on a candidate: its capturer, or any member once it sits on a shared account.
create or replace function public.can_act_on_transaction_candidate(p_household_id uuid, p_created_by uuid, p_account_id uuid)
returns boolean
language sql stable
set search_path to 'public', 'pg_temp'
as $$
    select public.is_household_member(p_household_id, (select auth.uid()))
       and (p_created_by = (select auth.uid())
            or exists (select 1 from public.accounts a
                        where a.id = p_account_id and a.household_id = p_household_id and a.owner_profile_id is null));
$$;

alter table public.transaction_candidates enable row level security;

create policy "Members can view the transaction candidates they may act on"
on public.transaction_candidates for select to authenticated
using (public.can_act_on_transaction_candidate(household_id, created_by, account_id));

create policy "Members can upload their own transaction candidates"
on public.transaction_candidates for insert to authenticated
with check (
    created_by = (select auth.uid())
    and public.is_household_member(household_id, (select auth.uid()))
    and public.is_usable_capture_account(household_id, account_id)
);

create policy "Members can review the transaction candidates they may act on"
on public.transaction_candidates for update to authenticated
using (public.can_act_on_transaction_candidate(household_id, created_by, account_id))
with check (
    public.can_act_on_transaction_candidate(household_id, created_by, account_id)
    and public.is_usable_capture_account(household_id, account_id)
);

create policy "Capturers can delete their own transaction candidates"
on public.transaction_candidates for delete to authenticated
using (created_by = (select auth.uid()) and public.is_household_member(household_id, (select auth.uid())));

grant select, insert, update, delete on public.transaction_candidates to authenticated;

-- ------------------------------------------------------------ retention
create or replace function public.purge_transaction_candidates_older_than(p_days integer default 30)
returns integer
language plpgsql security definer
set search_path to 'public'
as $$
declare
    v_cutoff timestamptz := now() - make_interval(days => p_days);
    v_deleted integer;
begin
    delete from public.transaction_candidates
     where (status in ('dismissed', 'imported') and updated_at < v_cutoff)
        or (status = 'pending' and posted_at < v_cutoff);
    get diagnostics v_deleted = row_count;
    return v_deleted;
end;
$$;

revoke all on function public.purge_transaction_candidates_older_than(integer) from public;
grant all on function public.purge_transaction_candidates_older_than(integer) to service_role;

select cron.schedule('purge-transaction-candidates', '41 3 * * *', $$select public.purge_transaction_candidates_older_than(30);$$);
