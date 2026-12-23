-- What each person shows on Home. One row per person; no row means the app's defaults.
create table public.dashboard_home_configs (
    profile_id uuid primary key references public.profiles(id) on delete cascade,
    section_order text[] not null default '{spend,wealth,needs,budgets,transfers,latest,invest,goals}',
    hidden_sections text[] not null default '{}',
    show_main_number boolean not null default true,
    show_daily_amount boolean not null default true,
    show_timeline boolean not null default true,
    excluded_account_ids uuid[] not null default '{}',
    count_bills boolean not null default true,
    count_planned_moves boolean not null default true,
    count_expected_income boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create trigger set_dashboard_home_configs_updated_at
before update on public.dashboard_home_configs
for each row execute function public.update_updated_at();

alter table public.dashboard_home_configs enable row level security;

create policy "People manage their own Home settings"
on public.dashboard_home_configs for all to authenticated
using ((select auth.uid()) = profile_id)
with check ((select auth.uid()) = profile_id);

revoke all on public.dashboard_home_configs from anon;
grant select, insert, update, delete on public.dashboard_home_configs to authenticated;
