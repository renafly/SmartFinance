-- Transaction suggestions (plan §4.3, M3).
--
-- One store for every suggestion made about a transaction (deterministic replenishment
-- matches now; rule, history and AI suggestions later), with where it came from, how sure
-- it is, and what the user decided. It never changes money: accepting a replenishment
-- suggestion still goes through save_replenishment_links. Rejections are kept so the same
-- suggestion is not offered again.

create table public.transaction_suggestions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  transaction_id uuid not null,
  kind text not null check (kind in ('replenishment', 'category', 'merchant', 'description', 'transfer_pair', 'type')),
  -- Identity of what is suggested within (transaction, kind), e.g. the sorted expense ids of a
  -- replenishment; a second suggestion with the same key replaces the first.
  suggestion_key text not null check (btrim(suggestion_key) <> ''),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  confidence text not null check (confidence in ('high', 'possible', 'unrelated')),
  origin text not null check (origin in ('rule', 'history', 'deterministic', 'ai')),
  model text,
  prompt_version int,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'superseded')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  constraint transaction_suggestions_transaction_fkey foreign key (transaction_id, household_id)
    references public.transactions (id, household_id) on delete cascade,
  constraint transaction_suggestions_unique unique (transaction_id, kind, suggestion_key),
  constraint transaction_suggestions_decision_check check ((status in ('pending', 'superseded')) = (decided_at is null)),
  constraint transaction_suggestions_ai_check check ((origin = 'ai') = (model is not null))
);
create index transaction_suggestions_household_idx on public.transaction_suggestions (household_id, kind, status);

comment on table public.transaction_suggestions is
'Suggestions about a transaction (replenishment, category, merchant, description, transfer pairing, type) with origin, confidence and the user''s decision. Never changes money; accepted replenishment suggestions are saved as links by save_replenishment_links.';

alter table public.transaction_suggestions enable row level security;

create policy "Members can manage transaction suggestions" on public.transaction_suggestions
  using (public.is_household_member(household_id, (select auth.uid())))
  with check (public.is_household_member(household_id, (select auth.uid())));

revoke all on table public.transaction_suggestions from public, anon;
grant select, insert, update, delete on table public.transaction_suggestions to authenticated;
grant all on table public.transaction_suggestions to service_role;
