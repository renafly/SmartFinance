-- Temporary private-beta allowlist enforced through Supabase Auth Hooks (see config.toml).

create table public.auth_access_allowlist (
  email text primary key,
  constraint auth_access_allowlist_email_lowercase
    check (email = lower(btrim(email)))
);

insert into public.auth_access_allowlist (email) values
  ('ines.salvado.dias@gmail.com'),
  ('renafly@gmail.com'),
  ('renatomigpereira@gmail.com');

alter table public.auth_access_allowlist enable row level security;
revoke all on table public.auth_access_allowlist from public, anon, authenticated;
grant all on table public.auth_access_allowlist to service_role;


create or replace function public.hook_auth_access_allowlist(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(
    event -> 'user' ->> 'email',
    event -> 'claims' ->> 'email'
  )));
begin
  if v_email is null
     or not exists (
       select 1 from public.auth_access_allowlist a where a.email = v_email
     ) then
    raise exception 'auth_access_not_allowed' using errcode = '42501';
  end if;

  -- Both hook types accept the event: before-user-created ignores the return
  -- value; custom-access-token expects the event with its claims.
  return case when event ? 'claims' then event else '{}'::jsonb end;
end;
$$;

revoke all on function public.hook_auth_access_allowlist(jsonb) from public, anon, authenticated;
grant execute on function public.hook_auth_access_allowlist(jsonb) to supabase_auth_admin;
grant select on table public.auth_access_allowlist to supabase_auth_admin;
