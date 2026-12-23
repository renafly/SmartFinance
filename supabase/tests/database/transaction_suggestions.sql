-- Regression test for transaction_suggestions: transaction/candidate sources, restricted AI
-- provenance, one-way decisions, and household isolation. Builds its own fixture and rolls back.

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
    v_hh uuid; v_hh2 uuid; v_acc uuid; v_tx uuid; v_id uuid; v_candidate uuid; v_ai_id uuid; v_service_ai_id uuid;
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
    insert into public.transaction_candidates (
        household_id, created_by, capture_id, parser_id, parser_version, package_name,
        account_id, type, amount, currency, title, occurred_on, posted_at
    ) values (
        v_hh, v_user, gen_random_uuid()::text, 'test', 1, 'com.example.bank',
        v_acc, 'expense', 25, 'EUR', 'Captured purchase', current_date, now()
    ) returning id into v_candidate;

    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;

    -- (1) a member records a suggestion; created_by defaults to the caller; decide it
    insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin)
    values (v_hh, v_tx, 'replenishment', 'e1', '{"allocations":[]}', 'high', 'deterministic') returning id into v_id;
    if (select created_by from public.transaction_suggestions where id = v_id) <> v_user then raise exception '(1) created_by'; end if;

    -- Candidates are a first-class, mutually exclusive source for suggestions.
    insert into public.transaction_suggestions (household_id, candidate_id, kind, suggestion_key, payload, confidence, origin)
    values (v_hh, v_candidate, 'category', 'category:candidate', '{"category_id":"00000000-0000-0000-0000-000000000001"}', 'possible', 'deterministic')
    returning id into v_ai_id;
    if (select transaction_id from public.transaction_suggestions where id = v_ai_id) is not null
       or (select candidate_id from public.transaction_suggestions where id = v_ai_id) <> v_candidate then
        raise exception '(1) candidate source xor';
    end if;

    -- Authenticated members cannot forge AI provenance, even with a model name.
    perform pg_temp.expect_error(format(
        'insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin) values (%L, %L, %L, %L, %L, %L, %L)',
        v_hh, v_tx, 'description', 'ai-no-model', '{}', 'possible', 'ai'),
        '%invalid_suggestion_write%', '(1) AI provenance is service-only');
    perform pg_temp.expect_error(format(
        'insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin, model, prompt_version) values (%L, %L, %L, %L, %L, %L, %L, %L, %L)',
        v_hh, v_tx, 'description', 'ai-with-model', '{}', 'possible', 'ai', 'test-model', 1),
        '%invalid_suggestion_write%', '(1) AI provenance cannot be forged');

    -- Only a decision may be changed, and it must be made by this member.
    perform pg_temp.expect_error(format(
        'update public.transaction_suggestions set payload = %L where id = %L',
        '{"changed":true}', v_id),
        '%invalid_suggestion_decision%', '(1) suggestion content is immutable');
    perform pg_temp.expect_error(format(
        'update public.transaction_suggestions set status = %L, decided_by = %L, decided_at = now() where id = %L',
        'rejected', v_other, v_id),
        '%invalid_suggestion_decision%', '(1) cannot forge decision author');
    update public.transaction_suggestions set status = 'rejected', decided_by = v_user, decided_at = now() where id = v_id;

    -- (2) shape checks
    perform pg_temp.expect_error(format('insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin) values (%L, %L, %L, %L, %L, %L, %L)',
        v_hh, v_tx, 'replenishment', 'e1', '{}', 'high', 'deterministic'), '%transaction_suggestions_unique%', '(2) same key twice');
    perform pg_temp.expect_error(format('insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin) values (%L, %L, %L, %L, %L, %L, %L)',
        v_hh, v_tx, 'replenishment', 'e2', '{}', 'high', 'ai'), '%invalid_suggestion_write%', '(2) ai without model');
    update public.transaction_suggestions set status = 'accepted', decided_by = v_user, decided_at = now() where id = v_id;
    get diagnostics v_count = row_count;
    if v_count <> 0 or (select status from public.transaction_suggestions where id = v_id) <> 'rejected' then
        raise exception '(2) rejected decisions are terminal';
    end if;
    perform pg_temp.expect_error(format('delete from public.transaction_suggestions where id = %L', v_id),
        '%permission denied%', '(2) rejected suggestions cannot be deleted');
    perform pg_temp.expect_error(format('insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin) values (%L, %L, %L, %L, %L, %L, %L)',
        v_hh, v_tx, 'unknown', 'e3', '{}', 'high', 'deterministic'), '%check%', '(2) unknown kind');

    -- The app's way to decide (recordDecision): create the row as pending if missing, then decide it.
    perform pg_temp.expect_error(format(
        'insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin, status, decided_by, decided_at) values (%L, %L, %L, %L, %L, %L, %L, %L, %L, now()) on conflict (transaction_id, kind, suggestion_key) do update set status = excluded.status',
        v_hh, v_tx, 'replenishment', 'app', '{}', 'high', 'deterministic', 'rejected', v_user),
        '%invalid_suggestion_write%', '(2) a decision cannot be inserted directly');
    for i in 1..2 loop
        insert into public.transaction_suggestions (household_id, transaction_id, kind, suggestion_key, payload, confidence, origin)
        values (v_hh, v_tx, 'replenishment', 'app', '{}', 'high', 'deterministic')
        on conflict (transaction_id, kind, suggestion_key) do nothing;
    end loop;
    update public.transaction_suggestions set status = 'rejected', decided_by = v_user, decided_at = now()
     where transaction_id = v_tx and kind = 'replenishment' and suggestion_key = 'app' and status = 'pending';
    get diagnostics v_count = row_count;
    if v_count <> 1 then raise exception '(2) app decision changed % rows, expected 1', v_count; end if;

    -- The service role can store AI provenance, and household members can only decide it.
    set local role postgres;
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'service_role')::text, true);
    set local role service_role;
    perform public.store_ai_transaction_suggestions(jsonb_build_array(jsonb_build_object(
        'household_id', v_hh,
        'transaction_id', null,
        'candidate_id', v_candidate,
        'kind', 'description',
        'suggestion_key', 'description:' || v_candidate::text,
        'payload', '{"description":"Purchase"}'::jsonb,
        'confidence', 'possible',
        'origin', 'ai',
        'model', 'test-model',
        'prompt_version', 1,
        'created_by', v_user
    )));
    select id into v_service_ai_id
      from public.transaction_suggestions
     where candidate_id = v_candidate and kind = 'description';
    if not exists (
      select 1 from public.transaction_suggestions
       where id = v_service_ai_id and origin = 'ai' and model = 'test-model' and prompt_version = 1
    ) then
      raise exception '(2) service AI provenance was not stored';
    end if;

    set local role postgres;
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;
    update public.transaction_suggestions
       set status = 'rejected', decided_by = v_user, decided_at = now()
     where id = v_service_ai_id;
    if (select status from public.transaction_suggestions where id = v_service_ai_id) <> 'rejected' then
      raise exception '(2) member could not decide AI suggestion';
    end if;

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
    if not exists (select 1 from public.transaction_suggestions where candidate_id = v_candidate) then
        raise exception '(4) candidate suggestion should survive unrelated transaction deletion';
    end if;

    raise notice 'transaction_suggestions: all checks passed';
end;
$$;

rollback;
