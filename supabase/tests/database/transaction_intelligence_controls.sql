-- AI shared-key quota, cache access and provider circuit controls.
-- All service operations run under the local service_role and roll back.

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
    v_household uuid;
    v_allowed boolean;
    v_open boolean;
    v_requests integer;
    v_input integer;
    v_output integer;
    v_reserved integer;
begin
    insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        created_at, updated_at, raw_app_meta_data, raw_user_meta_data, is_super_admin,
        confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
        '00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated',
        'ti-controls@example.com', crypt('password123', gen_salt('bf')), now(), now(), now(),
        '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', ''
    );
    insert into public.profiles (id, email, full_name)
    values (v_user, 'ti-controls@example.com', 'AI Controls')
    on conflict (id) do nothing;
    insert into public.households (name, owner_id)
    values ('AI Controls', v_user)
    returning id into v_household;

    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'service_role')::text, true);
    set local role service_role;

    v_allowed := public.reserve_ai_usage(v_user, current_date, 1, 1000, 300);
    if not v_allowed then raise exception '(quota) first reservation was refused'; end if;
    v_allowed := public.reserve_ai_usage(v_user, current_date, 1, 1000, 1);
    if v_allowed then raise exception '(quota) request cap was not enforced'; end if;
    perform public.record_ai_usage(v_user, current_date, 300, 120, 50);

    v_allowed := public.reserve_ai_usage(v_user, current_date, 2, 170, 1);
    if v_allowed then raise exception '(quota) token cap ignored actual usage'; end if;
    v_allowed := public.reserve_ai_usage(v_user, current_date, 2, 200, 1);
    if not v_allowed then raise exception '(quota) available request/token capacity was refused'; end if;
    perform public.record_ai_usage(v_user, current_date, 1, 10, 20);
    select requests, input_tokens, output_tokens, reserved_tokens
      into v_requests, v_input, v_output, v_reserved
      from public.ai_usage_daily where user_id = v_user and day = current_date;
    if v_requests <> 2 or v_input <> 130 or v_output <> 70 or v_reserved <> 0 then
        raise exception '(quota) expected 2 requests / 130 input / 70 output / 0 reserved, got % / % / % / %',
          v_requests, v_input, v_output, v_reserved;
    end if;

    v_open := public.ai_provider_circuit_open();
    if v_open then raise exception '(circuit) newly initialized circuit is open'; end if;
    perform public.record_ai_provider_outcome(false, true, 2, 3600);
    perform public.record_ai_provider_outcome(false, true, 2, 3600);
    v_open := public.ai_provider_circuit_open();
    if not v_open then raise exception '(circuit) consecutive provider failures did not open circuit'; end if;
    perform public.record_ai_provider_outcome(true, false, 2, 3600);
    v_open := public.ai_provider_circuit_open();
    if v_open then raise exception '(circuit) success did not close circuit'; end if;

    insert into public.transaction_intelligence_cache (
        household_id, cache_key, response, model, prompt_version, expires_at
    ) values (
        v_household, repeat('a', 64), '[]'::jsonb, 'test-model', 1, now() + interval '1 day'
    );

    set local role postgres;
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select requests into v_requests
      from public.ai_usage_daily where user_id = v_user and day = current_date;
    if v_requests <> 2 then raise exception '(quota) owner cannot read own usage'; end if;
    perform pg_temp.expect_error(
      'select * from public.transaction_intelligence_cache',
      '%permission denied%', '(cache) cache is service-only');
    perform pg_temp.expect_error(
      format('select public.reserve_ai_usage(%L, current_date, 2, 200, 1)', v_user),
      '%permission denied%', '(quota) reservation RPC is service-only');

    raise notice 'transaction_intelligence_controls.sql: all checks passed';
end;
$$;

rollback;
