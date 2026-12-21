-- Remaining transaction-intelligence work: M6 income routing, AI settings,
-- original bank text, routing suggestions, and Monthly Budget auto-routing.

-- Forward fixes for tenant integrity and existing import/pairing policies.
drop policy if exists "Members can create account reconciliations" on public.account_reconciliations;
create policy "Members can create account reconciliations"
  on public.account_reconciliations
  for insert to authenticated
  with check (
    public.is_household_member(household_id, (select auth.uid()))
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.accounts a
       where a.id = account_id
         and a.household_id = account_reconciliations.household_id
    )
  );

drop policy if exists "Members can create transaction import batches" on public.transaction_import_batches;
create policy "Members can create transaction import batches"
  on public.transaction_import_batches
  for insert to authenticated
  with check (
    public.is_household_member(household_id, (select auth.uid()))
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.accounts a
       where a.id = account_id
         and a.household_id = transaction_import_batches.household_id
    )
  );

drop policy if exists "Members can update transaction import batches" on public.transaction_import_batches;
create policy "Members can update transaction import batches"
  on public.transaction_import_batches
  for update to authenticated
  using (public.is_household_member(household_id, (select auth.uid())))
  with check (
    public.is_household_member(household_id, (select auth.uid()))
    and exists (
      select 1 from public.accounts a
       where a.id = account_id
         and a.household_id = transaction_import_batches.household_id
    )
  );

-- Existing transfer pairing accepts only counterparts in a ±3-day window.
create or replace function public.pair_as_transfer(
  p_transaction_id uuid,
  p_counterpart_id uuid default null,
  p_counterpart_account_id uuid default null
) returns uuid
  language plpgsql
  security invoker
  set search_path to ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_tx public.transactions%rowtype;
  v_other public.transactions%rowtype;
  v_group uuid := gen_random_uuid();
begin
  if (p_counterpart_id is null) = (p_counterpart_account_id is null) then
    raise exception 'invalid_counterpart';
  end if;
  perform 1 from public.transactions t
   where t.id in (p_transaction_id, p_counterpart_id)
   order by t.id for update;
  select * into v_tx from public.transactions where id = p_transaction_id;
  if not found or v_user is null or not public.is_household_member(v_tx.household_id, v_user) then
    raise exception 'not_authorized';
  end if;
  if public.transfer_pair_problem(v_tx.id) is not null then
    raise exception '%', public.transfer_pair_problem(v_tx.id);
  end if;
  if p_counterpart_id is not null then
    select * into v_other from public.transactions where id = p_counterpart_id;
    if not found or v_other.household_id <> v_tx.household_id
       or v_other.account_id = v_tx.account_id
       or v_other.type = v_tx.type
       or v_other.amount <> v_tx.amount
       or abs(v_other.transaction_date::date - v_tx.transaction_date::date) > 3 then
      raise exception 'invalid_counterpart';
    end if;
    if public.transfer_pair_problem(v_other.id) is not null then
      raise exception '%', public.transfer_pair_problem(v_other.id);
    end if;
    update public.transactions
       set transfer_group_id = v_group, category_id = null
     where id in (v_tx.id, v_other.id);
  else
    if p_counterpart_account_id = v_tx.account_id
       or not exists (
         select 1 from public.accounts a
          where a.id = p_counterpart_account_id
            and a.household_id = v_tx.household_id
            and not a.is_archived
       ) then
      raise exception 'invalid_counterpart';
    end if;
    update public.transactions
       set transfer_group_id = v_group, category_id = null
     where id = v_tx.id;
    insert into public.transactions (
      household_id, account_id, transfer_group_id, title, notes, amount,
      type, transaction_date, created_by
    ) values (
      v_tx.household_id, p_counterpart_account_id, v_group, v_tx.title, v_tx.notes,
      v_tx.amount,
      (case when v_tx.type = 'income' then 'expense' else 'income' end)::public.transaction_type,
      v_tx.transaction_date, v_user
    );
  end if;
  return v_group;
end;
$$;
revoke all on function public.pair_as_transfer(uuid, uuid, uuid) from public, anon;
grant execute on function public.pair_as_transfer(uuid, uuid, uuid) to authenticated;

create or replace function public.guard_replenishment_links()
  returns trigger
  language plpgsql
  set search_path to ''
as $$
declare
  v_id uuid;
begin
  if tg_table_name = 'transactions' then
    if new.amount < old.amount
       or new.account_id is distinct from old.account_id
       or new.type is distinct from old.type
       or new.transfer_group_id is distinct from old.transfer_group_id
       or new.is_split is distinct from old.is_split
       or new.reimbursement_id is distinct from old.reimbursement_id
       or new.household_id is distinct from old.household_id then
      if exists (
        select 1 from public.replenishment_allocations a
         where a.expense_id = old.id or a.inbound_leg_id = old.id
      ) or exists (
        select 1 from public.transfer_routings r
         where r.inbound_leg_id = old.id or r.outbound_leg_id = old.id
      ) then
        raise exception 'replenishment_links_exist';
      end if;
    end if;
    return new;
  end if;
  v_id := case when tg_op = 'DELETE' then old.transaction_id else new.transaction_id end;
  if exists (
    select 1 from public.replenishment_allocations a where a.expense_id = v_id
  ) and exists (
    select 1 from public.transactions t where t.id = v_id
  ) then
    raise exception 'replenishment_links_exist';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

alter table public.transactions add column if not exists bank_description text;

alter table public.transaction_suggestions
  drop constraint if exists transaction_suggestions_kind_check;
alter table public.transaction_suggestions
  add constraint transaction_suggestions_kind_check
  check (kind in ('replenishment', 'routing', 'category', 'merchant', 'description', 'transfer_pair', 'type'));

alter table public.transaction_suggestions
  add column if not exists candidate_id uuid;

alter table public.transaction_suggestions
  alter column transaction_id drop not null;

alter table public.transaction_suggestions
  add constraint transaction_suggestions_source_xor_check
  check ((transaction_id is null) <> (candidate_id is null));

create unique index transaction_candidates_id_household_unique
  on public.transaction_candidates (id, household_id);

alter table public.transaction_suggestions
  drop constraint if exists transaction_suggestions_candidate_fkey;
alter table public.transaction_suggestions
  add constraint transaction_suggestions_candidate_fkey
  foreign key (candidate_id, household_id)
  references public.transaction_candidates (id, household_id)
  on delete cascade;

create unique index transaction_suggestions_candidate_unique
  on public.transaction_suggestions (candidate_id, kind, suggestion_key)
  where candidate_id is not null;

alter table public.transaction_suggestions
  drop constraint if exists transaction_suggestions_ai_check;
alter table public.transaction_suggestions
  add constraint transaction_suggestions_ai_check
  check ((origin = 'ai') = (model is not null and prompt_version is not null));

create or replace function public.can_view_transaction_suggestion(
  p_household_id uuid,
  p_candidate_id uuid
) returns boolean
language sql
stable
security invoker
set search_path to ''
as $$
  select public.is_household_member(p_household_id, (select auth.uid()))
     and (
       p_candidate_id is null
       or exists (
         select 1
           from public.transaction_candidates c
          where c.id = p_candidate_id
            and c.household_id = p_household_id
            and public.can_act_on_transaction_candidate(c.household_id, c.created_by, c.account_id)
       )
     );
$$;
revoke all on function public.can_view_transaction_suggestion(uuid, uuid) from public, anon;
grant execute on function public.can_view_transaction_suggestion(uuid, uuid) to authenticated;

create or replace function public.guard_transaction_suggestion_write()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  v_is_service boolean := coalesce(auth.role(), '') = 'service_role';
  v_is_internal boolean := current_user in ('postgres', 'supabase_admin');
begin
  if tg_op = 'DELETE' then
    return old;
  end if;

  if tg_op = 'INSERT' then
    if v_is_service or v_is_internal then
      if new.origin = 'ai' and (new.model is null or new.prompt_version is null or new.prompt_version <= 0) then
        raise exception 'invalid_ai_provenance';
      end if;
      return new;
    end if;

    if auth.uid() is null
       or new.created_by is distinct from auth.uid()
       or new.origin not in ('rule', 'history', 'deterministic')
       or new.status <> 'pending'
       or new.decided_by is not null
       or new.decided_at is not null
       or new.model is not null
       or new.prompt_version is not null then
      raise exception 'invalid_suggestion_write' using errcode = '42501';
    end if;
    return new;
  end if;

  if v_is_service or v_is_internal then
    return new;
  end if;

  if auth.uid() is null
     or (new.id, new.household_id, new.transaction_id, new.candidate_id, new.kind,
         new.suggestion_key, new.payload, new.confidence, new.origin, new.model,
         new.prompt_version, new.created_by, new.created_at)
        is distinct from
        (old.id, old.household_id, old.transaction_id, old.candidate_id, old.kind,
         old.suggestion_key, old.payload, old.confidence, old.origin, old.model,
         old.prompt_version, old.created_by, old.created_at)
     or old.status <> 'pending'
     or new.status not in ('accepted', 'rejected')
     or new.decided_by is distinct from auth.uid()
     or new.decided_at is null then
    raise exception 'invalid_suggestion_decision' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists transaction_suggestions_guard_write on public.transaction_suggestions;
create trigger transaction_suggestions_guard_write
  before insert or update or delete on public.transaction_suggestions
  for each row execute function public.guard_transaction_suggestion_write();

drop policy if exists "Members can manage transaction suggestions" on public.transaction_suggestions;
drop policy if exists "Members view transaction suggestions" on public.transaction_suggestions;
drop policy if exists "Members create deterministic suggestions" on public.transaction_suggestions;
drop policy if exists "Members decide suggestions" on public.transaction_suggestions;
drop policy if exists "Members delete suggestions" on public.transaction_suggestions;
create policy "Members view transaction suggestions"
  on public.transaction_suggestions
  for select
  using (public.can_view_transaction_suggestion(household_id, candidate_id));
create policy "Members create deterministic suggestions"
  on public.transaction_suggestions
  for insert
  with check (
    public.can_view_transaction_suggestion(household_id, candidate_id)
    and created_by = (select auth.uid())
    and origin in ('rule', 'history', 'deterministic')
    and status = 'pending'
    and decided_by is null
    and decided_at is null
    and model is null
    and prompt_version is null
  );
create policy "Members decide suggestions"
  on public.transaction_suggestions
  for update
  using (
    public.can_view_transaction_suggestion(household_id, candidate_id)
    and status = 'pending'
  )
  with check (
    public.can_view_transaction_suggestion(household_id, candidate_id)
    and status in ('accepted', 'rejected')
    and decided_by = (select auth.uid())
    and decided_at is not null
  );
revoke delete on table public.transaction_suggestions from authenticated;
grant select, insert, update on table public.transaction_suggestions to authenticated;

create or replace function public.increment_ai_usage(
  p_user_id uuid,
  p_day date,
  p_input_tokens int,
  p_output_tokens int
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.ai_usage_daily
    (user_id, day, requests, input_tokens, output_tokens)
  values (p_user_id, p_day, 1, p_input_tokens, p_output_tokens)
  on conflict (user_id, day) do update
    set requests = public.ai_usage_daily.requests + 1,
        input_tokens = public.ai_usage_daily.input_tokens + excluded.input_tokens,
        output_tokens = public.ai_usage_daily.output_tokens + excluded.output_tokens;
end;
$$;
revoke all on function public.increment_ai_usage(uuid, date, int, int) from public, anon, authenticated;
grant execute on function public.increment_ai_usage(uuid, date, int, int) to service_role;

comment on column public.transactions.bank_description is
'Immutable bank description preserved the first time a user accepts an AI or deterministic title suggestion.';

create table public.user_ai_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  ai_enabled boolean not null default false,
  mode text not null default 'shared' check (mode in ('shared', 'byok')),
  key_last4 text,
  key_status text not null default 'none'
    check (key_status in ('none', 'valid', 'invalid', 'revoked')),
  consent_at timestamptz,
  consent_version int not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.user_ai_settings enable row level security;
create policy "Users manage their AI settings"
  on public.user_ai_settings
  for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on table public.user_ai_settings from public, anon;
grant select, insert, update, delete on table public.user_ai_settings to authenticated;

create table public.user_ai_credentials (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  vault_secret_id uuid
);
alter table public.user_ai_credentials enable row level security;
revoke all on table public.user_ai_credentials from public, anon, authenticated;
grant all on table public.user_ai_credentials to service_role;

create table public.ai_usage_daily (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default (current_date),
  requests int not null default 0 check (requests >= 0),
  input_tokens int not null default 0 check (input_tokens >= 0),
  output_tokens int not null default 0 check (output_tokens >= 0),
  reserved_tokens int not null default 0 check (reserved_tokens >= 0),
  primary key (user_id, day)
);
alter table public.ai_usage_daily enable row level security;
create policy "Users view their AI usage"
  on public.ai_usage_daily
  for select using (user_id = (select auth.uid()));
revoke all on table public.ai_usage_daily from public, anon;
grant select on table public.ai_usage_daily to authenticated;
grant all on table public.ai_usage_daily to service_role;

create table public.transaction_intelligence_cache (
  household_id uuid not null references public.households (id) on delete cascade,
  cache_key text not null check (cache_key ~ '^[0-9a-f]{64}$'),
  response jsonb not null check (jsonb_typeof(response) = 'array'),
  model text not null,
  prompt_version int not null check (prompt_version > 0),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (household_id, cache_key)
);
create index transaction_intelligence_cache_expiry_idx
  on public.transaction_intelligence_cache (expires_at);
alter table public.transaction_intelligence_cache enable row level security;
revoke all on table public.transaction_intelligence_cache from public, anon, authenticated;
grant all on table public.transaction_intelligence_cache to service_role;

create table public.ai_provider_circuit (
  provider text primary key check (provider = 'groq'),
  consecutive_failures int not null default 0 check (consecutive_failures >= 0),
  opened_until timestamptz,
  last_failure_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.ai_provider_circuit enable row level security;
revoke all on table public.ai_provider_circuit from public, anon, authenticated;
grant all on table public.ai_provider_circuit to service_role;

create or replace function public.reserve_ai_usage(
  p_user_id uuid,
  p_day date,
  p_max_requests int,
  p_max_tokens int,
  p_reserved_tokens int
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usage public.ai_usage_daily%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_user_id is null or p_day is null
     or p_max_requests < 1 or p_max_tokens < 1
     or p_reserved_tokens < 0 then
    raise exception 'not_authorized';
  end if;

  insert into public.ai_usage_daily (user_id, day)
  values (p_user_id, p_day)
  on conflict (user_id, day) do nothing;

  select * into v_usage
    from public.ai_usage_daily
   where user_id = p_user_id and day = p_day
   for update;

  if v_usage.requests >= p_max_requests
     or v_usage.input_tokens + v_usage.output_tokens
        + v_usage.reserved_tokens + p_reserved_tokens > p_max_tokens then
    return false;
  end if;

  update public.ai_usage_daily
     set requests = requests + 1,
         reserved_tokens = reserved_tokens + p_reserved_tokens
   where user_id = p_user_id and day = p_day;
  return true;
end;
$$;
revoke all on function public.reserve_ai_usage(uuid, date, int, int, int) from public, anon, authenticated;
grant execute on function public.reserve_ai_usage(uuid, date, int, int, int) to service_role;

create or replace function public.record_ai_usage(
  p_user_id uuid,
  p_day date,
  p_reserved_tokens int,
  p_input_tokens int,
  p_output_tokens int
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_user_id is null or p_day is null
     or p_reserved_tokens < 0 or p_input_tokens < 0 or p_output_tokens < 0 then
    raise exception 'not_authorized';
  end if;

  update public.ai_usage_daily
     set reserved_tokens = greatest(reserved_tokens - p_reserved_tokens, 0),
         input_tokens = input_tokens + p_input_tokens,
         output_tokens = output_tokens + p_output_tokens
   where user_id = p_user_id and day = p_day;
  if not found then raise exception 'ai_usage_reservation_missing'; end if;
end;
$$;
revoke all on function public.record_ai_usage(uuid, date, int, int, int) from public, anon, authenticated;
grant execute on function public.record_ai_usage(uuid, date, int, int, int) to service_role;

create or replace function public.ai_provider_circuit_open()
returns boolean
language sql
security definer
set search_path = ''
as $$
  select coalesce((
    select c.opened_until > now()
      from public.ai_provider_circuit c
     where c.provider = 'groq'
  ), false);
$$;
revoke all on function public.ai_provider_circuit_open() from public, anon, authenticated;
grant execute on function public.ai_provider_circuit_open() to service_role;

create or replace function public.record_ai_provider_outcome(
  p_success boolean,
  p_retryable_failure boolean,
  p_failure_threshold int default 5,
  p_cooldown_seconds int default 60
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_failures int;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_success is null or p_retryable_failure is null
     or p_failure_threshold < 1 or p_cooldown_seconds < 1 then
    raise exception 'not_authorized';
  end if;

  insert into public.ai_provider_circuit (provider)
  values ('groq')
  on conflict (provider) do nothing;

  perform 1
    from public.ai_provider_circuit
   where provider = 'groq'
   for update;

  if p_success then
    update public.ai_provider_circuit
       set consecutive_failures = 0,
           opened_until = null,
           updated_at = now()
     where provider = 'groq';
  elsif p_retryable_failure then
    select consecutive_failures + 1 into v_failures
      from public.ai_provider_circuit
     where provider = 'groq';
    update public.ai_provider_circuit
       set consecutive_failures = v_failures,
           opened_until = case
             when v_failures >= p_failure_threshold
             then now() + make_interval(secs => p_cooldown_seconds)
             else null
           end,
           last_failure_at = now(),
           updated_at = now()
     where provider = 'groq';
  end if;
end;
$$;
revoke all on function public.record_ai_provider_outcome(boolean, boolean, int, int) from public, anon, authenticated;
grant execute on function public.record_ai_provider_outcome(boolean, boolean, int, int) to service_role;

create or replace function public.store_ai_transaction_suggestions(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_inserted integer := 0;
  v_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'not_authorized'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 50 then
    raise exception 'invalid_payload';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if v_row ->> 'origin' <> 'ai'
       or coalesce(v_row ->> 'model', '') = ''
       or coalesce((v_row ->> 'prompt_version')::integer, 0) < 1
       or coalesce(v_row ->> 'created_by', '') = '' then
      raise exception 'invalid_ai_provenance';
    end if;

    insert into public.transaction_suggestions (
      household_id, transaction_id, candidate_id, kind, suggestion_key,
      payload, confidence, origin, model, prompt_version, created_by
    ) values (
      (v_row ->> 'household_id')::uuid,
      nullif(v_row ->> 'transaction_id', '')::uuid,
      nullif(v_row ->> 'candidate_id', '')::uuid,
      v_row ->> 'kind',
      v_row ->> 'suggestion_key',
      v_row -> 'payload',
      v_row ->> 'confidence',
      'ai',
      v_row ->> 'model',
      (v_row ->> 'prompt_version')::integer,
      (v_row ->> 'created_by')::uuid
    )
    on conflict do nothing;
    get diagnostics v_count = row_count;
    v_inserted := v_inserted + v_count;
  end loop;
  return v_inserted;
end;
$$;
revoke all on function public.store_ai_transaction_suggestions(jsonb) from public, anon, authenticated;
grant execute on function public.store_ai_transaction_suggestions(jsonb) to service_role;

create or replace function public.purge_transaction_intelligence_cache()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.transaction_intelligence_cache where expires_at <= now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function public.purge_transaction_intelligence_cache() from public, anon, authenticated;
grant execute on function public.purge_transaction_intelligence_cache() to service_role;

select cron.schedule(
  'purge-transaction-intelligence-cache',
  '50 3 * * *',
  $$select public.purge_transaction_intelligence_cache();$$
);

create or replace function public.set_ai_vault_secret(p_key text, p_user_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := coalesce(p_user_id, (select auth.uid()));
  v_secret_id uuid;
begin
  if v_user is null then raise exception 'not_authorized'; end if;
  if p_key is null or length(btrim(p_key)) < 8 then raise exception 'invalid_key'; end if;

  insert into public.user_ai_credentials (user_id)
  values (v_user)
  on conflict (user_id) do nothing;

  select vault_secret_id into v_secret_id
    from public.user_ai_credentials
   where user_id = v_user;

  if v_secret_id is null then
    v_secret_id := vault.create_secret(p_key, 'ai_groq_' || v_user::text);
  else
    perform vault.update_secret(v_secret_id, p_key);
  end if;

  update public.user_ai_credentials
     set vault_secret_id = v_secret_id
   where user_id = v_user;
end;
$$;
revoke all on function public.set_ai_vault_secret(text, uuid) from public, anon, authenticated;
grant execute on function public.set_ai_vault_secret(text, uuid) to service_role;

create or replace function public.delete_ai_vault_secret(p_user_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := coalesce(p_user_id, (select auth.uid()));
  v_secret_id uuid;
begin
  if v_user is null then raise exception 'not_authorized'; end if;
  select vault_secret_id into v_secret_id
    from public.user_ai_credentials
   where user_id = v_user;
  if v_secret_id is not null then
    perform vault.delete_secret(v_secret_id);
  end if;
  delete from public.user_ai_credentials where user_id = v_user;
end;
$$;
revoke all on function public.delete_ai_vault_secret(uuid) from public, anon, authenticated;
grant execute on function public.delete_ai_vault_secret(uuid) to service_role;

create or replace function public.get_ai_vault_secret(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret_id uuid;
  v_secret text;
begin
  select vault_secret_id into v_secret_id
    from public.user_ai_credentials
   where user_id = p_user_id;
  if v_secret_id is null then return null; end if;
  select decrypted_secret into v_secret
    from vault.decrypted_secrets
   where id = v_secret_id;
  return v_secret;
end;
$$;
revoke all on function public.get_ai_vault_secret(uuid) from public, anon, authenticated;
grant execute on function public.get_ai_vault_secret(uuid) to service_role;

-- ----------------------------------------------------------------- M6 routing from ordinary income

create or replace function public.save_replenishment_links(
  p_inbound_leg_id uuid,
  p_allocations jsonb default '[]'::jsonb,
  p_routings jsonb default '[]'::jsonb
) returns void
  language plpgsql security definer
  set search_path to ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_leg public.transactions%rowtype;
  v_target public.transactions%rowtype;
  v_item jsonb;
  v_amount numeric;
  v_cap numeric;
  v_used numeric;
  v_total numeric := 0;
begin
  select * into v_leg from public.transactions where id = p_inbound_leg_id for update;
  if not found or v_user is null or not public.is_household_member(v_leg.household_id, v_user) then
    raise exception 'not_authorized';
  end if;
  perform pg_advisory_xact_lock(hashtext(v_leg.household_id::text));
  if v_leg.type <> 'income'
     or v_leg.reimbursement_id is not null
     or v_leg.account_id is null then
    raise exception 'invalid_inbound_leg';
  end if;

  p_allocations := coalesce(p_allocations, '[]'::jsonb);
  p_routings := coalesce(p_routings, '[]'::jsonb);
  if jsonb_typeof(p_allocations) <> 'array' or jsonb_typeof(p_routings) <> 'array' then
    raise exception 'invalid_payload';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_allocations) e
     group by (e ->> 'expense_id')::uuid
    having count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(p_routings) r
     group by (r ->> 'outbound_leg_id')::uuid
    having count(*) > 1
  ) then
    raise exception 'invalid_payload';
  end if;
  if v_leg.transfer_group_id is null and jsonb_array_length(p_allocations) > 0 then
    raise exception 'income_source_cannot_replenish_expenses';
  end if;

  perform 1 from public.transactions t
   where t.id in (
     select (e ->> 'expense_id')::uuid from jsonb_array_elements(p_allocations) e
     union
     select (r ->> 'outbound_leg_id')::uuid from jsonb_array_elements(p_routings) r
   )
   order by t.id for update;

  delete from public.replenishment_allocations a
   where a.inbound_leg_id = v_leg.id
     and not exists (
       select 1 from jsonb_array_elements(p_allocations) e
        where (e ->> 'expense_id')::uuid = a.expense_id
     );
  delete from public.transfer_routings r
   where r.inbound_leg_id = v_leg.id
     and not exists (
       select 1 from jsonb_array_elements(p_routings) item
        where (item ->> 'outbound_leg_id')::uuid = r.outbound_leg_id
     );

  for v_item in select * from jsonb_array_elements(p_allocations) loop
    v_amount := (v_item ->> 'amount')::numeric;
    if v_amount is null or v_amount <= 0 or v_amount <> round(v_amount, 2) then
      raise exception 'invalid_amount';
    end if;
    select * into v_target from public.transactions where id = (v_item ->> 'expense_id')::uuid;
    if not found or v_target.household_id <> v_leg.household_id
       or v_target.type <> 'expense' or v_target.transfer_group_id is not null then
      raise exception 'invalid_expense';
    end if;
    select u.replenishable_amount into v_cap
      from public.replenishable_units(v_leg.household_id, array[v_target.id]) u
     where u.account_id = v_leg.account_id;
    if v_cap is null then raise exception 'expense_not_on_leg_account'; end if;
    select coalesce(sum(a.amount), 0) into v_used
      from public.replenishment_allocations a
     where a.expense_id = v_target.id
       and a.expense_account_id = v_leg.account_id
       and a.inbound_leg_id <> v_leg.id;
    if v_used + v_amount > v_cap then raise exception 'expense_over_replenished'; end if;
    insert into public.replenishment_allocations
      (household_id, inbound_leg_id, expense_id, expense_account_id, amount, created_by)
    values (v_leg.household_id, v_leg.id, v_target.id, v_leg.account_id, v_amount, v_user)
    on conflict (inbound_leg_id, expense_id, expense_account_id) do update
      set amount = excluded.amount;
    v_total := v_total + v_amount;
  end loop;

  for v_item in select * from jsonb_array_elements(p_routings) loop
    v_amount := (v_item ->> 'amount')::numeric;
    if v_amount is null or v_amount <= 0 or v_amount <> round(v_amount, 2) then
      raise exception 'invalid_amount';
    end if;
    select * into v_target from public.transactions where id = (v_item ->> 'outbound_leg_id')::uuid;
    if not found or v_target.household_id <> v_leg.household_id
       or v_target.type <> 'expense' or v_target.transfer_group_id is null
       or (v_leg.transfer_group_id is not null and v_target.transfer_group_id = v_leg.transfer_group_id)
       or v_target.account_id <> v_leg.account_id then
      raise exception 'invalid_routing';
    end if;
    select coalesce(sum(r.amount), 0) into v_used
      from public.transfer_routings r
     where r.outbound_leg_id = v_target.id
       and r.inbound_leg_id <> v_leg.id;
    if v_used + v_amount > v_target.amount then raise exception 'outbound_over_routed'; end if;
    insert into public.transfer_routings
      (household_id, inbound_leg_id, outbound_leg_id, amount, created_by)
    values (v_leg.household_id, v_leg.id, v_target.id, v_amount, v_user)
    on conflict (inbound_leg_id, outbound_leg_id) do update
      set amount = excluded.amount;
    v_total := v_total + v_amount;
  end loop;

  if v_total > v_leg.amount then raise exception 'inbound_over_allocated'; end if;

  if exists (
    with recursive graph(source_leg, target_leg) as (
      select r.inbound_leg_id, r.outbound_leg_id
        from public.transfer_routings r
       where r.household_id = v_leg.household_id
      union
      select out_leg.id, in_leg.id
        from public.transfer_routings r
        join public.transactions out_leg on out_leg.id = r.outbound_leg_id
        join public.transactions in_leg
          on in_leg.transfer_group_id = out_leg.transfer_group_id
         and in_leg.type = 'income'
       where r.household_id = v_leg.household_id
    ),
    walk(start_leg, next_leg, path, depth) as (
      select source_leg, target_leg, array[source_leg, target_leg], 1
        from graph
      union all
      select w.start_leg, g.target_leg, w.path || g.target_leg, w.depth + 1
        from walk w
        join graph g on g.source_leg = w.next_leg
       where w.depth < 12
    )
    select 1
      from walk
     where next_leg = any(path[1:array_length(path, 1) - 1])
  ) then raise exception 'routing_cycle'; end if;
end;
$$;
revoke all on function public.save_replenishment_links(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_replenishment_links(uuid, jsonb, jsonb) to authenticated;

-- ----------------------------------------------------------------- G1 one-to-many routing suggestions

create or replace function public.suggest_transfer_routings_internal(
  p_inbound_leg_id uuid,
  p_window_days integer,
  p_actor_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := p_actor_id;
  v_leg public.transactions%rowtype;
  v_source_cents bigint;
  v_best_total bigint;
  v_exact_count bigint;
  v_best_ids uuid[];
  v_best_amounts numeric[];
  v_best_score integer;
  v_best_span integer;
  v_key text;
  v_payload jsonb;
  v_routes jsonb;
  v_suggestion_id uuid;
  v_suggestion_status text;
begin
  if p_window_days is null or p_window_days < 0 or p_window_days > 30 then
    raise exception 'invalid_window';
  end if;

  select * into v_leg
    from public.transactions
   where id = p_inbound_leg_id
   for update;
  if not found or v_user is null
     or not public.is_household_member(v_leg.household_id, v_user) then
    raise exception 'not_authorized';
  end if;
  if v_leg.type <> 'income' or v_leg.reimbursement_id is not null or v_leg.account_id is null then
    raise exception 'invalid_inbound_leg';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_leg.household_id::text));
  select round((
    v_leg.amount
    - coalesce((select sum(a.amount) from public.replenishment_allocations a where a.inbound_leg_id = v_leg.id), 0)
    - coalesce((select sum(r.amount) from public.transfer_routings r where r.inbound_leg_id = v_leg.id), 0)
  ) * 100)::bigint
    into v_source_cents;

  if v_source_cents <= 0 then
    update public.transaction_suggestions
       set status = 'superseded'
     where transaction_id = v_leg.id
       and kind = 'routing'
       and suggestion_key like 'g1:%'
       and status = 'pending';
    return jsonb_build_object('suggestion_id', null, 'status', 'none');
  end if;

  with recursive candidates as materialized (
    select o.id as outbound_leg_id,
           round((available.amount_left) * 100)::bigint as amount_cents,
           available.amount_left,
           o.transaction_date::date as movement_date,
           exists (
             select 1
               from public.transfer_routings prior_route
               join public.transactions prior_in on prior_in.id = prior_route.inbound_leg_id
               join public.transactions prior_out on prior_out.id = prior_route.outbound_leg_id
               join public.transactions prior_destination
                 on prior_destination.transfer_group_id = prior_out.transfer_group_id
                and prior_destination.type = 'income'
              where prior_in.account_id = v_leg.account_id
                and prior_destination.account_id = destination.account_id
                and prior_in.id <> v_leg.id
                and prior_out.id <> o.id
           ) as usual_chain
      from public.transactions o
      join public.transactions destination
        on destination.transfer_group_id = o.transfer_group_id
       and destination.household_id = o.household_id
       and destination.type = 'income'
      cross join lateral (
        select o.amount - coalesce(sum(r.amount), 0) as amount_left
          from public.transfer_routings r
         where r.outbound_leg_id = o.id
      ) available
     where o.household_id = v_leg.household_id
       and o.account_id = v_leg.account_id
       and o.type = 'expense'
       and o.transfer_group_id is not null
       and o.transaction_date >= v_leg.transaction_date
       and o.transaction_date <= v_leg.transaction_date + make_interval(days => p_window_days)
       and (v_leg.monthly_budget_batch_id is null
            or o.monthly_budget_batch_id is distinct from v_leg.monthly_budget_batch_id)
       and available.amount_left > 0
     order by o.transaction_date, o.id
     limit 30
  ),
  ordered_candidates as (
    select row_number() over (order by c.movement_date, c.outbound_leg_id)::integer as rn,
           c.*
      from candidates c
  ),
  subsets(last_rn, outbound_ids, amounts, total_cents, usual_count, first_day, last_day, item_count) as (
    select c.rn,
           array[c.outbound_leg_id],
           array[c.amount_left],
           c.amount_cents,
           case when c.usual_chain then 1 else 0 end,
           c.movement_date,
           c.movement_date,
           1
      from ordered_candidates c
     where c.amount_cents <= v_source_cents
    union all
    select c.rn,
           s.outbound_ids || c.outbound_leg_id,
           s.amounts || c.amount_left,
           s.total_cents + c.amount_cents,
           s.usual_count + case when c.usual_chain then 1 else 0 end,
           least(s.first_day, c.movement_date),
           greatest(s.last_day, c.movement_date),
           s.item_count + 1
      from subsets s
      join ordered_candidates c on c.rn > s.last_rn
     where s.item_count < 4
       and s.total_cents + c.amount_cents <= v_source_cents
  ),
  qualified as (
    select s.*,
           count(*) filter (where s.total_cents = v_source_cents) over () as exact_count,
           (case when s.total_cents = v_source_cents then 3 else 0 end)
             + 2
             + case when s.usual_count > 0 then 1 else 0 end
             + case when s.last_day - s.first_day <= 1 then 1 else 0 end as match_score,
           row_number() over (
             order by (s.total_cents = v_source_cents) desc,
                      s.total_cents desc,
                      s.usual_count desc,
                      (s.last_day - s.first_day),
                      s.item_count desc,
                      s.outbound_ids
           ) as choice
      from subsets s
     where s.item_count between 2 and 4
  )
  select q.total_cents, q.exact_count, q.outbound_ids, q.amounts,
         q.match_score, q.last_day - q.first_day
    into v_best_total, v_exact_count, v_best_ids, v_best_amounts,
         v_best_score, v_best_span
    from qualified q
   where q.choice = 1;

  if v_best_ids is null then
    update public.transaction_suggestions
       set status = 'superseded'
     where transaction_id = v_leg.id
       and kind = 'routing'
       and suggestion_key like 'g1:%'
       and status = 'pending';
    return jsonb_build_object('suggestion_id', null, 'status', 'none');
  end if;

  select jsonb_agg(
           jsonb_build_object('outbound_leg_id', v_best_ids[i], 'amount', v_best_amounts[i])
           order by i
         )
    into v_routes
    from generate_subscripts(v_best_ids, 1) i;
  select 'g1:' || md5(string_agg(item_id::text, ',' order by item_id))
    into v_key
    from unnest(v_best_ids) as u(item_id);

  v_payload := jsonb_build_object(
    'inbound_leg_id', v_leg.id,
    'routings', v_routes,
    'total_amount', v_best_total::numeric / 100,
    'score', v_best_score,
    'date_span_days', v_best_span,
    'exact_amount_match', v_best_total = v_source_cents
  );

  update public.transaction_suggestions
     set status = 'superseded'
   where transaction_id = v_leg.id
     and kind = 'routing'
     and suggestion_key like 'g1:%'
     and suggestion_key <> v_key
     and status = 'pending';

  insert into public.transaction_suggestions (
    household_id, transaction_id, kind, suggestion_key, payload,
    confidence, origin, created_by
  ) values (
    v_leg.household_id, v_leg.id, 'routing', v_key, v_payload,
    case when v_best_total = v_source_cents and v_exact_count = 1 then 'high' else 'possible' end,
    'deterministic', v_user
  )
  on conflict (transaction_id, kind, suggestion_key) do update
    set payload = excluded.payload,
        confidence = excluded.confidence
  where public.transaction_suggestions.status = 'pending';

  select id, status into v_suggestion_id, v_suggestion_status
    from public.transaction_suggestions
   where transaction_id = v_leg.id
     and kind = 'routing'
     and suggestion_key = v_key;
  return jsonb_build_object(
    'suggestion_id', v_suggestion_id,
    'status', v_suggestion_status,
    'confidence', case when v_best_total = v_source_cents and v_exact_count = 1 then 'high' else 'possible' end
  );
end;
$$;

revoke all on function public.suggest_transfer_routings_internal(uuid, integer, uuid) from public, anon, authenticated;

create or replace function public.suggest_transfer_routings(
  p_inbound_leg_id uuid,
  p_window_days integer default 3
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'not_authorized'; end if;
  return public.suggest_transfer_routings_internal(p_inbound_leg_id, p_window_days, v_user);
end;
$$;
revoke all on function public.suggest_transfer_routings(uuid, integer) from public, anon;
grant execute on function public.suggest_transfer_routings(uuid, integer) to authenticated;

create or replace function public.trigger_suggest_transfer_routings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inbound_id uuid;
  v_actor_id uuid;
  v_source_account_id uuid;
begin
  if new.type = 'income' and new.reimbursement_id is null then
    perform public.suggest_transfer_routings_internal(new.id, 3, new.created_by);
    if new.transfer_group_id is not null then
      select o.account_id into v_source_account_id
        from public.transactions o
       where o.transfer_group_id = new.transfer_group_id
         and o.household_id = new.household_id
         and o.type = 'expense';
      for v_inbound_id, v_actor_id in
        select i.id, i.created_by
          from public.transactions i
         where i.household_id = new.household_id
           and i.account_id = v_source_account_id
           and i.type = 'income'
           and i.reimbursement_id is null
           and i.transaction_date <= new.transaction_date
           and i.transaction_date >= new.transaction_date - interval '3 days'
      loop
        perform public.suggest_transfer_routings_internal(v_inbound_id, 3, v_actor_id);
      end loop;
    end if;
  elsif new.type = 'expense' and new.transfer_group_id is not null then
    for v_inbound_id, v_actor_id in
      select i.id, i.created_by
        from public.transactions i
       where i.household_id = new.household_id
         and i.account_id = new.account_id
         and i.type = 'income'
         and i.reimbursement_id is null
         and i.transaction_date <= new.transaction_date
         and i.transaction_date >= new.transaction_date - interval '3 days'
    loop
      perform public.suggest_transfer_routings_internal(v_inbound_id, 3, v_actor_id);
    end loop;
  end if;
  return new;
exception when others then
  raise warning 'Routing suggestion generation failed for transaction %: %', new.id, sqlerrm;
  return new;
end;
$$;

drop trigger if exists suggest_transfer_routings_after_write on public.transactions;
create trigger suggest_transfer_routings_after_write
  after insert or update of account_id, amount, household_id, reimbursement_id, transaction_date, transfer_group_id
  on public.transactions
  for each row execute function public.trigger_suggest_transfer_routings();

-- ----------------------------------------------------------------- G5 Monthly Budget auto-routing

create or replace function public.route_monthly_budget_batch(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.monthly_budget_batches%rowtype;
  v_account_id uuid;
  v_inbound uuid;
  v_outbound uuid;
  v_amount numeric;
  v_open_inbound numeric;
  v_open_outbound numeric;
  v_existing_pair numeric;
  v_inbound_count int;
  v_routings jsonb;
  v_allocations jsonb;
  v_rows int;
  v_suggestions int := 0;
  v_routed int := 0;
  v_new_routes int;
begin
  select * into v_batch from public.monthly_budget_batches where id = p_batch_id;
  if not found then raise exception 'batch_not_found'; end if;
  if v_batch.status <> 'active' then raise exception 'batch_not_active'; end if;
  if (select auth.uid()) is null
     or not public.is_household_member(v_batch.household_id, (select auth.uid())) then
    raise exception 'not_authorized';
  end if;

  for v_account_id in
    select distinct i.account_id
      from public.transactions i
     where i.monthly_budget_batch_id = p_batch_id
       and i.type = 'income'
       and i.reimbursement_id is null
       and i.account_id is not null
  loop
    select count(*), (array_agg(i.id order by i.created_at, i.id))[1]
      into v_inbound_count, v_inbound
      from public.transactions i
     where i.monthly_budget_batch_id = p_batch_id
       and i.type = 'income'
       and i.reimbursement_id is null
       and i.account_id = v_account_id;

    if v_inbound_count = 1 then
      select coalesce(jsonb_agg(jsonb_build_object(
               'expense_id', a.expense_id,
               'amount', a.amount
             ) order by a.created_at), '[]'::jsonb)
        into v_allocations
        from public.replenishment_allocations a
       where a.inbound_leg_id = v_inbound;
      select coalesce(jsonb_agg(jsonb_build_object(
               'outbound_leg_id', r.outbound_leg_id,
               'amount', r.amount
             ) order by r.created_at), '[]'::jsonb)
        into v_routings
        from public.transfer_routings r
       where r.inbound_leg_id = v_inbound;

      select i.amount
             - coalesce((select sum(a.amount) from public.replenishment_allocations a where a.inbound_leg_id = i.id), 0)
             - coalesce((select sum(r.amount) from public.transfer_routings r where r.inbound_leg_id = i.id), 0)
        into v_open_inbound
        from public.transactions i
       where i.id = v_inbound;

      v_new_routes := 0;
      for v_outbound in
        select o.id
          from public.transactions o
         where o.monthly_budget_batch_id = p_batch_id
           and o.type = 'expense'
           and o.transfer_group_id is not null
           and o.account_id = v_account_id
         order by o.created_at, o.id
      loop
        select o.amount - coalesce(sum(r.amount), 0) into v_open_outbound
          from public.transactions o
          left join public.transfer_routings r on r.outbound_leg_id = o.id
         where o.id = v_outbound
         group by o.id, o.amount;
        select coalesce(sum(r.amount), 0) into v_existing_pair
          from public.transfer_routings r
         where r.inbound_leg_id = v_inbound
           and r.outbound_leg_id = v_outbound;
        v_amount := least(coalesce(v_open_inbound, 0), coalesce(v_open_outbound, 0));
        if v_amount > 0 then
          if v_existing_pair > 0 then
            select coalesce(jsonb_agg(
                     case
                       when item.value ->> 'outbound_leg_id' = v_outbound::text
                       then jsonb_set(
                         item.value,
                         '{amount}',
                         to_jsonb((item.value ->> 'amount')::numeric + v_amount),
                         true
                       )
                       else item.value
                     end
                     order by item.ordinality
                   ), '[]'::jsonb)
              into v_routings
              from jsonb_array_elements(v_routings) with ordinality as item(value, ordinality);
          else
            v_routings := v_routings || jsonb_build_array(
              jsonb_build_object('outbound_leg_id', v_outbound, 'amount', v_amount)
            );
          end if;
          v_open_inbound := v_open_inbound - v_amount;
          v_routed := v_routed + 1;
          v_new_routes := v_new_routes + 1;
        end if;
      end loop;
      if v_new_routes > 0 then
        perform public.save_replenishment_links(v_inbound, v_allocations, v_routings);
      end if;
    elsif v_inbound_count > 1 then
      for v_outbound in
        select o.id
          from public.transactions o
         where o.monthly_budget_batch_id = p_batch_id
           and o.type = 'expense'
           and o.transfer_group_id is not null
           and o.account_id = v_account_id
         order by o.created_at, o.id
      loop
        select o.amount - coalesce(sum(r.amount), 0) into v_open_outbound
          from public.transactions o
          left join public.transfer_routings r on r.outbound_leg_id = o.id
         where o.id = v_outbound
         group by o.id, o.amount;

        with available_inbounds as (
          select i.id,
                 i.amount
                   - coalesce((select sum(a.amount) from public.replenishment_allocations a where a.inbound_leg_id = i.id), 0)
                   - coalesce((select sum(r.amount) from public.transfer_routings r where r.inbound_leg_id = i.id), 0) as amount_left,
                 i.created_at
            from public.transactions i
           where i.monthly_budget_batch_id = p_batch_id
             and i.type = 'income'
             and i.reimbursement_id is null
             and i.account_id = v_account_id
        )
        select i.id, i.amount_left
          into v_inbound, v_open_inbound
          from available_inbounds i
         where i.amount_left > 0
         order by (i.amount_left = v_open_outbound) desc,
                  i.amount_left desc,
                  i.created_at,
                  i.id
         limit 1;

        v_amount := least(coalesce(v_open_inbound, 0), coalesce(v_open_outbound, 0));
        if v_amount > 0 then
          insert into public.transaction_suggestions
            (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin, created_by)
          values (
            v_batch.household_id, v_inbound, 'routing',
            'g5:' || v_outbound::text,
            jsonb_build_object('inbound_leg_id', v_inbound, 'outbound_leg_id', v_outbound, 'amount', v_amount),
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
revoke all on function public.route_monthly_budget_batch(uuid) from public, anon;
grant execute on function public.route_monthly_budget_batch(uuid) to authenticated;

create or replace function public.trigger_route_monthly_budget_batch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'active' and coalesce(old.transfer_count, 0) = 0
     and coalesce(new.transfer_count, 0) > 0 then
    begin
      perform public.route_monthly_budget_batch(new.id);
    exception when others then
      raise warning 'Monthly Budget routing failed for batch %: %', new.id, sqlerrm;
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists route_monthly_budget_batch_after_update on public.monthly_budget_batches;
create trigger route_monthly_budget_batch_after_update
  after update of transfer_count on public.monthly_budget_batches
  for each row execute function public.trigger_route_monthly_budget_batch();
