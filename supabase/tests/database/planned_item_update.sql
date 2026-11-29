-- Regression test for public.update_planned_item_with_destinations: editing
-- a custom_amount movement (one transfer split across several accounts)
-- must save atomically. The old three-request edit failed the deferred
-- destination-sum check right after deleting the destinations
-- ("Destination amounts (0.00) must sum exactly to ...") and left the item
-- amount committed without its destinations.
--
-- Builds its own user/household/accounts and rolls everything back.

begin;

do $$
declare
    v_user_id uuid := gen_random_uuid();
    v_other_user uuid := gen_random_uuid();
    v_household_id uuid;
    v_category uuid;
    v_src uuid;
    v_a uuid; v_b uuid; v_c uuid; v_d uuid; v_e uuid;
    v_item uuid;
    v_ids_before uuid[];
    v_ids_after uuid[];
    v_amount numeric;
    v_sum numeric;
    v_count int;
    v_name text;
    v_error_caught boolean;
    v_dest jsonb;
begin
    insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data, is_super_admin,
        confirmation_token, recovery_token, email_change_token_new, email_change
    ) values
    ('00000000-0000-0000-0000-000000000000', v_user_id, 'authenticated', 'authenticated',
     'planned-item-update-test@example.com', crypt('password123', gen_salt('bf')),
     now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_other_user, 'authenticated', 'authenticated',
     'planned-item-update-other@example.com', crypt('password123', gen_salt('bf')),
     now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', false, '', '', '', '');
    insert into public.profiles (id, email, full_name) values
        (v_user_id, 'planned-item-update-test@example.com', 'Planned Test'),
        (v_other_user, 'planned-item-update-other@example.com', 'Outsider')
    on conflict (id) do nothing;
    insert into public.households (name, owner_id) values ('Planned Update Household', v_user_id) returning id into v_household_id;
    insert into public.household_members (household_id, user_id, role, status) values (v_household_id, v_user_id, 'owner', 'accepted');
    insert into public.categories (household_id, name, type) values (v_household_id, 'Savings', 'account') returning id into v_category;
    insert into public.accounts (household_id, name, type, currency) values (v_household_id, 'Activo Bank', 'bank', 'EUR') returning id into v_src;
    insert into public.accounts (household_id, name, type, currency) values (v_household_id, 'Trade Republic R', 'savings', 'EUR') returning id into v_a;
    insert into public.accounts (household_id, name, type, currency) values (v_household_id, 'Trade Republic I', 'savings', 'EUR') returning id into v_b;
    insert into public.accounts (household_id, name, type, currency) values (v_household_id, 'Trading 212 R', 'savings', 'EUR') returning id into v_c;
    insert into public.accounts (household_id, name, type, currency) values (v_household_id, 'Trading 212 I', 'savings', 'EUR') returning id into v_d;
    insert into public.accounts (household_id, name, type, currency) values (v_household_id, 'New Pot', 'savings', 'EUR') returning id into v_e;

    perform set_config('request.jwt.claim.sub', v_user_id::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user_id, 'role', 'authenticated')::text, true);
    set local role authenticated;

    -- A movement of 4000 split 4 x 1000 (same shape as "Poupança casa Extra").
    insert into public.planned_items (household_id, name, direction, amount, source_account_id, category_id, allocation_mode, recurrence_type)
    values (v_household_id, 'Poupanca casa Extra', 'outflow', 4000, v_src, v_category, 'custom_amount', 'monthly')
    returning id into v_item;
    insert into public.planned_item_destinations (planned_item_id, destination_account_id, amount, sort_order) values
        (v_item, v_a, 1000, 0), (v_item, v_b, 1000, 1), (v_item, v_c, 1000, 2), (v_item, v_d, 1000, 3);
    set constraints all immediate;
    set constraints all deferred;
    select array_agg(id order by destination_account_id) into v_ids_before from public.planned_item_destinations where planned_item_id = v_item;

    -- ------------------------------------------------------------
    -- (a) Raise it to 5000 = 4 x 1250 in one call.
    -- ------------------------------------------------------------
    perform public.update_planned_item_with_destinations(
        v_item,
        jsonb_build_object('name', 'Poupanca casa Extra', 'amount', 5000, 'allocation_mode', 'custom_amount'),
        jsonb_build_array(
            jsonb_build_object('destination_account_id', v_a, 'amount', 1250, 'sort_order', 0),
            jsonb_build_object('destination_account_id', v_b, 'amount', 1250, 'sort_order', 1),
            jsonb_build_object('destination_account_id', v_c, 'amount', 1250, 'sort_order', 2),
            jsonb_build_object('destination_account_id', v_d, 'amount', 1250, 'sort_order', 3)
        )
    );
    set constraints all immediate;
    set constraints all deferred;
    select amount into v_amount from public.planned_items where id = v_item;
    select sum(amount), count(*) into v_sum, v_count from public.planned_item_destinations where planned_item_id = v_item;
    if v_amount <> 5000 or v_sum <> 5000 or v_count <> 4 then
        raise exception '(a) expected 5000 / 5000 / 4, got % / % / %', v_amount, v_sum, v_count;
    end if;
    select array_agg(id order by destination_account_id) into v_ids_after from public.planned_item_destinations where planned_item_id = v_item;
    if v_ids_after <> v_ids_before then
        raise exception '(a) destinations that stayed must keep their ids';
    end if;
    raise notice '(a) ok: amount raised atomically, destination ids kept';

    -- ------------------------------------------------------------
    -- (b) A set that doesn't add up fails as a whole: nothing changes.
    -- ------------------------------------------------------------
    v_error_caught := false;
    begin
        perform public.update_planned_item_with_destinations(
            v_item,
            jsonb_build_object('amount', 6000),
            jsonb_build_array(jsonb_build_object('destination_account_id', v_a, 'amount', 5000))
        );
        set constraints all immediate;
    exception when others then
        v_error_caught := true;
    end;
    set constraints all deferred;
    if not v_error_caught then raise exception '(b) a mismatched sum must be rejected'; end if;
    select amount into v_amount from public.planned_items where id = v_item;
    select sum(amount), count(*) into v_sum, v_count from public.planned_item_destinations where planned_item_id = v_item;
    if v_amount <> 5000 or v_sum <> 5000 or v_count <> 4 then
        raise exception '(b) a rejected edit must leave the item untouched, got % / % / %', v_amount, v_sum, v_count;
    end if;
    raise notice '(b) ok: rejected edit left no partial state';

    -- ------------------------------------------------------------
    -- (c) Replace one destination: D out, E in; A/B/C keep their ids.
    -- ------------------------------------------------------------
    perform public.update_planned_item_with_destinations(
        v_item,
        jsonb_build_object('amount', 5000),
        jsonb_build_array(
            jsonb_build_object('destination_account_id', v_a, 'amount', 2000, 'sort_order', 0),
            jsonb_build_object('destination_account_id', v_b, 'amount', 1000, 'sort_order', 1),
            jsonb_build_object('destination_account_id', v_c, 'amount', 1000, 'sort_order', 2),
            jsonb_build_object('destination_account_id', v_e, 'amount', 1000, 'sort_order', 3)
        )
    );
    set constraints all immediate;
    set constraints all deferred;
    select count(*) into v_count from public.planned_item_destinations where planned_item_id = v_item and destination_account_id = v_d;
    if v_count <> 0 then raise exception '(c) removed destination must be gone'; end if;
    select count(*) into v_count from public.planned_item_destinations
        where planned_item_id = v_item and id = any(v_ids_before) and destination_account_id in (v_a, v_b, v_c);
    if v_count <> 3 then raise exception '(c) kept destinations must keep their ids (got %)', v_count; end if;
    select amount into v_amount from public.planned_item_destinations where planned_item_id = v_item and destination_account_id = v_a;
    if v_amount <> 2000 then raise exception '(c) kept destination must take its new amount, got %', v_amount; end if;
    raise notice '(c) ok: destination swapped, others kept';

    -- ------------------------------------------------------------
    -- (d) null destinations = rename only; destinations untouched.
    -- ------------------------------------------------------------
    perform public.update_planned_item_with_destinations(v_item, jsonb_build_object('name', 'Renamed'), null);
    set constraints all immediate;
    set constraints all deferred;
    select name into v_name from public.planned_items where id = v_item;
    select count(*), sum(amount) into v_count, v_sum from public.planned_item_destinations where planned_item_id = v_item;
    if v_name <> 'Renamed' or v_count <> 4 or v_sum <> 5000 then
        raise exception '(d) expected rename only, got % / % / %', v_name, v_count, v_sum;
    end if;
    raise notice '(d) ok: rename leaves destinations alone';

    -- ------------------------------------------------------------
    -- (e) Protected columns in p_item are ignored.
    -- ------------------------------------------------------------
    perform public.update_planned_item_with_destinations(
        v_item, jsonb_build_object('household_id', gen_random_uuid(), 'created_by', v_other_user), null);
    select count(*) into v_count from public.planned_items where id = v_item and household_id = v_household_id;
    if v_count <> 1 then raise exception '(e) household_id must not be editable'; end if;
    raise notice '(e) ok: protected columns ignored';

    -- ------------------------------------------------------------
    -- (f) RLS: a user outside the household cannot edit it.
    -- ------------------------------------------------------------
    perform set_config('request.jwt.claim.sub', v_other_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_other_user, 'role', 'authenticated')::text, true);
    v_error_caught := false;
    begin
        perform public.update_planned_item_with_destinations(v_item, jsonb_build_object('name', 'Hijacked'), null);
    exception when others then
        v_error_caught := true;
    end;
    perform set_config('request.jwt.claim.sub', v_user_id::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user_id, 'role', 'authenticated')::text, true);
    select name into v_name from public.planned_items where id = v_item;
    if not v_error_caught or v_name <> 'Renamed' then
        raise exception '(f) an outsider must not edit the item (caught %, name %)', v_error_caught, v_name;
    end if;
    raise notice '(f) ok: outsider blocked by RLS';
end;
$$;

rollback;
