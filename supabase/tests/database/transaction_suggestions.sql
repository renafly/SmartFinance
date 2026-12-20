-- Regression test for transaction_suggestions (migration *_transaction_suggestions.sql):
-- members record and decide suggestions; other households can't see or write them; the
-- shape checks hold; suggestions go with their transaction. Builds its own fixture, rolls back.

begin;

create function pg_temp.expect_error(p_sql text, p_expected text, p_label text)
returns void language plpgsql as $$
begin
    execute p_sql;
    raise exception 'expected failure: %', p_label;
exception when others then
    if sqlerrm like 'expected failure%' then raise exception '%', sqlerrm; end if;
    if sqlerrm not like p_expected then
        raise exception '% failed with "%", expected "%"', p_label, sqlerrm, p_expected;
    end if;
end;
$$;

do $$
declare
    v_user uuid := gen_random_uuid();
    v_other uuid := gen_random_uuid();
    v_hh uuid; v_hh2 uuid; v_acc uuid; v_tx uuid; v_id uuid;
    v_count int;
begin
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data, is_super_admin, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', 'suggest-owner@example.com',
        crypt('password123', gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', ''),
           ('00000000-0000-0000-0000-000000000000', v_other, 'authenticated', 'authenticated', 'suggest-other@example.com',
        crypt('password123', gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', '');
    insert into public.profiles (id, email, full_name) values (v_user, 'suggest-owner@example.com', 'Owner') on conflict (id) do nothing;
    insert into public.profiles (id, email, full_name) values (v_other, 'suggest-other@example.com', 'Other') on conflict (id) do nothing;
    insert into public.households (name, owner_id) values ('Suggest', v_user) returning id into v_hh;
    insert into public.household_members (household_id, user_id, role, status) values (v_hh, v_user, 'owner', 'accepted');
    insert into public.households (name, owner_id) values ('Other', v_other) returning id into v_hh2;
    insert into public.household_members (household_id, user_id, role, status) values (v_hh2, v_other, 'owner', 'accepted');
    insert into public.accounts (household_id, name, type, currency) values (v_hh, 'Bank', 'bank', 'EUR') returning id into v_acc;
    insert into public.transactions (household_id, account_id, title, amount, type, transaction_date, created_by)
    values (v_hh, v_acc, 'Holiday', 500, 'expense', now(), v_user) returning id into v_tx;

    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;

    -- (1) a member records a suggestion; created_by defaults to the caller; decide it
    insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin)
    values (v_hh, v_tx, 'replenishment', 'e1', '{"allocations":[]}', 'high', 'deterministic') returning id into v_id;
    if (select created_by from public.transaction_suggestions where id = v_id) <> v_user then raise exception '(1) created_by'; end if;
    update public.transaction_suggestions set status = 'rejected', decided_by = v_user, decided_at = now() where id = v_id;

    -- (2) shape checks
    perform pg_temp.expect_error(format('insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin) values (%L, %L, %L, %L, %L, %L, %L)',
        v_hh, v_tx, 'replenishment', 'e1', '{}', 'high', 'deterministic'), '%transaction_suggestions_unique%', '(2) same key twice');
    perform pg_temp.expect_error(format('insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin) values (%L, %L, %L, %L, %L, %L, %L)',
        v_hh, v_tx, 'replenishment', 'e2', '{}', 'high', 'ai'), '%transaction_suggestions_ai_check%', '(2) ai without model');
    perform pg_temp.expect_error(format('update public.transaction_suggestions set status = %L where id = %L', 'pending', v_id),
        '%transaction_suggestions_decision_check%', '(2) pending with a decision date');
    perform pg_temp.expect_error(format('insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin) values (%L, %L, %L, %L, %L, %L, %L)',
        v_hh, v_tx, 'unknown', 'e3', '{}', 'high', 'deterministic'), '%check%', '(2) unknown kind');

    -- (3) another household sees nothing and can't write here
    set local role postgres;
    perform set_config('request.jwt.claim.sub', v_other::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into v_count from public.transaction_suggestions;
    if v_count <> 0 then raise exception '(3) other household sees % suggestions', v_count; end if;
    perform pg_temp.expect_error(format('insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin) values (%L, %L, %L, %L, %L, %L, %L)',
        v_hh, v_tx, 'replenishment', 'e9', '{}', 'high', 'deterministic'), '%row-level security%', '(3) foreign insert');

    -- (4) deleting the transaction removes its suggestions
    set local role postgres;
    delete from public.transactions where id = v_tx;
    if exists (select 1 from public.transaction_suggestions where transaction_id = v_tx) then raise exception '(4) not removed'; end if;

    raise notice 'transaction_suggestions: all checks passed';
end;
$$;

rollback;
