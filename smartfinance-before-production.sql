


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";






CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "extensions";






COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE TYPE "public"."account_type" AS ENUM (
    'cash',
    'bank',
    'credit_card',
    'savings',
    'investment',
    'ppr'
);


ALTER TYPE "public"."account_type" OWNER TO "postgres";


CREATE TYPE "public"."budget_rule_allocation_mode" AS ENUM (
    'equal_split',
    'custom'
);


ALTER TYPE "public"."budget_rule_allocation_mode" OWNER TO "postgres";


CREATE TYPE "public"."category_type" AS ENUM (
    'income',
    'expense',
    'account'
);


ALTER TYPE "public"."category_type" OWNER TO "postgres";


CREATE TYPE "public"."currency_code" AS ENUM (
    'EUR',
    'USD',
    'GBP'
);


ALTER TYPE "public"."currency_code" OWNER TO "postgres";


CREATE TYPE "public"."excess_cash_distribution_method" AS ENUM (
    'even_split'
);


ALTER TYPE "public"."excess_cash_distribution_method" OWNER TO "postgres";


CREATE TYPE "public"."household_income_mode" AS ENUM (
    'shared',
    'individual'
);


ALTER TYPE "public"."household_income_mode" OWNER TO "postgres";


CREATE TYPE "public"."household_member_status" AS ENUM (
    'pending',
    'accepted'
);


ALTER TYPE "public"."household_member_status" OWNER TO "postgres";


CREATE TYPE "public"."household_role" AS ENUM (
    'owner',
    'admin',
    'member'
);


ALTER TYPE "public"."household_role" OWNER TO "postgres";


CREATE TYPE "public"."monthly_budget_period_status" AS ENUM (
    'open',
    'committed',
    'closed'
);


ALTER TYPE "public"."monthly_budget_period_status" OWNER TO "postgres";


CREATE TYPE "public"."monthly_budget_run_status" AS ENUM (
    'draft',
    'confirmed',
    'cancelled'
);


ALTER TYPE "public"."monthly_budget_run_status" OWNER TO "postgres";


CREATE TYPE "public"."monthly_budget_section" AS ENUM (
    'income',
    'savings',
    'pots',
    'investments',
    'ppr',
    'remaining_cash'
);


ALTER TYPE "public"."monthly_budget_section" OWNER TO "postgres";


CREATE TYPE "public"."planned_item_allocation_mode" AS ENUM (
    'single',
    'equal_split',
    'custom_amount',
    'custom_percent'
);


ALTER TYPE "public"."planned_item_allocation_mode" OWNER TO "postgres";


CREATE TYPE "public"."planned_item_direction" AS ENUM (
    'outflow',
    'inflow'
);


ALTER TYPE "public"."planned_item_direction" OWNER TO "postgres";


CREATE TYPE "public"."planned_item_occurrence_status" AS ENUM (
    'planned',
    'confirmed',
    'matched',
    'skipped',
    'cancelled'
);


ALTER TYPE "public"."planned_item_occurrence_status" OWNER TO "postgres";


CREATE TYPE "public"."planned_item_recurrence_type" AS ENUM (
    'monthly',
    'specific_months',
    'interval',
    'one_time'
);


ALTER TYPE "public"."planned_item_recurrence_type" OWNER TO "postgres";


CREATE TYPE "public"."planned_item_transaction_role" AS ENUM (
    'plain_expense',
    'transfer_source',
    'transfer_destination',
    'income'
);


ALTER TYPE "public"."planned_item_transaction_role" OWNER TO "postgres";


CREATE TYPE "public"."recurring_end_condition" AS ENUM (
    'never',
    'count',
    'date'
);


ALTER TYPE "public"."recurring_end_condition" OWNER TO "postgres";


CREATE TYPE "public"."recurring_execution_status" AS ENUM (
    'pending',
    'completed',
    'skipped',
    'failed'
);


ALTER TYPE "public"."recurring_execution_status" OWNER TO "postgres";


CREATE TYPE "public"."recurring_expense_kind" AS ENUM (
    'subscription',
    'bill',
    'other'
);


ALTER TYPE "public"."recurring_expense_kind" OWNER TO "postgres";


CREATE TYPE "public"."recurring_expense_recurrence_type" AS ENUM (
    'monthly',
    'specific_months',
    'interval',
    'one_time'
);


ALTER TYPE "public"."recurring_expense_recurrence_type" OWNER TO "postgres";


CREATE TYPE "public"."recurring_frequency" AS ENUM (
    'daily',
    'weekly',
    'monthly',
    'yearly',
    'custom'
);


ALTER TYPE "public"."recurring_frequency" OWNER TO "postgres";


CREATE TYPE "public"."recurring_rule_kind" AS ENUM (
    'transaction',
    'transfer'
);


ALTER TYPE "public"."recurring_rule_kind" OWNER TO "postgres";


CREATE TYPE "public"."remaining_cash_strategy" AS ENUM (
    'keep',
    'fixed'
);


ALTER TYPE "public"."remaining_cash_strategy" OWNER TO "postgres";


CREATE TYPE "public"."replenishment_source_kind" AS ENUM (
    'account',
    'pot'
);


ALTER TYPE "public"."replenishment_source_kind" OWNER TO "postgres";


CREATE TYPE "public"."transaction_type" AS ENUM (
    'income',
    'expense'
);


ALTER TYPE "public"."transaction_type" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."accept_household_invitation"("p_token" "text") RETURNS TABLE("household_id" "uuid", "role" "public"."household_role")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_user_id uuid := auth.uid();
    v_email text;
    v_invite public.household_invitations%rowtype;
begin
    if v_user_id is null then
        raise exception 'You must be authenticated to accept an invitation.';
    end if;

    select p.email into v_email
    from public.profiles p
    where p.id = v_user_id;

    if v_email is null then
        select coalesce(au.email, au.id::text || '@local.invalid')
        into v_email
        from auth.users au
        where au.id = v_user_id;
    end if;

    if v_email is null then
        raise exception 'Profile/email not found for authenticated user.';
    end if;

    -- Ensure profile row exists (invited users may not have signed up via trigger)
    insert into public.profiles (id, email, full_name, avatar_url)
    select
        au.id,
        coalesce(au.email, au.id::text || '@local.invalid'),
        coalesce(au.raw_user_meta_data->>'full_name', au.raw_user_meta_data->>'name'),
        au.raw_user_meta_data->>'avatar_url'
    from auth.users au
    where au.id = v_user_id
    on conflict (id) do nothing;

    select hi.* into v_invite
    from public.household_invitations hi
    where hi.token = p_token
      and hi.accepted_at is null
      and (hi.expires_at is null or hi.expires_at > now())
    limit 1
    for update;

    if not found then
        raise exception 'Invitation not found or expired.';
    end if;

    if lower(v_invite.email) <> lower(v_email) then
        raise exception 'This invitation does not belong to your account email.';
    end if;

    insert into public.household_members (
        household_id, user_id, role, status, joined_at
    )
    values (
        v_invite.household_id, v_user_id, v_invite.role, 'accepted', now()
    )
    on conflict on constraint household_members_pkey
    do update set
        role = excluded.role,
        status = 'accepted',
        joined_at = coalesce(public.household_members.joined_at, now());

    update public.household_invitations
    set accepted_at = now()
    where id = v_invite.id;

    return query
    select v_invite.household_id, v_invite.role;
end;
$$;


ALTER FUNCTION "public"."accept_household_invitation"("p_token" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."account_running_balance"("p_account_id" "uuid", "p_transaction_date" timestamp with time zone, "p_created_at" timestamp with time zone, "p_transaction_id" "uuid", "p_allocation_id" "uuid" DEFAULT NULL::"uuid") RETURNS numeric
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  with account as (
    select a.id, a.initial_balance
    from public.accounts a
    where a.id = p_account_id
  ),
  direct_legs as (
    select
      t.id as transaction_id,
      t.id as movement_id,
      t.type::text as movement_kind,
      t.amount,
      t.transaction_date,
      t.created_at
    from public.transactions t
    where t.account_id = p_account_id
      and t.is_split = false
  ),
  split_legs as (
    select
      t.id as transaction_id,
      ta.id as movement_id,
      t.type::text as movement_kind,
      ta.amount,
      t.transaction_date,
      t.created_at
    from public.transaction_allocations ta
    join public.transactions t on t.id = ta.transaction_id
    where ta.account_id = p_account_id
  ),
  legs as (
    select * from direct_legs
    union all
    select * from split_legs
  )
  select
    account.initial_balance
    + coalesce(sum(
        case when legs.movement_kind = 'income' then legs.amount else -legs.amount end
      ), 0)
  from account
  left join legs
    on (legs.transaction_date, legs.created_at, legs.transaction_id, legs.movement_id)
     <= (p_transaction_date, p_created_at, p_transaction_id, coalesce(p_allocation_id, p_transaction_id))
  group by account.initial_balance;
$$;


ALTER FUNCTION "public"."account_running_balance"("p_account_id" "uuid", "p_transaction_date" timestamp with time zone, "p_created_at" timestamp with time zone, "p_transaction_id" "uuid", "p_allocation_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."account_running_balance"("p_account_id" "uuid", "p_transaction_date" timestamp with time zone, "p_created_at" timestamp with time zone, "p_transaction_id" "uuid", "p_allocation_id" "uuid") IS 'One account''s balance immediately after a given point in its ledger (direct non-split transactions UNION its transaction_allocations legs, ordered by transaction_date/created_at/transaction_id, with p_allocation_id as the split-leg tiebreak -- null means "a whole non-split transaction", matching balance_after_transaction()''s own row). Shared by balance_after_transaction() and list_transaction_movements'' per-allocation running_balance.';


SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."feedback_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "feedback_id" "uuid" NOT NULL,
    "author_id" "uuid" NOT NULL,
    "message_type" "text" DEFAULT 'reply'::"text" NOT NULL,
    "is_admin_reply" boolean DEFAULT false NOT NULL,
    "body" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "edited_at" timestamp with time zone,
    CONSTRAINT "feedback_messages_body_check" CHECK ((("char_length"("btrim"("body")) >= 1) AND ("char_length"("btrim"("body")) <= 5000))),
    CONSTRAINT "feedback_messages_check" CHECK ((("edited_at" IS NULL) OR ("edited_at" >= "created_at"))),
    CONSTRAINT "feedback_messages_message_type_check" CHECK (("message_type" = ANY (ARRAY['reply'::"text", 'internal_note'::"text"])))
);


ALTER TABLE "public"."feedback_messages" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."add_feedback_message"("p_feedback_id" "uuid", "p_body" "text") RETURNS "public"."feedback_messages"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_result jsonb;
begin
    v_result := public.add_feedback_reply(
        p_feedback_id,
        encode(gen_random_bytes(16), 'hex'),
        p_body,
        false
    );
    return jsonb_populate_record(null::public.feedback_messages, v_result);
end;
$$;


ALTER FUNCTION "public"."add_feedback_message"("p_feedback_id" "uuid", "p_body" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."add_feedback_reply"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_body" "text", "p_internal" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_actor uuid := auth.uid();
    v_feedback public.app_feedback%rowtype;
    v_message public.feedback_messages%rowtype;
    v_response jsonb;
    v_is_admin boolean;
begin
    if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    perform public.assert_feedback_idempotency_key(p_idempotency_key);
    perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':reply:' || p_idempotency_key, 0));

    select response into v_response from public.feedback_rpc_requests
    where actor_id = v_actor and operation = 'reply' and idempotency_key = p_idempotency_key;
    if found then return v_response; end if;

    v_is_admin := public.is_platform_admin();
    select * into v_feedback from public.app_feedback where id = p_feedback_id for update;
    if not found or (not v_is_admin and v_feedback.user_id <> v_actor) then
        raise exception 'Feedback not found' using errcode = 'P0002';
    end if;
    if p_internal and not v_is_admin then
        raise exception 'Only platform admins can add internal notes' using errcode = '42501';
    end if;
    if v_feedback.status = 'withdrawn'
       or (not v_is_admin and v_feedback.status in ('resolved', 'closed', 'rejected')) then
        raise exception 'Replies are closed for this feedback' using errcode = 'P0001';
    end if;

    perform public.consume_feedback_rate_limit(
        v_actor,
        case when v_is_admin then 'admin_reply' else 'author_reply' end,
        case when v_is_admin then 120 else 30 end,
        interval '1 hour'
    );

    insert into public.feedback_messages(feedback_id, author_id, message_type, is_admin_reply, body)
    values (
        p_feedback_id, v_actor,
        case when p_internal then 'internal_note' else 'reply' end,
        v_is_admin and not p_internal,
        btrim(p_body)
    ) returning * into v_message;

    update public.app_feedback set last_activity_at = now() where id = p_feedback_id;

    insert into public.feedback_events(
        feedback_id, actor_id, event_type, metadata, visible_to_author
    ) values (
        p_feedback_id, v_actor,
        case when p_internal then 'internal_note_added' else 'message_added' end,
        jsonb_build_object('message_id', v_message.id),
        not p_internal
    );

    -- Only an admin's public reply alerts the feedback author.
    if v_is_admin and not p_internal and v_feedback.user_id <> v_actor then
        perform public.notify_feedback_recipient(
            v_feedback.user_id,
            'feedback_reply',
            'New reply to your feedback',
            left(v_message.body, 240),
            jsonb_build_object('feedback_id', p_feedback_id, 'message_id', v_message.id),
            'feedback:reply:' || v_message.id::text || ':author:' || v_feedback.user_id::text
        );
    end if;

    v_response := to_jsonb(v_message);
    insert into public.feedback_rpc_requests(actor_id, operation, idempotency_key, response)
    values (v_actor, 'reply', p_idempotency_key, v_response);
    return v_response;
end;
$$;


ALTER FUNCTION "public"."add_feedback_reply"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_body" "text", "p_internal" boolean) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."app_feedback" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "category" "text" NOT NULL,
    "title" "text" NOT NULL,
    "description" "text" NOT NULL,
    "status" "text" DEFAULT 'submitted'::"text" NOT NULL,
    "priority" "text" DEFAULT 'normal'::"text" NOT NULL,
    "assigned_to" "uuid",
    "resolved_in_release_id" "uuid",
    "app_version" "text",
    "platform" "text",
    "app_context" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "idempotency_key" "text" NOT NULL,
    "withdrawn_at" timestamp with time zone,
    "resolved_at" timestamp with time zone,
    "closed_at" timestamp with time zone,
    "last_activity_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "app_feedback_app_context_check" CHECK (("jsonb_typeof"("app_context") = 'object'::"text")),
    CONSTRAINT "app_feedback_app_context_check1" CHECK (("octet_length"(("app_context")::"text") <= 16384)),
    CONSTRAINT "app_feedback_app_version_check" CHECK ((("app_version" IS NULL) OR (("char_length"("btrim"("app_version")) >= 1) AND ("char_length"("btrim"("app_version")) <= 64)))),
    CONSTRAINT "app_feedback_category_check" CHECK (("category" = ANY (ARRAY['bug'::"text", 'feature_request'::"text", 'feature'::"text", 'improvement'::"text", 'question'::"text", 'other'::"text"]))),
    CONSTRAINT "app_feedback_check" CHECK ((("withdrawn_at" IS NULL) OR ("status" = ANY (ARRAY['withdrawn'::"text", 'closed'::"text"])))),
    CONSTRAINT "app_feedback_check1" CHECK ((("status" = 'resolved'::"text") OR ("resolved_at" IS NULL))),
    CONSTRAINT "app_feedback_description_check" CHECK ((("char_length"("btrim"("description")) >= 1) AND ("char_length"("btrim"("description")) <= 10000))),
    CONSTRAINT "app_feedback_idempotency_key_check" CHECK ((("char_length"("idempotency_key") >= 8) AND ("char_length"("idempotency_key") <= 128))),
    CONSTRAINT "app_feedback_platform_check" CHECK ((("platform" IS NULL) OR ("platform" = ANY (ARRAY['android'::"text", 'ios'::"text", 'web'::"text"])))),
    CONSTRAINT "app_feedback_priority_check" CHECK (("priority" = ANY (ARRAY['low'::"text", 'normal'::"text", 'high'::"text", 'urgent'::"text"]))),
    CONSTRAINT "app_feedback_status_check" CHECK (("status" = ANY (ARRAY['submitted'::"text", 'under_review'::"text", 'planned'::"text", 'in_progress'::"text", 'resolved'::"text", 'closed'::"text", 'triaged'::"text", 'waiting_for_user'::"text", 'rejected'::"text", 'withdrawn'::"text"]))),
    CONSTRAINT "app_feedback_title_check" CHECK ((("char_length"("btrim"("title")) >= 1) AND ("char_length"("btrim"("title")) <= 160)))
);


ALTER TABLE "public"."app_feedback" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_assign_feedback"("p_feedback_id" "uuid", "p_admin_id" "uuid") RETURNS "public"."app_feedback"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_current public.app_feedback%rowtype;
    v_result jsonb;
begin
    if not public.is_platform_admin() then
        raise exception 'Platform administrator access required' using errcode = '42501';
    end if;
    select * into v_current from public.app_feedback where id = p_feedback_id;
    if not found then raise exception 'Feedback not found' using errcode = 'P0002'; end if;
    if v_current.assigned_to is not distinct from p_admin_id then return v_current; end if;

    v_result := public.admin_update_app_feedback(
        p_feedback_id,
        md5(
            auth.uid()::text || ':assign:' || p_feedback_id::text || ':' ||
            coalesce(v_current.assigned_to::text, 'none') || ':' || coalesce(p_admin_id::text, 'none')
        ),
        null, null, p_admin_id, p_admin_id is null, null, false
    );
    return jsonb_populate_record(null::public.app_feedback, v_result);
end;
$$;


ALTER FUNCTION "public"."admin_assign_feedback"("p_feedback_id" "uuid", "p_admin_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_create_app_release"("p_idempotency_key" "text", "p_version" "text", "p_platform" "text" DEFAULT 'all'::"text", "p_status" "text" DEFAULT 'draft'::"text", "p_title" "text" DEFAULT NULL::"text", "p_release_notes" "text" DEFAULT NULL::"text", "p_released_at" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_actor uuid := auth.uid();
    v_release public.app_releases%rowtype;
    v_response jsonb;
begin
    if v_actor is null or not public.is_platform_admin() then
        raise exception 'Platform administrator access required' using errcode = '42501';
    end if;
    perform public.assert_feedback_idempotency_key(p_idempotency_key);
    perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':create_release:' || p_idempotency_key, 0));

    select response into v_response from public.feedback_rpc_requests
    where actor_id = v_actor and operation = 'create_release' and idempotency_key = p_idempotency_key;
    if found then return v_response; end if;

    insert into public.app_releases(
        version, platform, status, title, release_notes, is_active, released_at, created_by
    ) values (
        btrim(p_version), p_platform, p_status, nullif(btrim(p_title), ''),
        p_release_notes, p_status = 'published',
        case when p_status = 'published' then coalesce(p_released_at, now()) else p_released_at end,
        v_actor
    ) returning * into v_release;

    v_response := to_jsonb(v_release);
    insert into public.feedback_rpc_requests(actor_id, operation, idempotency_key, response)
    values (v_actor, 'create_release', p_idempotency_key, v_response);
    return v_response;
end;
$$;


ALTER FUNCTION "public"."admin_create_app_release"("p_idempotency_key" "text", "p_version" "text", "p_platform" "text", "p_status" "text", "p_title" "text", "p_release_notes" "text", "p_released_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_set_feedback_priority"("p_feedback_id" "uuid", "p_priority" "text") RETURNS "public"."app_feedback"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_current public.app_feedback%rowtype;
    v_result jsonb;
begin
    if not public.is_platform_admin() then
        raise exception 'Platform administrator access required' using errcode = '42501';
    end if;
    select * into v_current from public.app_feedback where id = p_feedback_id;
    if not found then raise exception 'Feedback not found' using errcode = 'P0002'; end if;
    if v_current.priority = p_priority then return v_current; end if;

    v_result := public.admin_update_app_feedback(
        p_feedback_id,
        md5(auth.uid()::text || ':priority:' || p_feedback_id::text || ':' || v_current.priority || ':' || p_priority),
        null, p_priority, null, false, null, false
    );
    return jsonb_populate_record(null::public.app_feedback, v_result);
end;
$$;


ALTER FUNCTION "public"."admin_set_feedback_priority"("p_feedback_id" "uuid", "p_priority" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_status" "text" DEFAULT NULL::"text", "p_priority" "text" DEFAULT NULL::"text", "p_assigned_admin_id" "uuid" DEFAULT NULL::"uuid", "p_clear_assignment" boolean DEFAULT false, "p_resolved_in_release_id" "uuid" DEFAULT NULL::"uuid", "p_clear_release" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_actor uuid := auth.uid();
    v_feedback public.app_feedback%rowtype;
    v_response jsonb;
    v_event_id uuid;
    v_old_status text;
    v_status_changed boolean := false;
begin
    if v_actor is null or not public.is_platform_admin() then
        raise exception 'Platform administrator access required' using errcode = '42501';
    end if;
    perform public.assert_feedback_idempotency_key(p_idempotency_key);
    perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':admin_update:' || p_idempotency_key, 0));

    select response into v_response from public.feedback_rpc_requests
    where actor_id = v_actor and operation = 'admin_update' and idempotency_key = p_idempotency_key;
    if found then return v_response; end if;

    select * into v_feedback from public.app_feedback where id = p_feedback_id for update;
    if not found then raise exception 'Feedback not found' using errcode = 'P0002'; end if;
    if v_feedback.status = 'withdrawn' then
        raise exception 'Withdrawn feedback cannot re-enter the admin workflow' using errcode = 'P0001';
    end if;
    if p_status is null and p_priority is null
       and p_assigned_admin_id is null and not p_clear_assignment
       and p_resolved_in_release_id is null and not p_clear_release then
        raise exception 'At least one workflow field is required' using errcode = '22023';
    end if;
    if (p_assigned_admin_id is not null and p_clear_assignment)
       or (p_resolved_in_release_id is not null and p_clear_release) then
        raise exception 'A workflow relation cannot be set and cleared together' using errcode = '22023';
    end if;
    if p_assigned_admin_id is not null and not exists (
        select 1 from public.platform_admins
        where user_id = p_assigned_admin_id and is_active
    ) then
        raise exception 'Assigned administrator is not active' using errcode = '22023';
    end if;
    if p_resolved_in_release_id is not null and not exists (
        select 1 from public.app_releases where id = p_resolved_in_release_id
    ) then
        raise exception 'Release not found' using errcode = '22023';
    end if;

    v_old_status := v_feedback.status;
    v_status_changed := p_status is not null and p_status <> v_old_status;

    if v_status_changed and not (
        (v_old_status = 'submitted' and p_status in ('under_review', 'planned', 'in_progress', 'closed', 'triaged', 'rejected'))
        or (v_old_status = 'under_review' and p_status in ('planned', 'in_progress', 'resolved', 'closed'))
        or (v_old_status = 'planned' and p_status in ('under_review', 'in_progress', 'resolved', 'closed'))
        or (v_old_status = 'in_progress' and p_status in ('under_review', 'planned', 'resolved', 'closed', 'waiting_for_user', 'rejected'))
        or (v_old_status in ('resolved', 'closed') and p_status in ('under_review', 'planned', 'in_progress'))
        or (v_old_status = 'triaged' and p_status in ('in_progress', 'waiting_for_user', 'resolved', 'rejected'))
        or (v_old_status = 'waiting_for_user' and p_status in ('in_progress', 'resolved', 'rejected'))
        or (v_old_status in ('resolved', 'rejected') and p_status in ('triaged', 'in_progress'))
    ) then
        raise exception 'Invalid feedback status transition: % to %', v_old_status, p_status
            using errcode = '22023';
    end if;

    update public.app_feedback
    set status = coalesce(p_status, status),
        priority = coalesce(p_priority, priority),
        assigned_to = case
            when p_clear_assignment then null
            else coalesce(p_assigned_admin_id, assigned_to)
        end,
        resolved_in_release_id = case
            when p_clear_release then null
            else coalesce(p_resolved_in_release_id, resolved_in_release_id)
        end,
        resolved_at = case
            when p_status = 'resolved' then now()
            when p_status is not null and p_status <> 'resolved' then null
            else resolved_at
        end,
        closed_at = case
            when p_status = 'closed' then now()
            when p_status is not null and p_status <> 'closed' then null
            else closed_at
        end,
        withdrawn_at = case when p_status is not null then null else withdrawn_at end,
        last_activity_at = now()
    where id = p_feedback_id
    returning * into v_feedback;

    insert into public.feedback_events(
        feedback_id, actor_id, event_type, from_value, to_value, metadata
    ) values (
        p_feedback_id,
        v_actor,
        case
            when v_status_changed then 'status_changed'
            when p_priority is not null then 'priority_changed'
            when p_assigned_admin_id is not null or p_clear_assignment then 'assigned'
            else 'admin_updated'
        end,
        case when v_status_changed then v_old_status else null end,
        case when v_status_changed then v_feedback.status else null end,
        jsonb_strip_nulls(jsonb_build_object(
            'priority', p_priority,
            'assigned_admin_id', p_assigned_admin_id,
            'assignment_cleared', case when p_clear_assignment then true else null end,
            'resolved_in_release_id', p_resolved_in_release_id,
            'release_cleared', case when p_clear_release then true else null end
        ))
    ) returning id into v_event_id;

    -- Workflow status alerts are always author-only.
    if v_status_changed and v_feedback.user_id <> v_actor then
        perform public.notify_feedback_recipient(
            v_feedback.user_id,
            'feedback_status_changed',
            'Feedback status updated',
            'Your feedback is now ' || replace(v_feedback.status, '_', ' ') || '.',
            jsonb_build_object(
                'feedback_id', p_feedback_id,
                'status', v_feedback.status,
                'release_id', v_feedback.resolved_in_release_id
            ),
            'feedback:status:' || v_event_id::text || ':author:' || v_feedback.user_id::text
        );
    end if;

    v_response := to_jsonb(v_feedback);
    insert into public.feedback_rpc_requests(actor_id, operation, idempotency_key, response)
    values (v_actor, 'admin_update', p_idempotency_key, v_response);
    return v_response;
end;
$$;


ALTER FUNCTION "public"."admin_update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_status" "text", "p_priority" "text", "p_assigned_admin_id" "uuid", "p_clear_assignment" boolean, "p_resolved_in_release_id" "uuid", "p_clear_release" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_update_app_release"("p_release_id" "uuid", "p_idempotency_key" "text", "p_status" "text" DEFAULT NULL::"text", "p_title" "text" DEFAULT NULL::"text", "p_release_notes" "text" DEFAULT NULL::"text", "p_released_at" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_actor uuid := auth.uid();
    v_release public.app_releases%rowtype;
    v_response jsonb;
begin
    if v_actor is null or not public.is_platform_admin() then
        raise exception 'Platform administrator access required' using errcode = '42501';
    end if;
    perform public.assert_feedback_idempotency_key(p_idempotency_key);
    perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':update_release:' || p_idempotency_key, 0));

    select response into v_response from public.feedback_rpc_requests
    where actor_id = v_actor and operation = 'update_release' and idempotency_key = p_idempotency_key;
    if found then return v_response; end if;
    if p_status is null and p_title is null and p_release_notes is null and p_released_at is null then
        raise exception 'At least one release field is required' using errcode = '22023';
    end if;

    update public.app_releases
    set status = coalesce(p_status, status),
        is_active = case
            when p_status is null then is_active
            else p_status = 'published'
        end,
        title = case when p_title is null then title else nullif(btrim(p_title), '') end,
        release_notes = coalesce(p_release_notes, release_notes),
        released_at = case
            when p_released_at is not null then p_released_at
            when p_status = 'published' then coalesce(released_at, now())
            else released_at
        end
    where id = p_release_id
    returning * into v_release;
    if not found then raise exception 'Release not found' using errcode = 'P0002'; end if;

    v_response := to_jsonb(v_release);
    insert into public.feedback_rpc_requests(actor_id, operation, idempotency_key, response)
    values (v_actor, 'update_release', p_idempotency_key, v_response);
    return v_response;
end;
$$;


ALTER FUNCTION "public"."admin_update_app_release"("p_release_id" "uuid", "p_idempotency_key" "text", "p_status" "text", "p_title" "text", "p_release_notes" "text", "p_released_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_update_feedback_status"("p_feedback_id" "uuid", "p_status" "text") RETURNS "public"."app_feedback"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_current public.app_feedback%rowtype;
    v_result jsonb;
begin
    if not public.is_platform_admin() then
        raise exception 'Platform administrator access required' using errcode = '42501';
    end if;
    select * into v_current from public.app_feedback where id = p_feedback_id;
    if not found then raise exception 'Feedback not found' using errcode = 'P0002'; end if;
    if v_current.status = p_status then return v_current; end if;

    v_result := public.admin_update_app_feedback(
        p_feedback_id,
        md5(auth.uid()::text || ':status:' || p_feedback_id::text || ':' || v_current.status || ':' || p_status),
        p_status, null, null, false, null, false
    );
    return jsonb_populate_record(null::public.app_feedback, v_result);
end;
$$;


ALTER FUNCTION "public"."admin_update_feedback_status"("p_feedback_id" "uuid", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."ai_provider_circuit_open"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce((
    select c.opened_until > now()
      from public.ai_provider_circuit c
     where c.provider = 'groq'
  ), false);
$$;


ALTER FUNCTION "public"."ai_provider_circuit_open"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."apply_default_categories"("p_household_id" "uuid", "p_locale" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_lang text;
    v_locale text := p_locale;
    r record;
    v_target text;
    v_names text[];
    v_parent uuid;
    v_canonical uuid;
    v_dup uuid;
    v_claimed uuid[] := array[]::uuid[];
    v_ids jsonb := '{}'::jsonb;
begin
    if p_household_id is null
       or not exists (select 1 from public.households where id = p_household_id) then
        return;
    end if;

    -- Serialize concurrent runs for the same household.
    perform pg_advisory_xact_lock(hashtext('apply_default_categories'), hashtext(p_household_id::text));

    if v_locale is null then
        select p.locale into v_locale
          from public.households h
          join public.profiles p on p.id = h.owner_id
         where h.id = p_household_id;
    end if;
    v_lang := case when lower(coalesce(v_locale, '')) like 'pt%' then 'pt' else 'en' end;

    -- Parents first, so every subcategory can resolve its parent's id.
    for r in
        select * from public.default_category_catalog() c
         order by (c.parent_key is not null), c.type, c.sort_order
    loop
        v_target := case when v_lang = 'pt' then r.name_pt else r.name_en end;
        v_names := array[lower(r.name_en), lower(r.name_pt)]
                   || coalesce((select array_agg(lower(a)) from unnest(r.aliases) as a), array[]::text[]);
        v_parent := case when r.parent_key is null then null else (v_ids ->> r.parent_key)::uuid end;

        -- Best existing match: exact name in the household's language, then
        -- the other language, then an alias; active before archived; older first.
        v_canonical := null;
        select c.id
          into v_canonical
          from public.categories c
         where c.household_id = p_household_id
           and c.type = r.type
           and lower(btrim(c.name)) = any (v_names)
           and not (c.id = any (v_claimed))
         order by (lower(btrim(c.name)) = lower(v_target)) desc,
                  (lower(btrim(c.name)) in (lower(r.name_en), lower(r.name_pt))) desc,
                  c.is_archived asc,
                  c.is_default desc,
                  c.created_at asc
         limit 1;

        if v_canonical is null then
            insert into public.categories (household_id, name, type, icon, parent_id, is_default, sort_order)
            values (p_household_id, v_target, r.type, r.icon, v_parent, true, r.sort_order)
            on conflict (household_id, type, name) do nothing
            returning id into v_canonical;

            if v_canonical is null then
                raise exception 'Default category "%" collides with another existing category.', v_target;
            end if;
        else
            -- Fold any other matches into the kept row.
            for v_dup in
                select c.id
                  from public.categories c
                 where c.household_id = p_household_id
                   and c.type = r.type
                   and lower(btrim(c.name)) = any (v_names)
                   and c.id <> v_canonical
                   and not (c.id = any (v_claimed))
            loop
                perform public.merge_category_into(v_dup, v_canonical);
            end loop;

            update public.categories c
               set name = case
                       when exists (
                           select 1 from public.categories o
                            where o.household_id = p_household_id
                              and o.type = r.type
                              and o.id <> v_canonical
                              and lower(o.name) = lower(v_target)
                       ) then c.name
                       else v_target
                   end,
                   icon = r.icon,
                   parent_id = v_parent,
                   sort_order = r.sort_order,
                   is_default = true
             where c.id = v_canonical;
        end if;

        -- Keep the tree two levels deep: if a row became a subcategory, any
        -- children it had (e.g. custom subs under the old flat "Restaurants")
        -- move up to its new parent.
        if v_parent is not null then
            update public.categories
               set parent_id = v_parent
             where parent_id = v_canonical;
        end if;

        v_claimed := v_claimed || v_canonical;
        v_ids := v_ids || jsonb_build_object(r.key, v_canonical);
    end loop;
end;
$$;


ALTER FUNCTION "public"."apply_default_categories"("p_household_id" "uuid", "p_locale" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."apply_default_categories"("p_household_id" "uuid", "p_locale" "text") IS 'Idempotently brings a household''s categories in line with default_category_catalog(): matches existing rows by EN/PT name or alias, renames/re-icons/re-parents them, merges duplicates (merge_category_into -- archive, not delete), and creates anything missing. Names use p_locale, else the owner''s profile locale (pt* -> Portuguese, otherwise English). Never touches unmatched custom categories.';



CREATE OR REPLACE FUNCTION "public"."assert_feedback_idempotency_key"("p_key" "text") RETURNS "void"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
begin
    if p_key is null
       or char_length(p_key) not between 8 and 128
       or p_key !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$' then
        raise exception 'Invalid idempotency key' using errcode = '22023';
    end if;
end;
$_$;


ALTER FUNCTION "public"."assert_feedback_idempotency_key"("p_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."attachment_storage_household_id"("p_name" "text") RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'storage', 'pg_temp'
    AS $_$
    select case
        when (storage.foldername(p_name))[1] = 'households'
         and (storage.foldername(p_name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
         and (storage.foldername(p_name))[3] = 'transactions'
        then ((storage.foldername(p_name))[2])::uuid
        else null
    end;
$_$;


ALTER FUNCTION "public"."attachment_storage_household_id"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."attachment_storage_transaction_id"("p_name" "text") RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'storage', 'pg_temp'
    AS $_$
    select case
        when (storage.foldername(p_name))[1] = 'households'
         and (storage.foldername(p_name))[3] = 'transactions'
         and (storage.foldername(p_name))[4] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then ((storage.foldername(p_name))[4])::uuid
        else null
    end;
$_$;


ALTER FUNCTION "public"."attachment_storage_transaction_id"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."audit_trigger"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_household_id uuid := null;
begin

    if tg_table_name = 'households' then
        v_household_id := coalesce(new.id, old.id);

    elsif tg_table_name in (
        'accounts', 'categories', 'transactions',
        'recurring_transactions', 'saving_pots', 'budget_rules'
    ) then
        if tg_table_name = 'budget_rules' then
            select bc.household_id
              into v_household_id
              from public.budget_configs bc
             where bc.id = coalesce(new.budget_config_id, old.budget_config_id);
        else
            v_household_id := coalesce(new.household_id, old.household_id);
        end if;

    elsif tg_table_name = 'attachments' then
        select t.household_id into v_household_id
        from public.transactions t
        where t.id = coalesce(new.transaction_id, old.transaction_id);

    else
        return coalesce(new, old);
    end if;

    begin
        insert into public.audit_logs (
            household_id, profile_id, table_name,
            record_id, action, old_data, new_data
        )
        values (
            v_household_id, auth.uid(), tg_table_name,
            coalesce(new.id, old.id), tg_op,
            to_jsonb(old), to_jsonb(new)
        );
    exception when foreign_key_violation then
        -- Household already deleted (cascade); record with null household_id
        insert into public.audit_logs (
            household_id, profile_id, table_name,
            record_id, action, old_data, new_data
        )
        values (
            null, auth.uid(), tg_table_name,
            coalesce(new.id, old.id), tg_op,
            to_jsonb(old), to_jsonb(new)
        );
    end;

    return coalesce(new, old);

end;
$$;


ALTER FUNCTION "public"."audit_trigger"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "account_id" "uuid" NOT NULL,
    "category_id" "uuid",
    "transfer_group_id" "uuid",
    "title" "text" NOT NULL,
    "notes" "text",
    "amount" numeric(14,2) NOT NULL,
    "type" "public"."transaction_type" NOT NULL,
    "transaction_date" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "pot_id" "uuid",
    "monthly_budget_run_id" "uuid",
    "generated_by_rule_id" "uuid",
    "budget_section" "public"."monthly_budget_section",
    "recurring_execution_id" "uuid",
    "merchant_name" "text",
    "import_batch_id" "uuid",
    "import_source_row" integer,
    "import_fingerprint" "text",
    "amount_enc" "bytea",
    "title_enc" "bytea",
    "notes_enc" "bytea",
    "merchant_name_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    "is_split" boolean DEFAULT false NOT NULL,
    "planned_item_occurrence_id" "uuid",
    "planned_item_occurrence_destination_id" "uuid",
    "planned_item_transaction_role" "public"."planned_item_transaction_role",
    "original_source_type" "text",
    "original_account_id" "uuid",
    "original_pot_id" "uuid",
    "reimbursement_id" "uuid",
    "monthly_budget_batch_id" "uuid",
    "bank_description" "text",
    CONSTRAINT "transaction_import_provenance_complete" CHECK (((("import_batch_id" IS NULL) AND ("import_source_row" IS NULL) AND ("import_fingerprint" IS NULL)) OR (("import_batch_id" IS NOT NULL) AND ("import_source_row" IS NOT NULL) AND ("import_fingerprint" IS NOT NULL)))),
    CONSTRAINT "transactions_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "transactions_import_source_row_check" CHECK ((("import_source_row" IS NULL) OR ("import_source_row" >= 2))),
    CONSTRAINT "transactions_original_source_shape_check" CHECK (((("original_source_type" IS NULL) AND ("original_account_id" IS NULL) AND ("original_pot_id" IS NULL)) OR (("original_source_type" = 'account'::"text") AND ("original_account_id" IS NOT NULL) AND ("original_pot_id" IS NULL)) OR (("original_source_type" = 'pot'::"text") AND ("original_pot_id" IS NOT NULL) AND ("original_account_id" IS NULL)))),
    CONSTRAINT "transactions_original_source_type_check" CHECK (("original_source_type" = ANY (ARRAY['account'::"text", 'pot'::"text"])))
);


ALTER TABLE "public"."transactions" OWNER TO "postgres";


COMMENT ON TABLE "public"."transactions" IS 'Transactions remain household-member managed. Cross-household access is blocked by RLS through household_id membership checks.';



COMMENT ON COLUMN "public"."transactions"."transfer_group_id" IS 'Links two transactions representing an account transfer.';



COMMENT ON COLUMN "public"."transactions"."pot_id" IS 'Optional link to a saving pot this transaction contributed to or was spent from.';



COMMENT ON COLUMN "public"."transactions"."recurring_execution_id" IS 'Links a generated recurring transaction, including both legs of a transfer, to its execution record.';



COMMENT ON COLUMN "public"."transactions"."amount_enc" IS 'Ciphertext of amount, encrypted client-side with the household data key. NULL until this household completes the E2E migration (see household_encryption_status). Plaintext "amount" column is retained until a later, separate cleanup migration — see docs/e2e-encryption-plan.md §6.';



COMMENT ON COLUMN "public"."transactions"."is_split" IS 'True when this transaction''s funding source is broken down across multiple transaction_allocations rows. When true, account_id/pot_id on this row are only a representative/display value -- transaction_allocations is authoritative for balance math.';



COMMENT ON COLUMN "public"."transactions"."planned_item_occurrence_id" IS 'Monthly Budget rebuild (Phase 2) lineage: the planned_item_occurrence this transaction was generated from, if any. on delete set null so deleting a planned occurrence never cascades into deleting real financial history.';



COMMENT ON COLUMN "public"."transactions"."planned_item_occurrence_destination_id" IS 'Monthly Budget rebuild (Phase 2) lineage: the specific occurrence-destination leg this transaction settles, for multi-destination planned items. Null for a single-leg (plain_expense) transaction. on delete set null, same rationale as planned_item_occurrence_id.';



COMMENT ON COLUMN "public"."transactions"."planned_item_transaction_role" IS 'Which leg of a planned item generation this transaction represents. Null for transactions with no Monthly Budget lineage.';



COMMENT ON COLUMN "public"."transactions"."original_source_type" IS 'Set once, the first time a replenishment reassigns this transaction''s account_id/pot_id -- never overwritten again (a transaction can only be replenished once, enforced by confirm_replenishment_run''s double-repayment guard). Null on a transaction that has never been replenished, including every transaction replenished under the pre-2026-09 transfer-creating model (those were never mutated, so they have nothing to snapshot).';



COMMENT ON COLUMN "public"."transactions"."original_account_id" IS 'The account_id this transaction was recorded against before a replenishment reassigned it. Set together with original_source_type = ''account'' (the only case the wizard currently produces -- a transaction is always originally attributed to an account, never directly to a pot).';



COMMENT ON COLUMN "public"."transactions"."original_pot_id" IS 'Reserved for a future original_source_type = ''pot'' case. Always null today.';



COMMENT ON COLUMN "public"."transactions"."reimbursement_id" IS 'Set on the income transaction automatically created for an account reimbursement (transaction_reimbursements). Managed by sync_reimbursement_income_transaction -- deleted with the reimbursement, and its amount/account/date/type cannot be edited directly.';



COMMENT ON COLUMN "public"."transactions"."monthly_budget_batch_id" IS 'The Monthly Budget "Create all transfers" batch that created this transaction (null for everything else). Undo deletes by this id only.';



COMMENT ON COLUMN "public"."transactions"."bank_description" IS 'Immutable bank description preserved the first time a user accepts an AI or deterministic title suggestion.';



CREATE OR REPLACE FUNCTION "public"."balance_after_transaction"("public"."transactions") RETURNS numeric
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $_$
  select case
    when $1.is_split then null
    else public.account_running_balance($1.account_id, $1.transaction_date, $1.created_at, $1.id)
  end;
$_$;


ALTER FUNCTION "public"."balance_after_transaction"("public"."transactions") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."balance_after_transaction"("public"."transactions") IS 'Account balance immediately after this transaction, ordered by transaction date, creation date, and id -- now split-aware via account_running_balance(), so an account''s split activity counts toward every other transaction''s balance-after on that same account. Still returns null for split transactions themselves (is_split = true): a split moves money through more than one account at once, so there is no single well-defined balance for the transaction as a whole -- see each allocation''s own running_balance in list_transaction_movements instead.';



CREATE OR REPLACE FUNCTION "public"."bulk_update_transaction_category"("p_household_id" "uuid", "p_transaction_ids" "uuid"[], "p_category_id" "uuid" DEFAULT NULL::"uuid") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_requested_count integer;
  v_visible_count integer;
  v_type_count integer;
  v_transaction_type public.transaction_type;
  v_category_type public.category_type;
  v_updated_count integer;
begin
  if p_household_id is null then
    raise exception using errcode = '22023', message = 'Household is required.';
  end if;

  if not public.is_household_member(p_household_id, (select auth.uid())) then
    raise exception using errcode = '42501', message = 'Household membership is required.';
  end if;

  if p_transaction_ids is null or coalesce(array_length(p_transaction_ids, 1), 0) = 0 then
    raise exception using errcode = '22023', message = 'Select at least one transaction.';
  end if;

  if array_position(p_transaction_ids, null) is not null then
    raise exception using errcode = '22023', message = 'Transaction IDs cannot contain null values.';
  end if;

  select count(distinct transaction_id)::integer
  into v_requested_count
  from unnest(p_transaction_ids) as selected(transaction_id);

  if v_requested_count <> array_length(p_transaction_ids, 1) then
    raise exception using errcode = '22023', message = 'Transaction IDs must be unique.';
  end if;

  select
    count(*)::integer,
    count(distinct t.type)::integer
  into v_visible_count, v_type_count
  from public.transactions t
  where t.household_id = p_household_id
    and t.id = any(p_transaction_ids)
    and t.transfer_group_id is null;

  if v_visible_count <> v_requested_count then
    raise exception using errcode = '22023', message = 'Every selected item must be a non-transfer transaction in this household.';
  end if;

  if v_type_count <> 1 then
    raise exception using errcode = '22023', message = 'Selected transactions must have the same type.';
  end if;

  select t.type
  into v_transaction_type
  from public.transactions t
  where t.household_id = p_household_id
    and t.id = any(p_transaction_ids)
  limit 1;

  if p_category_id is not null then
    select c.type
    into v_category_type
    from public.categories c
    where c.id = p_category_id
      and c.household_id = p_household_id;

    if not found then
      raise exception using errcode = '22023', message = 'Category must belong to this household.';
    end if;

    if v_category_type::text <> v_transaction_type::text then
      raise exception using errcode = '22023', message = 'Category type must match the selected transactions.';
    end if;
  end if;

  update public.transactions
  set category_id = p_category_id
  where household_id = p_household_id
    and id = any(p_transaction_ids)
    and transfer_group_id is null;

  get diagnostics v_updated_count = row_count;
  return v_updated_count;
end;
$$;


ALTER FUNCTION "public"."bulk_update_transaction_category"("p_household_id" "uuid", "p_transaction_ids" "uuid"[], "p_category_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."bulk_update_transfer_category"("p_household_id" "uuid", "p_transfer_group_ids" "uuid"[], "p_category_id" "uuid" DEFAULT NULL::"uuid") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_requested_count integer;
  v_valid_count integer;
  v_category_type public.category_type;
begin
  if p_household_id is null then
    raise exception using errcode = '22023', message = 'Household is required.';
  end if;

  if not public.is_household_member(p_household_id, (select auth.uid())) then
    raise exception using errcode = '42501', message = 'Household membership is required.';
  end if;

  if p_transfer_group_ids is null or coalesce(array_length(p_transfer_group_ids, 1), 0) = 0 then
    raise exception using errcode = '22023', message = 'Select at least one transfer.';
  end if;

  if array_position(p_transfer_group_ids, null) is not null then
    raise exception using errcode = '22023', message = 'Transfer IDs cannot contain null values.';
  end if;

  select count(distinct transfer_group_id)::integer
  into v_requested_count
  from unnest(p_transfer_group_ids) as selected(transfer_group_id);

  if v_requested_count <> array_length(p_transfer_group_ids, 1) then
    raise exception using errcode = '22023', message = 'Transfer IDs must be unique.';
  end if;

  select count(*)::integer
  into v_valid_count
  from (
    select t.transfer_group_id
    from public.transactions t
    where t.household_id = p_household_id
      and t.transfer_group_id = any(p_transfer_group_ids)
    group by t.transfer_group_id
    having count(*) = 2
      and count(*) filter (where t.type = 'expense') = 1
      and count(*) filter (where t.type = 'income') = 1
  ) valid_groups;

  if v_valid_count <> v_requested_count then
    raise exception using errcode = '22023', message = 'Every selected item must be a valid transfer in this household.';
  end if;

  if p_category_id is not null then
    select c.type
    into v_category_type
    from public.categories c
    where c.id = p_category_id
      and c.household_id = p_household_id;

    if not found then
      raise exception using errcode = '22023', message = 'Category must belong to this household.';
    end if;

    if v_category_type::text not in ('account', 'expense') then
      raise exception using errcode = '22023', message = 'Transfer category must be an account or expense category.';
    end if;
  end if;

  update public.transactions
  set category_id = p_category_id
  where household_id = p_household_id
    and transfer_group_id = any(p_transfer_group_ids);

  return v_requested_count;
end;
$$;


ALTER FUNCTION "public"."bulk_update_transfer_category"("p_household_id" "uuid", "p_transfer_group_ids" "uuid"[], "p_category_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."bump_planned_item_definition_version"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
    if (new.amount is distinct from old.amount)
        or (new.source_account_id is distinct from old.source_account_id)
        or (new.category_id is distinct from old.category_id)
        or (new.allocation_mode is distinct from old.allocation_mode) then
        new.definition_version = old.definition_version + 1;
    end if;
    return new;
end;
$$;


ALTER FUNCTION "public"."bump_planned_item_definition_version"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."bump_planned_item_definition_version"() IS 'BEFORE UPDATE trigger on planned_items: bumps definition_version when amount, source_account_id, category_id or allocation_mode actually changed. Companion to bump_planned_item_version_from_destination() on planned_item_destinations, which bumps the same counter when the destination set changes.';



CREATE OR REPLACE FUNCTION "public"."bump_planned_item_version_from_destination"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
declare
    v_planned_item_id uuid;
begin
    v_planned_item_id := coalesce(new.planned_item_id, old.planned_item_id);

    update public.planned_items
        set definition_version = definition_version + 1
        where id = v_planned_item_id;

    return null;
end;
$$;


ALTER FUNCTION "public"."bump_planned_item_version_from_destination"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."bump_planned_item_version_from_destination"() IS 'AFTER INSERT OR UPDATE OR DELETE trigger on planned_item_destinations: bumps the parent planned_items.definition_version. Companion to bump_planned_item_definition_version() on planned_items itself.';



CREATE OR REPLACE FUNCTION "public"."can_act_on_transaction_candidate"("p_household_id" "uuid", "p_created_by" "uuid", "p_account_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select public.is_household_member(p_household_id, (select auth.uid()))
       and (p_created_by = (select auth.uid())
            or exists (select 1 from public.accounts a
                        where a.id = p_account_id and a.household_id = p_household_id and a.owner_profile_id is null));
$$;


ALTER FUNCTION "public"."can_act_on_transaction_candidate"("p_household_id" "uuid", "p_created_by" "uuid", "p_account_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_view_transaction_suggestion"("p_household_id" "uuid", "p_candidate_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."can_view_transaction_suggestion"("p_household_id" "uuid", "p_candidate_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."planned_item_occurrences" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "planned_item_id" "uuid" NOT NULL,
    "household_id" "uuid" NOT NULL,
    "month" "date" NOT NULL,
    "status" "public"."planned_item_occurrence_status" DEFAULT 'planned'::"public"."planned_item_occurrence_status" NOT NULL,
    "expected_amount" numeric(14,2) NOT NULL,
    "expected_amount_enc" "bytea",
    "source_account_id" "uuid",
    "category_id" "uuid" NOT NULL,
    "is_estimate" boolean NOT NULL,
    "source_definition_version" integer NOT NULL,
    "is_overridden" boolean DEFAULT false NOT NULL,
    "confirmed_at" timestamp with time zone,
    "confirmed_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "enc_version" smallint DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."planned_item_occurrences" OWNER TO "postgres";


COMMENT ON TABLE "public"."planned_item_occurrences" IS 'One row per planned_items row per active month -- the resolved, per-month instance. source_definition_version snapshots planned_items.definition_version as it stood when this occurrence was generated/last resynced, so later edits to the definition do not silently rewrite history for months already generated or confirmed. is_overridden marks an occurrence a user has hand-edited away from what the definition would currently produce.';



COMMENT ON COLUMN "public"."planned_item_occurrences"."source_account_id" IS 'uuid, references accounts(id) -- snapshot of the planned item''s source account at generation time. Null for inflow occurrences, matching planned_items.source_account_id.';



COMMENT ON COLUMN "public"."planned_item_occurrences"."source_definition_version" IS 'Snapshot of planned_items.definition_version at the time this occurrence was generated/last resynced. Used to detect that the definition has since changed underneath an already-generated occurrence.';



CREATE OR REPLACE FUNCTION "public"."cancel_planned_item_occurrence"("p_occurrence_id" "uuid") RETURNS "public"."planned_item_occurrences"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_occurrence public.planned_item_occurrences%rowtype;
begin
    select * into v_occurrence
      from public.planned_item_occurrences
     where id = p_occurrence_id
     for update;

    if not found then
        raise exception 'Planned item occurrence % not found', p_occurrence_id;
    end if;

    if not public.is_household_admin(v_occurrence.household_id, auth.uid()) then
        raise exception 'Only household admins can cancel a planned item occurrence';
    end if;

    if v_occurrence.status <> 'planned' then
        raise exception 'Only a planned occurrence can be cancelled (occurrence % is %)', p_occurrence_id, v_occurrence.status;
    end if;

    update public.planned_item_occurrences
       set status = 'cancelled'
     where id = p_occurrence_id
     returning * into v_occurrence;

    return v_occurrence;
end;
$$;


ALTER FUNCTION "public"."cancel_planned_item_occurrence"("p_occurrence_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."categorize_monthly_budget_wage"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    if new.category_id is null
       and new.monthly_budget_run_id is not null
       and new.budget_section = 'income'
       and new.type = 'income'
       and new.transfer_group_id is null
       and new.title like 'Monthly wage:%' then
        select category.id
          into new.category_id
          from public.categories as category
         where category.household_id = new.household_id
           and category.type = 'income'
           and lower(category.name) in ('salary', 'salário', 'wages')
         order by category.is_archived asc,
                  (lower(category.name) = 'wages') asc,
                  category.created_at asc
         limit 1;
    end if;

    return new;
end;
$$;


ALTER FUNCTION "public"."categorize_monthly_budget_wage"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_planned_item_destinations_deferred"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
declare
    v_planned_item_id uuid;
    v_is_estimate boolean;
    v_allocation_mode public.planned_item_allocation_mode;
    v_amount numeric(14,2);
    v_dest_count integer;
    v_sum_amount numeric(14,2);
    v_sum_percent numeric(5,2);
begin
    v_planned_item_id := coalesce(new.planned_item_id, old.planned_item_id);

    select is_estimate, allocation_mode, amount
        into v_is_estimate, v_allocation_mode, v_amount
        from public.planned_items
        where id = v_planned_item_id;

    if not found then
        -- Parent planned_item was deleted; cascade already removed every
        -- destination row for it, so there is nothing left to check.
        return null;
    end if;

    select count(*), coalesce(sum(amount), 0), coalesce(sum(percent), 0)
        into v_dest_count, v_sum_amount, v_sum_percent
        from public.planned_item_destinations
        where planned_item_id = v_planned_item_id;

    -- Applies regardless of allocation_mode: an item flagged as an
    -- estimate may have at most one destination.
    if v_is_estimate and v_dest_count > 1 then
        raise exception 'Estimate planned items may have at most one destination (item % has %)', v_planned_item_id, v_dest_count;
    end if;

    -- Applies regardless of is_estimate: 'single' mode always means at
    -- most one destination. (Fixes an open gap from the Phase 2 review --
    -- previously only the is_estimate branch above constrained cardinality,
    -- so a non-estimate 'single'-mode item could accumulate destinations
    -- with nothing in the DB stopping it.)
    if v_allocation_mode = 'single' and v_dest_count > 1 then
        raise exception 'single allocation mode planned items may have at most one destination (item % has %)', v_planned_item_id, v_dest_count;
    end if;

    if v_allocation_mode = 'custom_amount' and v_sum_amount <> v_amount then
        raise exception 'Destination amounts (%) must sum exactly to the planned item amount (%) for item %', v_sum_amount, v_amount, v_planned_item_id;
    end if;

    if v_allocation_mode = 'custom_percent' and v_sum_percent <> 100 then
        raise exception 'Destination percentages (%) must sum exactly to 100 for item %', v_sum_percent, v_planned_item_id;
    end if;

    return null;
end;
$$;


ALTER FUNCTION "public"."check_planned_item_destinations_deferred"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."check_planned_item_destinations_deferred"() IS 'Deferred (INITIALLY DEFERRED) constraint trigger function on planned_item_destinations, checked once per affected planned_item_id at commit: enforces (a) is_estimate items have <= 1 destination, (b) allocation_mode = single items have <= 1 destination unconditionally, and (c) the custom_amount/custom_percent sum-exactness rules. equal_split is intentionally not sum-checked -- there is no stored per-destination figure to sum at the template level for that mode. Redefined in 20260901001700_planned_items_schema_fixes.sql to add check (b); the deferred constraint trigger created in 20260901001300_planned_item_destinations.sql already points at this function by name and did not need to change.';



CREATE OR REPLACE FUNCTION "public"."check_planned_item_occurrence_destinations_deferred"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
declare
    v_occurrence_id uuid;
    v_expected_amount numeric(14,2);
    v_dest_count integer;
    v_sum_amount numeric(14,2);
begin
    v_occurrence_id := coalesce(new.occurrence_id, old.occurrence_id);

    select expected_amount into v_expected_amount
        from public.planned_item_occurrences
        where id = v_occurrence_id;

    if not found then
        -- Parent occurrence was deleted; cascade already removed every
        -- destination row for it, so there is nothing left to check.
        return null;
    end if;

    select count(*), coalesce(sum(amount), 0) into v_dest_count, v_sum_amount
        from public.planned_item_occurrence_destinations
        where occurrence_id = v_occurrence_id;

    if v_dest_count = 0 then
        -- No destinations is a valid, checkable-free state (plain-expense
        -- occurrences: the transaction is generated directly from
        -- occurrence.source_account_id, with no destination row at all).
        return null;
    end if;

    if v_sum_amount <> v_expected_amount then
        raise exception 'Occurrence destination amounts (%) must sum exactly to the expected amount (%) for occurrence %', v_sum_amount, v_expected_amount, v_occurrence_id;
    end if;

    return null;
end;
$$;


ALTER FUNCTION "public"."check_planned_item_occurrence_destinations_deferred"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."check_planned_item_occurrence_destinations_deferred"() IS 'Deferred (INITIALLY DEFERRED) constraint trigger function on planned_item_occurrence_destinations, checked once per affected occurrence_id at commit: when destination count > 0, sum(amount) must equal planned_item_occurrences.expected_amount exactly, for every allocation mode. When destination count = 0 (plain-expense occurrences, generated directly from occurrence.source_account_id) the check is skipped entirely -- there is nothing to sum. Redefined in 20260901001900_fix_occurrence_destinations_sum_trigger.sql to add the zero-destination guard; the deferred constraint trigger created in 20260901001400_planned_item_occurrences.sql already points at this function by name and did not need to change.';



CREATE OR REPLACE FUNCTION "public"."check_transaction_allocations_consistency"("p_transaction_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_count integer;
  v_sum numeric;
  v_amount numeric;
begin
  if not exists (select 1 from public.transactions t where t.id = p_transaction_id) then
    return;
  end if;

  select count(*), coalesce(sum(ta.amount), 0)
  into v_count, v_sum
  from public.transaction_allocations ta
  where ta.transaction_id = p_transaction_id;

  select t.amount into v_amount
  from public.transactions t
  where t.id = p_transaction_id;

  if v_count = 0 then
    update public.transactions set is_split = false
    where id = p_transaction_id and is_split is distinct from false;
    return;
  end if;

  if v_count < 2 then
    raise exception using
      errcode = '23514',
      message = 'A split transaction requires at least two allocations.';
  end if;

  if round(v_sum, 2) <> round(v_amount, 2) then
    raise exception using
      errcode = '23514',
      message = format('Transaction allocations (%s) must sum to the transaction amount (%s).', v_sum, v_amount);
  end if;

  update public.transactions set is_split = true
  where id = p_transaction_id and is_split is distinct from true;
end;
$$;


ALTER FUNCTION "public"."check_transaction_allocations_consistency"("p_transaction_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."feedback_email_outbox" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "recipient_id" "uuid" NOT NULL,
    "recipient_email" "text" NOT NULL,
    "template" "text" NOT NULL,
    "payload" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "source_key" "text" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "attempt_count" integer DEFAULT 0 NOT NULL,
    "available_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "locked_at" timestamp with time zone,
    "locked_by" "text",
    "sent_at" timestamp with time zone,
    "last_error" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "feedback_email_outbox_attempt_count_check" CHECK ((("attempt_count" >= 0) AND ("attempt_count" <= 100))),
    CONSTRAINT "feedback_email_outbox_check" CHECK ((("status" = 'sent'::"text") OR ("sent_at" IS NULL))),
    CONSTRAINT "feedback_email_outbox_payload_check" CHECK (("jsonb_typeof"("payload") = 'object'::"text")),
    CONSTRAINT "feedback_email_outbox_payload_check1" CHECK (("octet_length"(("payload")::"text") <= 32768)),
    CONSTRAINT "feedback_email_outbox_recipient_email_check" CHECK ((POSITION(('@'::"text") IN ("recipient_email")) > 1)),
    CONSTRAINT "feedback_email_outbox_source_key_check" CHECK ((("char_length"("source_key") >= 8) AND ("char_length"("source_key") <= 255))),
    CONSTRAINT "feedback_email_outbox_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'processing'::"text", 'retry'::"text", 'sent'::"text", 'dead'::"text"]))),
    CONSTRAINT "feedback_email_outbox_template_check" CHECK ((("char_length"("template") >= 1) AND ("char_length"("template") <= 80)))
);


ALTER TABLE "public"."feedback_email_outbox" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."claim_feedback_email_outbox"("p_limit" integer DEFAULT 25, "p_worker_id" "text" DEFAULT NULL::"text") RETURNS SETOF "public"."feedback_email_outbox"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    if p_limit not between 1 and 100 then
        raise exception 'Claim limit must be between 1 and 100' using errcode = '22023';
    end if;

    return query
    with candidates as (
        select o.id
        from public.feedback_email_outbox o
        where (
            o.status in ('pending', 'retry') and o.available_at <= now()
        ) or (
            o.status = 'processing' and o.locked_at < now() - interval '10 minutes'
        )
        order by o.available_at, o.created_at
        for update skip locked
        limit p_limit
    )
    update public.feedback_email_outbox o
    set status = 'processing',
        attempt_count = o.attempt_count + 1,
        locked_at = now(),
        locked_by = left(coalesce(nullif(p_worker_id, ''), 'unnamed-worker'), 160)
    from candidates c
    where o.id = c.id
    returning o.*;
end;
$$;


ALTER FUNCTION "public"."claim_feedback_email_outbox"("p_limit" integer, "p_worker_id" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."complete_onboarding_guide"("p_guide_key" "text", "p_version" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
declare
  v_onboarding_guides jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to complete an onboarding guide.';
  end if;

  if p_guide_key !~ '^[a-z0-9][a-z0-9_-]{0,63}$' then
    raise exception 'Guide key must contain lowercase letters, numbers, hyphens, or underscores.';
  end if;

  if p_version < 1 then
    raise exception 'Guide version must be a positive integer.';
  end if;

  update public.profiles
  set onboarding_guides = jsonb_set(
    onboarding_guides,
    array[p_guide_key],
    to_jsonb(
      greatest(
        case
          when jsonb_typeof(onboarding_guides -> p_guide_key) = 'number'
            and onboarding_guides ->> p_guide_key ~ '^[0-9]+$'
            then (onboarding_guides ->> p_guide_key)::integer
          else 0
        end,
        p_version
      )
    ),
    true
  )
  where id = auth.uid()
  returning onboarding_guides into v_onboarding_guides;

  if not found then
    raise exception 'Profile not found for the authenticated user.';
  end if;

  return v_onboarding_guides;
end;
$_$;


ALTER FUNCTION "public"."complete_onboarding_guide"("p_guide_key" "text", "p_version" integer) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."monthly_budget_runs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "budget_config_id" "uuid" NOT NULL,
    "month" "date" NOT NULL,
    "status" "public"."monthly_budget_run_status" DEFAULT 'draft'::"public"."monthly_budget_run_status" NOT NULL,
    "income_mode_snapshot" "public"."household_income_mode" DEFAULT 'shared'::"public"."household_income_mode" NOT NULL,
    "remaining_cash_strategy_snapshot" "public"."remaining_cash_strategy" DEFAULT 'keep'::"public"."remaining_cash_strategy" NOT NULL,
    "preview_snapshot" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."monthly_budget_runs" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."confirm_monthly_budget_run"("p_run_id" "uuid", "p_transfers" "jsonb", "p_preview" "jsonb") RETURNS "public"."monthly_budget_runs"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_run public.monthly_budget_runs%rowtype;
    v_income record;
    v_transfer jsonb;
    v_transfer_group_id uuid;
    v_source_account_id uuid;
    v_destination_account_id uuid;
    v_generated_by_rule_id uuid;
    v_amount numeric;
    v_title text;
    v_section public.monthly_budget_section;
    v_month_key text;
    v_notes text;
    v_income_title text;
begin
    select *
      into v_run
      from public.monthly_budget_runs
     where id = p_run_id
     for update;

    if not found then
        raise exception 'Monthly budget run not found';
    end if;

    if not public.is_household_admin(v_run.household_id, auth.uid()) then
        raise exception 'Only household admins can confirm a monthly budget run';
    end if;

    -- A retry after a successful commit is a no-op. The row lock also prevents
    -- two concurrent confirmations from generating duplicate transactions.
    if v_run.status = 'confirmed' then
        return v_run;
    end if;

    if v_run.status <> 'draft' then
        raise exception 'Only draft monthly budget runs can be confirmed';
    end if;

    if p_transfers is null or jsonb_typeof(p_transfers) <> 'array' then
        raise exception 'Monthly budget transfers must be a JSON array';
    end if;
    if p_preview is null or jsonb_typeof(p_preview) <> 'object' then
        raise exception 'Monthly budget preview must be a JSON object';
    end if;
    if coalesce(jsonb_array_length(p_preview -> 'validationIssues'), 0) > 0 then
        raise exception 'Monthly budget preview contains validation issues';
    end if;
    if coalesce(p_preview -> 'transfers', '[]'::jsonb) <> p_transfers then
        raise exception 'Monthly budget transfers do not match the saved preview';
    end if;

    v_month_key := to_char(v_run.month, 'YYYY-MM');

    -- Recover safely from confirmations performed by the previous client-side
    -- loop, which could leave partial rows while the run remained a draft.
    delete from public.transactions
     where monthly_budget_run_id = v_run.id;

    -- Credit income that is available in this run before applying allocations.
    for v_income in
        select
            income.member_id,
            income.cash_account_id,
            income.amount,
            income.available_month,
            income.name,
            income.category_id,
            coalesce(nullif(trim(profile.full_name), ''), profile.email, 'Shared') as member_label
        from public.monthly_income_inputs income
        join public.accounts account
          on account.id = income.cash_account_id
         and account.household_id = v_run.household_id
        left join public.profiles profile on profile.id = income.member_id
        where income.monthly_budget_run_id = v_run.id
          and income.available_month = v_run.month
        order by income.created_at, income.member_id
    loop
        if v_income.member_id is not null
           and not public.is_household_member(v_run.household_id, v_income.member_id) then
            raise exception 'Monthly income member does not belong to this household';
        end if;
        if v_income.amount < 0 then
            raise exception 'Monthly income amount cannot be negative';
        end if;

        if v_income.amount > 0 then
            v_income_title := coalesce(nullif(trim(v_income.name), ''), 'Monthly wage: ' || v_income.member_label);

            insert into public.transactions (
                household_id,
                account_id,
                category_id,
                monthly_budget_run_id,
                budget_section,
                title,
                notes,
                amount,
                type,
                transaction_date,
                created_by
            ) values (
                v_run.household_id,
                v_income.cash_account_id,
                v_income.category_id,
                v_run.id,
                'income',
                v_income_title,
                'Monthly budget ' || v_month_key || ' · Income · ' || v_income_title,
                v_income.amount,
                'income',
                v_run.month::timestamptz,
                coalesce(v_income.member_id, auth.uid())
            );
        end if;
    end loop;

    -- Apply the already validated preview in rule priority order. Both legs get
    -- the same run metadata and readable note for database inspection.
    for v_transfer in select value from jsonb_array_elements(p_transfers)
    loop
        v_source_account_id := nullif(v_transfer ->> 'sourceAccountId', '')::uuid;
        v_destination_account_id := nullif(v_transfer ->> 'destinationAccountId', '')::uuid;
        v_generated_by_rule_id := nullif(v_transfer ->> 'generatedByRuleId', '')::uuid;
        v_amount := (v_transfer ->> 'amount')::numeric;
        v_title := nullif(trim(v_transfer ->> 'title'), '');
        v_section := (v_transfer ->> 'section')::public.monthly_budget_section;

        if v_amount is null or v_amount <= 0 then
            raise exception 'Budget transfer amount must be greater than zero';
        end if;
        if v_title is null then
            raise exception 'Budget transfer title is required';
        end if;
        if v_section is null then
            raise exception 'Budget transfer section is required';
        end if;
        if coalesce(v_transfer ->> 'destinationKind', 'account') <> 'account'
           or nullif(v_transfer ->> 'destinationPotId', '') is not null then
            raise exception 'Budget transfers must use account destinations';
        end if;
        if v_source_account_id is null or v_destination_account_id is null
           or v_source_account_id = v_destination_account_id then
            raise exception 'Budget transfer must use two different accounts';
        end if;
        if not exists (
            select 1 from public.accounts
             where id = v_source_account_id and household_id = v_run.household_id
        ) or not exists (
            select 1 from public.accounts
             where id = v_destination_account_id and household_id = v_run.household_id
        ) then
            raise exception 'Budget transfer account does not belong to this household';
        end if;
        if v_generated_by_rule_id is not null and not exists (
            select 1
              from public.budget_rules rule
             where rule.id = v_generated_by_rule_id
               and rule.budget_config_id = v_run.budget_config_id
        ) then
            raise exception 'Budget transfer rule does not belong to this run configuration';
        end if;

        v_transfer_group_id := gen_random_uuid();
        v_notes := 'Monthly budget ' || v_month_key || ' · ' ||
            case when v_section = 'remaining_cash' then 'Remaining cash distribution' else 'Allocation · ' || v_title end;

        insert into public.transactions (
            household_id, account_id, transfer_group_id,
            monthly_budget_run_id, generated_by_rule_id, budget_section,
            title, notes, amount, type, transaction_date, created_by
        ) values (
            v_run.household_id, v_source_account_id, v_transfer_group_id,
            v_run.id, v_generated_by_rule_id, v_section,
            v_title, v_notes, v_amount, 'expense', v_run.month::timestamptz, auth.uid()
        );

        insert into public.transactions (
            household_id, account_id, transfer_group_id,
            monthly_budget_run_id, generated_by_rule_id, budget_section,
            title, notes, amount, type, transaction_date, created_by
        ) values (
            v_run.household_id, v_destination_account_id, v_transfer_group_id,
            v_run.id, v_generated_by_rule_id, v_section,
            v_title, v_notes, v_amount, 'income', v_run.month::timestamptz, auth.uid()
        );
    end loop;

    -- Deferred income is a real receipt in this run, but it is inserted only
    -- after allocations so it cannot fund the current month's rules.
    for v_income in
        select
            income.member_id,
            income.cash_account_id,
            income.amount,
            income.available_month,
            income.name,
            income.category_id,
            coalesce(nullif(trim(profile.full_name), ''), profile.email, 'Shared') as member_label
        from public.monthly_income_inputs income
        join public.accounts account
          on account.id = income.cash_account_id
         and account.household_id = v_run.household_id
        left join public.profiles profile on profile.id = income.member_id
        where income.monthly_budget_run_id = v_run.id
          and income.available_month <> v_run.month
        order by income.created_at, income.member_id
    loop
        if v_income.member_id is not null
           and not public.is_household_member(v_run.household_id, v_income.member_id) then
            raise exception 'Monthly income member does not belong to this household';
        end if;
        if v_income.amount < 0 then
            raise exception 'Monthly income amount cannot be negative';
        end if;

        if v_income.amount > 0 then
            v_income_title := coalesce(nullif(trim(v_income.name), ''), 'Monthly wage: ' || v_income.member_label);

            insert into public.transactions (
                household_id, account_id, category_id, monthly_budget_run_id, budget_section,
                title, notes, amount, type, transaction_date, created_by
            ) values (
                v_run.household_id, v_income.cash_account_id, v_income.category_id, v_run.id, 'income',
                v_income_title,
                'Monthly budget ' || v_month_key || ' · Income · ' || v_income_title ||
                    ' · Available ' || to_char(v_income.available_month, 'YYYY-MM'),
                v_income.amount, 'income', v_run.month::timestamptz, coalesce(v_income.member_id, auth.uid())
            );
        end if;
    end loop;

    update public.monthly_budget_runs
       set status = 'confirmed',
           preview_snapshot = p_preview
     where id = v_run.id
     returning * into v_run;

    return v_run;
end;
$$;


ALTER FUNCTION "public"."confirm_monthly_budget_run"("p_run_id" "uuid", "p_transfers" "jsonb", "p_preview" "jsonb") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."monthly_budget_periods" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "month" "date" NOT NULL,
    "status" "public"."monthly_budget_period_status" DEFAULT 'open'::"public"."monthly_budget_period_status" NOT NULL,
    "confirmed_at" timestamp with time zone,
    "confirmed_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."monthly_budget_periods" OWNER TO "postgres";


COMMENT ON TABLE "public"."monthly_budget_periods" IS 'Month-level lock/gate for a household''s Monthly Budget. status = closed is purely derived (see maybe_close_monthly_budget_period()) -- application code only ever sets open or committed.';



CREATE OR REPLACE FUNCTION "public"."confirm_planned_item_month"("p_household_id" "uuid", "p_month" "date", "p_transfers" "jsonb", "p_confirmed_by" "uuid") RETURNS "public"."monthly_budget_periods"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_leg jsonb;
    v_occurrence_id uuid;
    v_occurrence public.planned_item_occurrences%rowtype;
    v_role public.planned_item_transaction_role;
    v_account_id uuid;
    v_amount numeric;
    v_category_id uuid;
    v_lookup_account_id uuid;
    v_occurrence_destination_id uuid;
    v_transfer_groups jsonb := '{}'::jsonb;
    v_transfer_group_id uuid;
    v_type public.transaction_type;
    v_item_name text;
    v_month_key text;
    v_title text;
    v_notes text;
    v_period public.monthly_budget_periods%rowtype;
    v_batch_id uuid;
    v_income_count integer := 0;
    v_income_total numeric := 0;
    v_transfer_count integer := 0;
    v_transfer_total numeric := 0;
begin
    if not public.is_household_admin(p_household_id, auth.uid()) then
        raise exception 'Only household admins can confirm a monthly budget month';
    end if;

    p_transfers := coalesce(p_transfers, '[]'::jsonb);
    if jsonb_typeof(p_transfers) <> 'array' then
        raise exception 'Planned item transfers must be a JSON array';
    end if;

    -- Serialise concurrent clicks on the same month: make sure the period
    -- row exists, then lock it. A second caller blocks here until the
    -- first commits, then sees status <> 'open' and inserts nothing.
    insert into public.monthly_budget_periods (household_id, month, status)
    values (p_household_id, p_month, 'open')
    on conflict (household_id, month) do nothing;

    select * into v_period
      from public.monthly_budget_periods
     where household_id = p_household_id and month = p_month
     for update;

    if v_period.status <> 'open' then
        return v_period; -- already created: never create anything twice
    end if;

    insert into public.monthly_budget_batches (household_id, month, created_by)
    values (p_household_id, p_month, p_confirmed_by)
    returning id into v_batch_id;

    v_month_key := to_char(p_month, 'YYYY-MM');

    -- Income legs first (occurrence.source_account_id is null), then every
    -- transfer leg, each group in its original order -- see
    -- 20260901002400 for why created_at uses clock_timestamp().
    for v_leg in
        select elems.value
          from jsonb_array_elements(p_transfers) with ordinality as elems(value, ord)
          left join public.planned_item_occurrences poc
                 on poc.id = nullif(elems.value ->> 'occurrenceId', '')::uuid
                and poc.household_id = p_household_id
         order by coalesce(poc.source_account_id is not null, true), elems.ord
    loop
        v_occurrence_id := nullif(v_leg ->> 'occurrenceId', '')::uuid;
        if v_occurrence_id is null then
            raise exception 'Planned item transfer entry is missing occurrenceId';
        end if;

        select * into v_occurrence
          from public.planned_item_occurrences
         where id = v_occurrence_id
           and household_id = p_household_id
         for update;

        if not found then
            raise exception 'Planned item occurrence % does not belong to household %', v_occurrence_id, p_household_id;
        end if;
        if v_occurrence.month <> p_month then
            raise exception 'Planned item occurrence % is not in month %', v_occurrence_id, v_month_key;
        end if;

        if v_occurrence.status <> 'planned' or v_occurrence.is_estimate then
            continue;
        end if;

        v_role := (v_leg ->> 'role')::public.planned_item_transaction_role;
        v_account_id := nullif(v_leg ->> 'accountId', '')::uuid;
        v_amount := (v_leg ->> 'amount')::numeric;
        v_category_id := nullif(v_leg ->> 'categoryId', '')::uuid;
        v_lookup_account_id := nullif(v_leg ->> 'occurrenceDestinationLookupAccountId', '')::uuid;

        -- Movements take their category from the destination's
        -- configuration (its saving pot, else the account itself -- see
        -- destination_category_for_account); both legs of a transfer share
        -- it. The leg's own category (the planned item's) is only the
        -- fallback for a destination with nothing configured. Income legs
        -- keep the planned item's income category.
        if v_role in ('transfer_source', 'transfer_destination') and v_lookup_account_id is not null then
            v_category_id := coalesce(public.destination_category_for_account(v_lookup_account_id), v_category_id);
        end if;

        if v_role is null then
            raise exception 'Planned item transfer leg is missing a role (occurrence %)', v_occurrence_id;
        end if;
        if v_amount is null or v_amount <= 0 then
            raise exception 'Planned item transfer amount must be greater than zero (occurrence %)', v_occurrence_id;
        end if;
        if v_account_id is null then
            raise exception 'Planned item transfer is missing an account (occurrence %)', v_occurrence_id;
        end if;
        if not exists (
            select 1 from public.accounts where id = v_account_id and household_id = p_household_id
        ) then
            raise exception 'Planned item transfer account % does not belong to household %', v_account_id, p_household_id;
        end if;

        v_occurrence_destination_id := null;
        v_transfer_group_id := null;

        if v_lookup_account_id is not null then
            select id into v_occurrence_destination_id
              from public.planned_item_occurrence_destinations
             where occurrence_id = v_occurrence_id
               and destination_account_id = v_lookup_account_id
             limit 1;

            if v_occurrence_destination_id is null then
                raise exception 'No occurrence destination for account % on occurrence % -- call materialize_planned_item_occurrences first',
                    v_lookup_account_id, v_occurrence_id;
            end if;

            if v_role in ('transfer_source', 'transfer_destination') then
                v_transfer_group_id := nullif(v_transfer_groups ->> v_occurrence_destination_id::text, '')::uuid;
                if v_transfer_group_id is null then
                    v_transfer_group_id := gen_random_uuid();
                    v_transfer_groups := v_transfer_groups
                        || jsonb_build_object(v_occurrence_destination_id::text, v_transfer_group_id::text);
                end if;
            end if;
        end if;

        v_type := case when v_role in ('transfer_destination', 'income') then 'income' else 'expense' end;

        -- Per-leg idempotency (unchanged).
        if v_occurrence_destination_id is not null then
            if exists (
                select 1 from public.transactions
                 where planned_item_occurrence_destination_id = v_occurrence_destination_id
                   and planned_item_transaction_role = v_role
            ) then
                continue;
            end if;
        else
            if exists (
                select 1 from public.transactions
                 where planned_item_occurrence_id = v_occurrence_id
                   and planned_item_occurrence_destination_id is null
                   and planned_item_transaction_role = 'plain_expense'
            ) then
                continue;
            end if;
        end if;

        select pi.name into v_item_name
          from public.planned_items pi
         where pi.id = v_occurrence.planned_item_id;

        v_title := coalesce(v_item_name, 'Planned item');
        v_notes := 'Monthly budget ' || v_month_key || ' · ' || v_title;

        insert into public.transactions (
            household_id, account_id, category_id, transfer_group_id,
            title, notes, amount, type, transaction_date, created_by, created_at,
            planned_item_occurrence_id, planned_item_occurrence_destination_id,
            planned_item_transaction_role, monthly_budget_batch_id
        ) values (
            p_household_id, v_account_id, v_category_id, v_transfer_group_id,
            v_title, v_notes, v_amount, v_type, p_month::timestamptz, p_confirmed_by, clock_timestamp(),
            v_occurrence_id, v_occurrence_destination_id, v_role, v_batch_id
        );

        if v_role = 'income' then
            v_income_count := v_income_count + 1;
            v_income_total := v_income_total + v_amount;
        elsif v_role = 'transfer_source' then
            v_transfer_count := v_transfer_count + 1;
            v_transfer_total := v_transfer_total + v_amount;
        end if;
    end loop;

    if v_income_count = 0 and v_transfer_count = 0 then
        raise exception 'Nothing to create for % -- every income and movement is already created or not due this month.', v_month_key;
    end if;

    update public.monthly_budget_batches
       set income_count = v_income_count,
           income_total = v_income_total,
           transfer_count = v_transfer_count,
           transfer_total = v_transfer_total
     where id = v_batch_id;

    update public.planned_item_occurrences
       set status = 'confirmed',
           confirmed_at = now(),
           confirmed_by = p_confirmed_by
     where household_id = p_household_id
       and month = p_month
       and status = 'planned'
       and not is_estimate
       and id in (
           select distinct nullif(value ->> 'occurrenceId', '')::uuid
             from jsonb_array_elements(p_transfers)
       );

    update public.monthly_budget_periods
       set status = 'committed',
           confirmed_at = now(),
           confirmed_by = p_confirmed_by
     where id = v_period.id
     returning * into v_period;

    return v_period;
end;
$$;


ALTER FUNCTION "public"."confirm_planned_item_month"("p_household_id" "uuid", "p_month" "date", "p_transfers" "jsonb", "p_confirmed_by" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."confirm_planned_item_month"("p_household_id" "uuid", "p_month" "date", "p_transfers" "jsonb", "p_confirmed_by" "uuid") IS 'Atomically creates a month''s income transaction(s) and then its expected-movement transfers, records them as one monthly_budget_batches row (transactions.monthly_budget_batch_id), and commits the period. Locks the period row first; a repeat call for an already-committed month creates nothing. See 20260929120000_monthly_budget_batches.sql.';



CREATE OR REPLACE FUNCTION "public"."confirm_planned_item_occurrence"("p_occurrence_id" "uuid", "p_confirmed_by" "uuid", "p_actual_amount" numeric DEFAULT NULL::numeric) RETURNS "public"."planned_item_occurrences"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_occurrence public.planned_item_occurrences%rowtype;
    v_item_name text;
    v_title text;
    v_notes text;
    v_amount numeric;
    v_destination_count integer;
begin
    select * into v_occurrence
      from public.planned_item_occurrences
     where id = p_occurrence_id
     for update;

    if not found then
        raise exception 'Planned item occurrence % not found', p_occurrence_id;
    end if;

    if not public.is_household_admin(v_occurrence.household_id, auth.uid()) then
        raise exception 'Only household admins can mark a planned item occurrence as paid';
    end if;

    if v_occurrence.status <> 'planned' then
        raise exception 'Occurrence % is already %, not planned', p_occurrence_id, v_occurrence.status;
    end if;

    if v_occurrence.source_account_id is null then
        raise exception 'Occurrence % is an income item -- use confirm_planned_item_month or match_planned_item_occurrence instead', p_occurrence_id;
    end if;

    select count(*) into v_destination_count
      from public.planned_item_occurrence_destinations
     where occurrence_id = p_occurrence_id;

    if v_destination_count > 0 then
        raise exception 'Occurrence % has % destination account(s) -- pay a split/transfer item via Run Monthly Budget instead', p_occurrence_id, v_destination_count;
    end if;

    v_amount := coalesce(p_actual_amount, v_occurrence.expected_amount);
    if v_amount <= 0 then
        raise exception 'Actual amount must be greater than zero';
    end if;

    -- Same idempotency guard confirm_planned_item_month uses for its own
    -- plain_expense branch (also enforced by
    -- idx_transactions_one_plain_expense_per_occurrence as a backstop).
    if exists (
        select 1 from public.transactions
         where planned_item_occurrence_id = p_occurrence_id
           and planned_item_occurrence_destination_id is null
           and planned_item_transaction_role = 'plain_expense'
    ) then
        raise exception 'Occurrence % already has a transaction', p_occurrence_id;
    end if;

    select pi.name into v_item_name
      from public.planned_items pi
     where pi.id = v_occurrence.planned_item_id;

    v_title := coalesce(v_item_name, 'Planned item');
    v_notes := 'Monthly budget ' || to_char(v_occurrence.month, 'YYYY-MM') || ' · ' || v_title;

    insert into public.transactions (
        household_id, account_id, category_id, transfer_group_id,
        title, notes, amount, type, transaction_date, created_by, created_at,
        planned_item_occurrence_id, planned_item_occurrence_destination_id,
        planned_item_transaction_role
    ) values (
        v_occurrence.household_id, v_occurrence.source_account_id, v_occurrence.category_id, null,
        v_title, v_notes, v_amount, 'expense', v_occurrence.month::timestamptz, p_confirmed_by, clock_timestamp(),
        p_occurrence_id, null, 'plain_expense'
    );

    update public.planned_item_occurrences
       set status = 'confirmed',
           confirmed_at = now(),
           confirmed_by = p_confirmed_by
     where id = p_occurrence_id
     returning * into v_occurrence;

    return v_occurrence;
end;
$$;


ALTER FUNCTION "public"."confirm_planned_item_occurrence"("p_occurrence_id" "uuid", "p_confirmed_by" "uuid", "p_actual_amount" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."consume_feedback_rate_limit"("p_actor_id" "uuid", "p_action" "text", "p_limit" integer, "p_window" interval) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_count integer;
begin
    if p_actor_id is null or p_limit < 1 or p_window <= interval '0 seconds' then
        raise exception 'Invalid rate-limit arguments' using errcode = '22023';
    end if;

    perform pg_advisory_xact_lock(hashtextextended(p_actor_id::text || ':' || p_action, 0));

    select count(*) into v_count
    from public.feedback_rate_limit_events
    where actor_id = p_actor_id
      and action = p_action
      and created_at >= clock_timestamp() - p_window;

    if v_count >= p_limit then
        raise exception 'Feedback rate limit exceeded'
            using errcode = 'P0001', hint = 'Wait before retrying this action.';
    end if;

    insert into public.feedback_rate_limit_events(actor_id, action)
    values (p_actor_id, p_action);
end;
$$;


ALTER FUNCTION "public"."consume_feedback_rate_limit"("p_actor_id" "uuid", "p_action" "text", "p_limit" integer, "p_window" interval) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_default_accounts"("p_household_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    insert into public.accounts (household_id, name, type, currency, initial_balance, icon, color)
    values
        (p_household_id, 'Cash',         'cash', 'EUR'::public.currency_code, 0, 'wallet',   '#4CAF50'),
        (p_household_id, 'Bank Account', 'bank', 'EUR'::public.currency_code, 0, 'landmark', '#2196F3');
end;
$$;


ALTER FUNCTION "public"."create_default_accounts"("p_household_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_default_categories"("p_household_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    perform public.apply_default_categories(p_household_id);
end;
$$;


ALTER FUNCTION "public"."create_default_categories"("p_household_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."households" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "owner_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "income_mode" "public"."household_income_mode" DEFAULT 'shared'::"public"."household_income_mode" NOT NULL,
    "remaining_cash_strategy" "public"."remaining_cash_strategy" DEFAULT 'keep'::"public"."remaining_cash_strategy" NOT NULL,
    "fixed_remaining_cash_amount" numeric(14,2) DEFAULT 0 NOT NULL,
    "excess_cash_distribution_method" "public"."excess_cash_distribution_method" DEFAULT 'even_split'::"public"."excess_cash_distribution_method" NOT NULL
);


ALTER TABLE "public"."households" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_household"("p_name" "text") RETURNS "public"."households"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_user_id uuid := auth.uid();
    v_household public.households;
begin
    if v_user_id is null then
        raise exception 'Not authenticated';
    end if;

    if p_name is null or btrim(p_name) = '' then
        raise exception 'Household name is required';
    end if;

    insert into public.households (name, owner_id)
    values (btrim(p_name), v_user_id)
    returning * into v_household;

    insert into public.household_members (household_id, user_id, role, status)
    values (v_household.id, v_user_id, 'owner', 'accepted')
    on conflict (household_id, user_id) do update
        set role = excluded.role,
            status = excluded.status;

    update public.profiles
    set default_household_id = v_household.id
    where id = v_user_id;

    return v_household;
end;
$$;


ALTER FUNCTION "public"."create_household"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  return public.create_transfer(
    p_household_id, p_from_account_id, p_to_account_id, p_amount, p_title, p_notes,
    p_transaction_date, p_created_by, null::uuid,
    null::uuid, null::uuid, null::public.monthly_budget_section
  );
end;
$$;


ALTER FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  return public.create_transfer(
    p_household_id, p_from_account_id, p_to_account_id, p_amount, p_title, p_notes,
    p_transaction_date, p_created_by, p_category_id,
    null::uuid, null::uuid, null::public.monthly_budget_section
  );
end;
$$;


ALTER FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid" DEFAULT NULL::"uuid", "p_monthly_budget_run_id" "uuid" DEFAULT NULL::"uuid", "p_generated_by_rule_id" "uuid" DEFAULT NULL::"uuid", "p_budget_section" "public"."monthly_budget_section" DEFAULT NULL::"public"."monthly_budget_section") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_user_id uuid := (select auth.uid());
  v_transfer_group_id uuid := gen_random_uuid();
  v_category_type public.category_type;
begin
  if v_user_id is null or not public.is_household_member(p_household_id, v_user_id) then
    raise exception 'Not authorized for this household';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Transfer amount must be greater than zero';
  end if;

  if p_from_account_id = p_to_account_id then
    raise exception 'Source and destination accounts must be different';
  end if;

  if (select count(*) from public.accounts a
       where a.id in (p_from_account_id, p_to_account_id)
         and a.household_id = p_household_id) <> 2 then
    raise exception 'Transfer accounts are invalid for this household';
  end if;

  if p_category_id is not null then
    select c.type into v_category_type
      from public.categories c
     where c.id = p_category_id
       and c.household_id = p_household_id;

    if v_category_type is null then
      raise exception 'Transfer category is invalid for this household';
    end if;

    if v_category_type <> 'account' then
      raise exception 'Transfer category must be of type account';
    end if;
  end if;

  if p_monthly_budget_run_id is not null and not exists (
    select 1 from public.monthly_budget_runs r
     where r.id = p_monthly_budget_run_id and r.household_id = p_household_id
  ) then
    raise exception 'Monthly budget run is invalid for this household';
  end if;

  if p_generated_by_rule_id is not null and not exists (
    select 1 from public.budget_rules br
      join public.budget_configs bc on bc.id = br.budget_config_id
     where br.id = p_generated_by_rule_id and bc.household_id = p_household_id
  ) then
    raise exception 'Budget rule is invalid for this household';
  end if;

  insert into public.transactions (
    household_id, account_id, category_id, transfer_group_id,
    monthly_budget_run_id, generated_by_rule_id, budget_section,
    title, notes, amount, type, transaction_date, created_by
  )
  values (
    p_household_id, p_from_account_id, p_category_id, v_transfer_group_id,
    p_monthly_budget_run_id, p_generated_by_rule_id, p_budget_section,
    p_title, p_notes, p_amount, 'expense', p_transaction_date, v_user_id
  );

  insert into public.transactions (
    household_id, account_id, category_id, transfer_group_id,
    monthly_budget_run_id, generated_by_rule_id, budget_section,
    title, notes, amount, type, transaction_date, created_by
  )
  values (
    p_household_id, p_to_account_id, p_category_id, v_transfer_group_id,
    p_monthly_budget_run_id, p_generated_by_rule_id, p_budget_section,
    p_title, p_notes, p_amount, 'income', p_transaction_date, v_user_id
  );

  return v_transfer_group_id;
end;
$$;


ALTER FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid", "p_monthly_budget_run_id" "uuid", "p_generated_by_rule_id" "uuid", "p_budget_section" "public"."monthly_budget_section") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."decline_household_invitation"("p_token" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_user_id uuid := auth.uid();
    v_email text;
    v_deleted integer;
begin
    if v_user_id is null then
        raise exception 'You must be authenticated to decline an invitation.';
    end if;

    select p.email into v_email
    from public.profiles p
    where p.id = v_user_id;

    if v_email is null then
        raise exception 'Profile not found for authenticated user.';
    end if;

    delete from public.household_invitations hi
    where hi.token = p_token
      and hi.accepted_at is null
      and lower(hi.email) = lower(v_email);

    get diagnostics v_deleted = row_count;

    return v_deleted > 0;
end;
$$;


ALTER FUNCTION "public"."decline_household_invitation"("p_token" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."default_account_category_id"("p_household_id" "uuid", "p_type" "public"."account_type") RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select case p_type
        when 'investment' then public.default_category_id(p_household_id, 'investments')
        when 'ppr' then public.default_category_id(p_household_id, 'retirement')
        when 'savings' then public.default_category_id(p_household_id, 'emergencyFund')
        else null
    end;
$$;


ALTER FUNCTION "public"."default_account_category_id"("p_household_id" "uuid", "p_type" "public"."account_type") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."default_category_catalog"() RETURNS TABLE("key" "text", "parent_key" "text", "type" "public"."category_type", "name_en" "text", "name_pt" "text", "icon" "text", "sort_order" integer, "aliases" "text"[])
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select v.key, v.parent_key, v.type::public.category_type, v.name_en, v.name_pt, v.icon, v.sort_order, v.aliases
    from (values
    -- Expense main categories ----------------------------------------------
    ('housing',         null::text, 'expense', 'Housing',                      'Habitação',                        'home-outline',                        0, array[]::text[]),
    ('utilities',       null,       'expense', 'Utilities',                    'Serviços Públicos',                'flash-outline',                       1, array[]::text[]),
    ('groceries',       null,       'expense', 'Groceries',                    'Compras de Mercearia',             'cart-outline',                        2, array['alimentação','alimentacao']),
    ('transportation',  null,       'expense', 'Transportation',               'Transportes',                      'car-outline',                         3, array['transport','transporte']),
    ('health',          null,       'expense', 'Health & Wellness',            'Saúde & Bem-estar',                'medical-outline',                     4, array['healthcare','saúde','saude']),
    ('food',            null,       'expense', 'Food & Dining',                'Alimentação & Restauração',        'restaurant-outline',                  5, array['dining & entertainment','restauração & entretenimento']),
    ('leisure',         null,       'expense', 'Leisure & Entertainment',      'Lazer & Entretenimento',           'game-controller-outline',             6, array['entertainment','entretenimento','lazer']),
    ('travel',          null,       'expense', 'Travel',                       'Viagens',                          'airplane-outline',                    7, array['viagem']),
    ('shopping',        null,       'expense', 'Shopping & Personal Care',     'Compras & Cuidados Pessoais',      'bag-outline',                         8, array['shopping','compras']),
    ('family',          null,       'expense', 'Family & Education',           'Família & Educação',               'school-outline',                      9, array['education','educação','educacao']),
    ('pets',            null,       'expense', 'Pets',                         'Animais de Estimação',             'paw-outline',                        10, array['animais','animals']),
    ('gifts',           null,       'expense', 'Gifts & Donations',            'Presentes & Donativos',            'gift-outline',                       11, array[]::text[]),
    ('savings',         null,       'expense', 'Savings & Investments',        'Poupanças & Investimentos',        'trending-up-outline',                12, array['savings','poupança','poupanças']),
    ('debt',            null,       'expense', 'Debt & Financial Obligations', 'Dívidas & Obrigações Financeiras', 'card-outline',                       13, array[]::text[]),
    ('otherExpenses',   null,       'expense', 'Other Expenses',               'Outras Despesas',                  'ellipsis-horizontal-circle-outline', 14, array['other expense','outros','outro']),
    -- Housing
    ('rent',            'housing',  'expense', 'Rent & Mortgage',              'Renda & Crédito Habitação',        'key-outline',                0, array['rent','rent/mortgage','renda/hipoteca','renda']),
    ('condo',           'housing',  'expense', 'Condo Fees',                   'Condomínio',                       'business-outline',           1, array[]::text[]),
    ('homeInsurance',   'housing',  'expense', 'Home Insurance',               'Seguro de Habitação',              'shield-checkmark-outline',   2, array[]::text[]),
    ('maintenance',     'housing',  'expense', 'Maintenance & Repairs',        'Manutenção & Reparações',          'hammer-outline',             3, array[]::text[]),
    ('furniture',       'housing',  'expense', 'Furniture & Appliances',       'Mobília & Eletrodomésticos',       'bed-outline',                4, array[]::text[]),
    -- Utilities
    ('electricity',     'utilities','expense', 'Electricity',                  'Eletricidade',                     'flash-outline',              0, array[]::text[]),
    ('gas',             'utilities','expense', 'Gas',                          'Gás',                              'flame-outline',              1, array[]::text[]),
    ('water',           'utilities','expense', 'Water',                        'Água',                             'water-outline',              2, array[]::text[]),
    ('internet',        'utilities','expense', 'Internet & TV',                'Internet & TV',                    'wifi-outline',               3, array['internet & phone','internet & telefone']),
    ('mobile',          'utilities','expense', 'Mobile Phone',                 'Telemóvel',                        'phone-portrait-outline',     4, array[]::text[]),
    -- Groceries
    ('supermarket',     'groceries','expense', 'Supermarket',                  'Supermercado',                     'basket-outline',             0, array[]::text[]),
    ('freshFood',       'groceries','expense', 'Fresh Food & Markets',         'Frescos & Mercados',               'nutrition-outline',          1, array[]::text[]),
    ('supplies',        'groceries','expense', 'Household Supplies',           'Artigos para Casa',                'cube-outline',               2, array[]::text[]),
    -- Transportation
    ('fuel',            'transportation','expense', 'Fuel',                    'Combustível',                      'speedometer-outline',        0, array[]::text[]),
    ('publicTransport', 'transportation','expense', 'Public Transport',        'Transportes Públicos',             'bus-outline',                1, array['public transit']),
    ('carMaintenance',  'transportation','expense', 'Car Maintenance',         'Manutenção do Carro',              'construct-outline',          2, array['car maintenance & insurance','manutenção & seguro do carro']),
    ('carInsurance',    'transportation','expense', 'Car Insurance',           'Seguro Automóvel',                 'shield-outline',             3, array[]::text[]),
    ('parking',         'transportation','expense', 'Parking & Tolls',         'Estacionamento & Portagens',       'location-outline',           4, array[]::text[]),
    ('taxi',            'transportation','expense', 'Taxi & Ride-hailing',     'Táxi & TVDE',                      'car-sport-outline',          5, array[]::text[]),
    -- Health & Wellness
    ('appointments',    'health',   'expense', 'Medical Appointments',         'Consultas Médicas',                'pulse-outline',              0, array['doctor & pharmacy','médico & farmácia']),
    ('pharmacy',        'health',   'expense', 'Pharmacy',                     'Farmácia',                         'medkit-outline',             1, array[]::text[]),
    ('dentalOptical',   'health',   'expense', 'Dental & Optical',             'Dentista & Ótica',                 'eye-outline',                2, array[]::text[]),
    ('healthInsurance', 'health',   'expense', 'Health Insurance',             'Seguro de Saúde',                  'shield-checkmark-outline',   3, array[]::text[]),
    ('fitness',         'health',   'expense', 'Fitness & Sports',             'Desporto & Ginásio',               'barbell-outline',            4, array['fitness']),
    -- Food & Dining
    ('restaurants',     'food',     'expense', 'Restaurants',                  'Restaurantes',                     'restaurant-outline',         0, array['restaurants & takeout','restaurantes & take-away']),
    ('takeaway',        'food',     'expense', 'Takeaway & Delivery',          'Take-away & Entregas',             'fast-food-outline',          1, array[]::text[]),
    ('coffee',          'food',     'expense', 'Coffee & Snacks',              'Cafés & Lanches',                  'cafe-outline',               2, array[]::text[]),
    -- Leisure & Entertainment
    ('streaming',       'leisure',  'expense', 'Streaming & Subscriptions',    'Streaming & Subscrições',          'play-circle-outline',        0, array[]::text[]),
    ('events',          'leisure',  'expense', 'Events & Culture',             'Eventos & Cultura',                'ticket-outline',             1, array[]::text[]),
    ('hobbies',         'leisure',  'expense', 'Hobbies',                      'Passatempos',                      'color-palette-outline',      2, array['leisure & hobbies','lazer & passatempos']),
    -- Travel
    ('flights',         'travel',   'expense', 'Flights & Transport',          'Voos & Transportes',               'airplane-outline',           0, array[]::text[]),
    ('accommodation',   'travel',   'expense', 'Accommodation',                'Alojamento',                       'bed-outline',                1, array[]::text[]),
    ('travelActivities','travel',   'expense', 'Travel Activities',            'Atividades em Viagem',             'map-outline',                2, array[]::text[]),
    -- Shopping & Personal Care
    ('clothing',        'shopping', 'expense', 'Clothing & Shoes',             'Roupa & Calçado',                  'shirt-outline',              0, array['clothing','roupa']),
    ('personalCare',    'shopping', 'expense', 'Personal Care & Beauty',       'Cuidados Pessoais & Beleza',       'cut-outline',                1, array['personal care','cuidados pessoais']),
    ('electronics',     'shopping', 'expense', 'Electronics',                  'Eletrónica',                       'laptop-outline',             2, array['electronics & gadgets','eletrónica & gadgets']),
    -- Family & Education
    ('childcare',       'family',   'expense', 'Childcare',                    'Cuidados Infantis',                'people-outline',             0, array[]::text[]),
    ('school',          'family',   'expense', 'School & Tuition',             'Escola & Propinas',                'school-outline',             1, array['tuition & courses','propinas & cursos']),
    ('courses',         'family',   'expense', 'Courses & Books',              'Cursos & Livros',                  'book-outline',               2, array[]::text[]),
    ('kidsActivities',  'family',   'expense', 'Kids'' Activities',            'Atividades para Crianças',         'happy-outline',              3, array[]::text[]),
    -- Pets
    ('petSupplies',     'pets',     'expense', 'Pet Food & Supplies',          'Comida & Acessórios para Animais', 'basket-outline',             0, array[]::text[]),
    ('vet',             'pets',     'expense', 'Vet',                          'Veterinário',                      'medkit-outline',             1, array[]::text[]),
    -- Gifts & Donations
    ('giftsGiven',      'gifts',    'expense', 'Gifts',                        'Presentes',                        'gift-outline',               0, array[]::text[]),
    ('donations',       'gifts',    'expense', 'Donations & Charity',          'Donativos & Solidariedade',        'heart-outline',              1, array[]::text[]),
    -- Savings & Investments
    ('emergencyFund',   'savings',  'expense', 'Emergency Fund',               'Fundo de Emergência',              'umbrella-outline',           0, array[]::text[]),
    ('investments',     'savings',  'expense', 'Investments',                  'Investimentos',                    'stats-chart-outline',        1, array[]::text[]),
    ('retirement',      'savings',  'expense', 'Retirement',                   'Reforma',                          'hourglass-outline',          2, array[]::text[]),
    -- Debt & Financial Obligations
    ('loans',           'debt',     'expense', 'Loan Payments',                'Pagamento de Empréstimos',         'cash-outline',               0, array[]::text[]),
    ('creditCard',      'debt',     'expense', 'Credit Card Payments',         'Pagamento de Cartão de Crédito',   'card-outline',               1, array[]::text[]),
    ('taxes',           'debt',     'expense', 'Taxes',                        'Impostos',                         'document-text-outline',      2, array['taxes & fees','impostos & taxas']),
    ('bankFees',        'debt',     'expense', 'Bank Fees',                    'Comissões Bancárias',              'receipt-outline',            3, array[]::text[]),
    -- Income (flat) -------------------------------------------------------
    ('salary',          null,       'income',  'Salary',                       'Salário',                          'wallet-outline',                      0, array['wages','salários','ordenado','vencimento']),
    ('freelance',       null,       'income',  'Freelance & Self-Employment',  'Freelance & Trabalho Independente','briefcase-outline',                   1, array[]::text[]),
    ('bonus',           null,       'income',  'Bonus & Commissions',          'Bónus & Comissões',                'trophy-outline',                      2, array['bonus','bónus']),
    ('investmentIncome',null,       'income',  'Investment Income',            'Rendimento de Investimentos',      'trending-up-outline',                 3, array['investments','investimentos']),
    ('rentalIncome',    null,       'income',  'Rental Income',                'Rendimento de Arrendamento',       'home-outline',                        4, array[]::text[]),
    ('businessIncome',  null,       'income',  'Business Income',              'Rendimento de Negócio',            'storefront-outline',                  5, array[]::text[]),
    ('giftsInheritance',null,       'income',  'Gifts & Inheritance',          'Presentes & Heranças',             'gift-outline',                        6, array[]::text[]),
    ('refunds',         null,       'income',  'Refunds & Reimbursements',     'Reembolsos',                       'receipt-outline',                     7, array[]::text[]),
    ('benefits',        null,       'income',  'Government Benefits',          'Apoios do Estado',                 'shield-checkmark-outline',            8, array[]::text[]),
    ('otherIncome',     null,       'income',  'Other Income',                 'Outros Rendimentos',               'ellipsis-horizontal-circle-outline',  9, array[]::text[])
    ) as v(key, parent_key, type, name_en, name_pt, icon, sort_order, aliases);
$$;


ALTER FUNCTION "public"."default_category_catalog"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."default_category_catalog"() IS 'The default category tree (EN/PT names, Ionicons icon, order, and match aliases for older/legacy names). Single source of truth -- read by apply_default_categories().';



CREATE OR REPLACE FUNCTION "public"."default_category_id"("p_household_id" "uuid", "p_key" "text") RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select c.id
      from public.categories c
      join public.default_category_catalog() d on d.key = p_key
     where c.household_id = p_household_id
       and c.type = d.type
       and lower(btrim(c.name)) in (lower(d.name_en), lower(d.name_pt))
     order by c.is_archived asc, c.created_at asc
     limit 1;
$$;


ALTER FUNCTION "public"."default_category_id"("p_household_id" "uuid", "p_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_ai_vault_secret"("p_user_id" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."delete_ai_vault_secret"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_completed_transfer"("p_transfer_group_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_household_id uuid;
  v_row_count integer;
begin
  perform 1 from public.transactions t
  where t.transfer_group_id = p_transfer_group_id
  order by t.id
  for update;

  select min(t.household_id::text)::uuid, count(*) into v_household_id, v_row_count
  from public.transactions t
  where t.transfer_group_id = p_transfer_group_id;

  if v_row_count <> 2
    or (select count(*) from public.transactions t where t.transfer_group_id = p_transfer_group_id and t.type = 'expense') <> 1
    or (select count(*) from public.transactions t where t.transfer_group_id = p_transfer_group_id and t.type = 'income') <> 1
  then raise exception 'Transfer group is malformed or unavailable'; end if;
  if not public.is_household_member(v_household_id, (select auth.uid())) then raise exception 'Not authorized for this household'; end if;

  delete from public.transactions t where t.transfer_group_id = p_transfer_group_id;
  get diagnostics v_row_count = row_count;
  return v_row_count;
end;
$$;


ALTER FUNCTION "public"."delete_completed_transfer"("p_transfer_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_actor uuid := auth.uid();
    v_feedback_id uuid;
    v_owner_id uuid;
    v_feedback_status text;
    v_storage_path text;
    v_response jsonb;
    v_key text;
begin
    if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    v_key := md5(v_actor::text || ':delete:' || p_attachment_id::text);

    select response into v_response from public.feedback_rpc_requests
    where actor_id = v_actor and operation = 'delete_attachment_client' and idempotency_key = v_key;
    if found then return v_response ->> 'storage_path'; end if;

    select a.feedback_id, f.user_id, f.status, a.storage_path
    into v_feedback_id, v_owner_id, v_feedback_status, v_storage_path
    from public.feedback_attachments a
    join public.app_feedback f on f.id = a.feedback_id
    where a.id = p_attachment_id
    for update of a;
    if not found or (v_owner_id <> v_actor and not public.is_platform_admin()) then
        raise exception 'Attachment not found' using errcode = 'P0002';
    end if;
    if v_owner_id = v_actor and v_feedback_status in ('resolved', 'closed', 'rejected', 'withdrawn') then
        raise exception 'Attachments are closed for this feedback' using errcode = 'P0001';
    end if;

    delete from public.feedback_attachments where id = p_attachment_id;
    update public.app_feedback set last_activity_at = now() where id = v_feedback_id;
    insert into public.feedback_events(feedback_id, actor_id, event_type, metadata)
    values (
        v_feedback_id, v_actor, 'attachment_deleted',
        jsonb_build_object('attachment_id', p_attachment_id)
    );

    v_response := jsonb_build_object('storage_path', v_storage_path);
    insert into public.feedback_rpc_requests(actor_id, operation, idempotency_key, response)
    values (v_actor, 'delete_attachment_client', v_key, v_response);
    return v_storage_path;
end;
$$;


ALTER FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid", "p_idempotency_key" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'storage', 'pg_temp'
    AS $$
declare
    v_actor uuid := auth.uid();
    v_attachment public.feedback_attachments%rowtype;
    v_feedback public.app_feedback%rowtype;
    v_response jsonb;
    v_is_admin boolean;
begin
    if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    perform public.assert_feedback_idempotency_key(p_idempotency_key);
    perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':delete_attachment:' || p_idempotency_key, 0));

    select response into v_response from public.feedback_rpc_requests
    where actor_id = v_actor and operation = 'delete_attachment' and idempotency_key = p_idempotency_key;
    if found then return v_response; end if;

    select * into v_attachment from public.feedback_attachments where id = p_attachment_id for update;
    if not found then raise exception 'Attachment not found' using errcode = 'P0002'; end if;
    select * into v_feedback from public.app_feedback where id = v_attachment.feedback_id;
    v_is_admin := public.is_platform_admin();
    if not v_is_admin and v_feedback.user_id <> v_actor then
        raise exception 'Attachment not found' using errcode = 'P0002';
    end if;
    if not v_is_admin and v_feedback.status in ('resolved', 'closed', 'rejected', 'withdrawn') then
        raise exception 'Attachments are closed for this feedback' using errcode = 'P0001';
    end if;

    -- The client should remove the object through the Storage API first. If it
    -- does not, the maintenance function treats the unregistered file as an orphan.
    delete from public.feedback_attachments where id = p_attachment_id;
    update public.app_feedback set last_activity_at = now() where id = v_attachment.feedback_id;
    insert into public.feedback_events(feedback_id, actor_id, event_type, metadata)
    values (
        v_attachment.feedback_id, v_actor, 'attachment_deleted',
        jsonb_build_object('attachment_id', p_attachment_id)
    );

    v_response := jsonb_build_object('id', p_attachment_id, 'deleted', true);
    insert into public.feedback_rpc_requests(actor_id, operation, idempotency_key, response)
    values (v_actor, 'delete_attachment', p_idempotency_key, v_response);
    return v_response;
end;
$$;


ALTER FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid", "p_idempotency_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_household"("p_household_id" "uuid") RETURNS TABLE("success" boolean, "message" "text", "deleted_hard" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_current_user_id uuid := auth.uid();
    v_owner_id uuid;
    v_deleted_at timestamptz;
    v_transaction_count integer := 0;
begin
    if v_current_user_id is null then
        return query select false, 'You must be authenticated.'::text, false;
        return;
    end if;

    select owner_id, deleted_at
    into v_owner_id, v_deleted_at
    from public.households
    where id = p_household_id;

    if v_owner_id is null then
        return query select false, 'Household not found.'::text, false;
        return;
    end if;

    if v_owner_id != v_current_user_id then
        return query select false, 'Only the household owner can delete the household.'::text, false;
        return;
    end if;

    if v_deleted_at is not null then
        return query select false, 'Household is already deleted.'::text, false;
        return;
    end if;

    select count(*)
    into v_transaction_count
    from public.transactions
    where household_id = p_household_id;

    if v_transaction_count = 0 then
        delete from public.households
        where id = p_household_id;

        return query select true, 'Household deleted permanently.'::text, true;
        return;
    end if;

    update public.households
    set deleted_at = now(),
        updated_at = now()
    where id = p_household_id;

    update public.profiles
    set default_household_id = null
    where default_household_id = p_household_id;

    return query select true, 'Household archived because it already has transactions.'::text, false;
end;
$$;


ALTER FUNCTION "public"."delete_household"("p_household_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_monthly_budget_run_transactions"("p_run_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_run public.monthly_budget_runs%rowtype;
  v_deleted_count integer;
begin
  select *
    into v_run
    from public.monthly_budget_runs
   where id = p_run_id
   for update;

  if not found then
    raise exception 'Monthly budget run not found';
  end if;

  if not public.is_household_admin(v_run.household_id, auth.uid()) then
    raise exception 'Only household admins can delete monthly budget run transactions';
  end if;

  delete from public.transactions
   where monthly_budget_run_id = v_run.id;

  get diagnostics v_deleted_count = row_count;

  if v_run.status = 'confirmed' then
    update public.monthly_budget_runs
       set status = 'draft',
           updated_at = now()
     where id = v_run.id;
  end if;

  return v_deleted_count;
end;
$$;


ALTER FUNCTION "public"."delete_monthly_budget_run_transactions"("p_run_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."destination_category_for_account"("p_account_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select coalesce(
        (
            -- the one pot this account backs (ambiguous when it backs several)
            select (array_agg(p.category_id))[1]
              from public.saving_pot_accounts spa
              join public.saving_pots p on p.id = spa.pot_id
             where spa.account_id = p_account_id
               and p.category_id is not null
            having count(distinct p.id) = 1
        ),
        (select a.category_id from public.accounts a where a.id = p_account_id)
    );
$$;


ALTER FUNCTION "public"."destination_category_for_account"("p_account_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."destination_category_for_account"("p_account_id" "uuid") IS 'Category for money moved into an account: the category of the saving pot it backs (when exactly one pot with a category), else the account''s own category_id, else null.';



CREATE OR REPLACE FUNCTION "public"."dispatch_app_notification_push"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions', 'vault'
    AS $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets
  where name = 'notification_dispatch_url'
  limit 1;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'notification_webhook_secret'
  limit 1;

  if v_url is null or v_secret is null then
    raise warning 'Notification push skipped: Vault dispatch secrets are not configured.';
    return new;
  end if;

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret
    ),
    body := jsonb_build_object(
      'type', 'INSERT',
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'record', to_jsonb(new),
      'old_record', null
    ),
    timeout_milliseconds := 5000
  );

  return new;
end;
$$;


ALTER FUNCTION "public"."dispatch_app_notification_push"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."dispatch_feedback_retention_cleanup"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions', 'vault', 'pg_temp'
    AS $$
declare
    v_url text;
    v_secret text;
begin
    select decrypted_secret into v_url
    from vault.decrypted_secrets
    where name = 'feedback_maintenance_url'
    limit 1;

    select decrypted_secret into v_secret
    from vault.decrypted_secrets
    where name = 'feedback_maintenance_secret'
    limit 1;

    if v_url is null or v_secret is null then
        raise warning 'Feedback retention skipped: Vault maintenance secrets are not configured.';
        return;
    end if;

    perform net.http_post(
        url := v_url,
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || v_secret
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 10000
    );
end;
$$;


ALTER FUNCTION "public"."dispatch_feedback_retention_cleanup"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."drop_reimbursements_when_not_expense"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  delete from public.transaction_reimbursements where transaction_id = new.id;
  return new;
end;
$$;


ALTER FUNCTION "public"."drop_reimbursements_when_not_expense"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_reimbursement_target"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_type public.transaction_type;
  v_household_id uuid;
begin
  select type, household_id into v_type, v_household_id
  from public.transactions
  where id = new.transaction_id;

  if not found then
    raise exception 'Reimbursement references a transaction that does not exist.';
  end if;

  if v_type <> 'expense' then
    raise exception 'Reimbursements can only be added to expense transactions.';
  end if;

  if v_household_id <> new.household_id then
    raise exception 'Reimbursement household_id must match its transaction''s household_id.';
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."enforce_reimbursement_target"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_saving_pot_account_integrity"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_pot_id uuid;
begin
    for v_pot_id in
        select distinct candidate.pot_id
        from unnest(array[
            case when tg_op in ('UPDATE', 'DELETE') then old.pot_id else null end,
            case when tg_op in ('UPDATE', 'INSERT') then new.pot_id else null end
        ]) as candidate(pot_id)
        where candidate.pot_id is not null
    loop
        -- A cascading saving-pot delete removes the parent first, so there is
        -- no remaining contract to enforce for that pot.
        if exists (select 1 from public.saving_pots sp where sp.id = v_pot_id) then
            if exists (
                select 1
                from public.saving_pot_accounts spa
                join public.saving_pots sp on sp.id = spa.pot_id
                join public.accounts a on a.id = spa.account_id
                where spa.pot_id = v_pot_id
                  and a.household_id <> sp.household_id
            ) then
                raise exception using
                    errcode = '23514',
                    message = 'Every saving pot account must belong to the same household as its saving pot.';
            end if;

            if not exists (
                select 1
                from public.saving_pot_accounts spa
                join public.accounts a on a.id = spa.account_id
                join public.saving_pots sp on sp.id = spa.pot_id
                where spa.pot_id = v_pot_id
                  and a.household_id = sp.household_id
            ) then
                raise exception using
                    errcode = '23514',
                    message = 'A saving pot must retain at least one same-household account.';
            end if;
        end if;
    end loop;

    return null;
end;
$$;


ALTER FUNCTION "public"."enforce_saving_pot_account_integrity"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_transaction_allocations_integrity"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_transaction_id uuid;
begin
  for v_transaction_id in
    select distinct candidate.transaction_id
    from unnest(array[
      case when tg_op in ('UPDATE', 'DELETE') then old.transaction_id else null end,
      case when tg_op in ('UPDATE', 'INSERT') then new.transaction_id else null end
    ]) as candidate(transaction_id)
    where candidate.transaction_id is not null
  loop
    perform public.check_transaction_allocations_consistency(v_transaction_id);
  end loop;

  return null;
end;
$$;


ALTER FUNCTION "public"."enforce_transaction_allocations_integrity"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enqueue_pending_notification_pushes"("p_limit" integer DEFAULT 100) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions', 'vault'
    AS $$
declare
  v_url text;
  v_secret text;
  v_notification public.app_notifications%rowtype;
  v_queued integer := 0;
begin
  update public.app_notifications
  set push_dispatch_status = 'pending'
  where push_dispatch_status = 'processing'
    and push_dispatch_attempted_at < now() - interval '5 minutes';

  select decrypted_secret into v_url
  from vault.decrypted_secrets
  where name = 'notification_dispatch_url'
  limit 1;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'notification_webhook_secret'
  limit 1;

  if v_url is null or v_secret is null then return 0; end if;

  for v_notification in
    select *
    from public.app_notifications
    where push_dispatch_status = 'pending'
    order by created_at
    limit greatest(1, least(p_limit, 500))
  loop
    perform net.http_post(
      url := v_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_secret
      ),
      body := jsonb_build_object(
        'type', 'INSERT',
        'table', 'app_notifications',
        'schema', 'public',
        'record', to_jsonb(v_notification),
        'old_record', null
      ),
      timeout_milliseconds := 5000
    );
    v_queued := v_queued + 1;
  end loop;

  return v_queued;
end;
$$;


ALTER FUNCTION "public"."enqueue_pending_notification_pushes"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."ensure_saving_pot_category"("p_pot_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_pot public.saving_pots;
    v_category_id uuid;
    v_parent_id uuid;
begin
    select * into v_pot from public.saving_pots where id = p_pot_id;
    if v_pot.id is null then
        return null;
    end if;
    if v_pot.category_id is not null then
        return v_pot.category_id;
    end if;

    select c.id into v_category_id
      from public.categories c
     where c.household_id = v_pot.household_id
       and c.type = 'expense'
       and lower(btrim(c.name)) = lower(btrim(v_pot.name))
     order by c.is_archived asc, c.created_at asc
     limit 1;

    if v_category_id is null then
        v_parent_id := public.default_category_id(v_pot.household_id, 'savings');
        insert into public.categories (household_id, name, type, icon, parent_id, sort_order)
        values (
            v_pot.household_id, btrim(v_pot.name), 'expense', 'flag-outline', v_parent_id,
            coalesce((select max(sort_order) + 1 from public.categories where parent_id is not distinct from v_parent_id and household_id = v_pot.household_id), 0)
        )
        on conflict (household_id, type, name) do nothing
        returning id into v_category_id;
    end if;

    update public.saving_pots set category_id = v_category_id where id = p_pot_id;
    return v_category_id;
end;
$$;


ALTER FUNCTION "public"."ensure_saving_pot_category"("p_pot_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."execute_due_recurring_movements"("p_as_of_date" "date" DEFAULT ("timezone"('Europe/Lisbon'::"text", "now"()))::"date") RETURNS TABLE("completed_count" integer, "skipped_count" integer, "failed_count" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_rule public.recurring_transactions%rowtype;
  v_execution_id uuid;
  v_execution_status public.recurring_execution_status;
  v_destination_account_id uuid;
  v_transfer_group_id uuid;
  v_source_transaction_id uuid;
  v_destination_transaction_id uuid;
  v_source_balance numeric(14,2);
  v_scheduled_at timestamptz;
  v_next_run date;
  v_reached_end boolean;
begin
  completed_count := 0;
  skipped_count := 0;
  failed_count := 0;

  <<due_rules>>
  loop
    select rt.*
    into v_rule
    from public.recurring_transactions rt
    where rt.is_active
      and rt.next_run <= p_as_of_date
    order by rt.next_run, rt.created_at, rt.id
    limit 1
    for update skip locked;

    exit when not found;

    -- Rule's next occurrence falls on/after its end date: retire the rule,
    -- no transaction is generated for a date past its end.
    if v_rule.end_condition = 'date' and v_rule.next_run > v_rule.end_date then
      update public.recurring_transactions
      set is_active = false
      where id = v_rule.id;
      continue;
    end if;

    insert into public.recurring_run_executions (
      recurring_transaction_id,
      scheduled_for,
      status
    )
    values (v_rule.id, v_rule.next_run, 'pending')
    on conflict (recurring_transaction_id, scheduled_for) do nothing
    returning id into v_execution_id;

    if v_execution_id is null then
      select id, status
      into v_execution_id, v_execution_status
      from public.recurring_run_executions
      where recurring_transaction_id = v_rule.id
        and scheduled_for = v_rule.next_run
      for update;

      if v_execution_status in ('completed', 'skipped') then
        continue;
      end if;

      update public.recurring_run_executions
      set status = 'pending', skip_reason = null, error_message = null,
          transaction_ids = '{}', started_at = now(), finished_at = null
      where id = v_execution_id;
    end if;

    v_scheduled_at := v_rule.next_run::timestamp at time zone 'Europe/Lisbon';
    v_next_run := public.next_recurring_occurrence(
      v_rule.next_run,
      v_rule.frequency,
      v_rule.excluded_months
    );

    begin
      select a.initial_balance
      into v_source_balance
      from public.accounts a
      where a.id = v_rule.account_id
        and a.household_id = v_rule.household_id
        and not a.is_archived
      for update;

      if not found then
        update public.recurring_run_executions
        set status = 'skipped', skip_reason = 'source_account_unavailable', finished_at = now()
        where id = v_execution_id;

        update public.recurring_transactions
        set next_run = v_next_run, last_run = v_rule.next_run
        where id = v_rule.id;

        skipped_count := skipped_count + 1;
        continue;
      end if;

      if v_rule.rule_kind = 'transfer' then
        if v_rule.destination_pot_id is not null then
          select a.id
          into v_destination_account_id
          from public.saving_pot_accounts spa
          join public.accounts a on a.id = spa.account_id
          where spa.pot_id = v_rule.destination_pot_id
            and a.household_id = v_rule.household_id
            and not a.is_archived
          order by a.created_at, a.id
          limit 1;
        else
          v_destination_account_id := v_rule.destination_account_id;
        end if;

        if v_destination_account_id is null
          or v_destination_account_id = v_rule.account_id
          or not exists (
            select 1
            from public.accounts a
            where a.id = v_destination_account_id
              and a.household_id = v_rule.household_id
              and not a.is_archived
          ) then
          update public.recurring_run_executions
          set status = 'skipped', skip_reason = 'destination_account_unavailable', finished_at = now()
          where id = v_execution_id;

          update public.recurring_transactions
          set next_run = v_next_run, last_run = v_rule.next_run
          where id = v_rule.id;

          skipped_count := skipped_count + 1;
          continue;
        end if;
      end if;

      if v_rule.rule_kind = 'transfer' or v_rule.type = 'expense' then
        select a.initial_balance + coalesce(sum(
          case when t.type = 'income' then t.amount else -t.amount end
        ), 0)
        into v_source_balance
        from public.accounts a
        left join public.transactions t on t.account_id = a.id
        where a.id = v_rule.account_id
        group by a.id, a.initial_balance;

        if v_source_balance < v_rule.amount then
          update public.recurring_run_executions
          set status = 'skipped', skip_reason = 'insufficient_funds', finished_at = now()
          where id = v_execution_id;

          update public.recurring_transactions
          set next_run = v_next_run, last_run = v_rule.next_run
          where id = v_rule.id;

          skipped_count := skipped_count + 1;
          continue;
        end if;
      end if;

      if v_rule.rule_kind = 'transfer' then
        v_transfer_group_id := gen_random_uuid();

        insert into public.transactions (
          household_id, account_id, category_id, transfer_group_id,
          recurring_execution_id, title, notes, amount, type,
          transaction_date, created_by
        )
        values (
          v_rule.household_id, v_rule.account_id, v_rule.category_id, v_transfer_group_id,
          v_execution_id, v_rule.title, v_rule.notes, v_rule.amount, 'expense',
          v_scheduled_at, v_rule.created_by
        )
        returning id into v_source_transaction_id;

        insert into public.transactions (
          household_id, account_id, category_id, transfer_group_id, pot_id,
          recurring_execution_id, title, notes, amount, type,
          transaction_date, created_by
        )
        values (
          v_rule.household_id, v_destination_account_id, v_rule.category_id,
          v_transfer_group_id, v_rule.destination_pot_id, v_execution_id,
          v_rule.title, v_rule.notes, v_rule.amount, 'income',
          v_scheduled_at, v_rule.created_by
        )
        returning id into v_destination_transaction_id;

        update public.recurring_run_executions
        set status = 'completed', transaction_ids = array[v_source_transaction_id, v_destination_transaction_id],
            finished_at = now()
        where id = v_execution_id;
      else
        insert into public.transactions (
          household_id, account_id, category_id, pot_id, recurring_execution_id,
          title, notes, amount, type, transaction_date, created_by
        )
        values (
          v_rule.household_id, v_rule.account_id, v_rule.category_id, v_rule.pot_id,
          v_execution_id, v_rule.title, v_rule.notes, v_rule.amount, v_rule.type,
          v_scheduled_at, v_rule.created_by
        )
        returning id into v_source_transaction_id;

        update public.recurring_run_executions
        set status = 'completed', transaction_ids = array[v_source_transaction_id], finished_at = now()
        where id = v_execution_id;
      end if;

      v_reached_end := v_rule.end_condition = 'count'
        and (v_rule.occurrences_count + 1) >= v_rule.end_after_occurrences;

      update public.recurring_transactions
      set next_run = v_next_run,
          last_run = v_rule.next_run,
          occurrences_count = occurrences_count + 1,
          is_active = case when v_reached_end then false else is_active end
      where id = v_rule.id;

      completed_count := completed_count + 1;
    exception when others then
      update public.recurring_run_executions
      set status = 'failed', error_message = left(sqlerrm, 1000), finished_at = now()
      where id = v_execution_id;

      -- A malformed rule must not block every later scheduled movement.
      update public.recurring_transactions
      set next_run = v_next_run, last_run = v_rule.next_run
      where id = v_rule.id;

      failed_count := failed_count + 1;
    end;
  end loop;

  return next;
end;
$$;


ALTER FUNCTION "public"."execute_due_recurring_movements"("p_as_of_date" "date") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."execute_due_recurring_movements"("p_as_of_date" "date") IS 'Service-role-only recurring scheduler. Called by the protected execute-recurring-movements Edge Function. Honors end_condition: retires a rule instead of generating a movement once its next occurrence is past end_date, and after generating an occurrence that reaches end_after_occurrences.';



CREATE OR REPLACE FUNCTION "public"."feedback_storage_author_id"("p_name" "text") RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'storage', 'pg_temp'
    AS $_$
    select case
        when cardinality(storage.foldername(p_name)) = 3
         and (storage.foldername(p_name))[1]
             ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then ((storage.foldername(p_name))[1])::uuid
        else null
    end;
$_$;


ALTER FUNCTION "public"."feedback_storage_author_id"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."feedback_storage_feedback_id"("p_name" "text") RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'storage', 'pg_temp'
    AS $_$
    select case
        when cardinality(storage.foldername(p_name)) = 3
         and (storage.foldername(p_name))[2]
             ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then ((storage.foldername(p_name))[2])::uuid
        else null
    end;
$_$;


ALTER FUNCTION "public"."feedback_storage_feedback_id"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_ai_vault_secret"("p_user_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."get_ai_vault_secret"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_household_invitation_details"("p_token" "text") RETURNS TABLE("household_id" "uuid", "household_name" "text", "owner_name" "text", "owner_email" "text", "role" "public"."household_role", "expires_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_invite public.household_invitations%rowtype;
begin
    select *
    into v_invite
    from public.household_invitations hi
    where hi.token = p_token
      and hi.accepted_at is null
      and (hi.expires_at is null or hi.expires_at > now())
    limit 1;

    if not found then
        return;
    end if;

    return query
    select
        h.id as household_id,
        h.name as household_name,
        coalesce(p.full_name, p.email, 'Household owner') as owner_name,
        p.email as owner_email,
        v_invite.role,
        v_invite.expires_at
    from public.households h
    left join public.profiles p
      on p.id = h.owner_id
    where h.id = v_invite.household_id
      and h.deleted_at is null;
end;
$$;


ALTER FUNCTION "public"."get_household_invitation_details"("p_token" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_reimbursement_income_transaction"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if coalesce(current_setting('app.reimbursement_sync', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'INSERT' then
    raise exception 'Reimbursement income transactions are created automatically.'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then
    -- A cascade from deleting the reimbursement (or its expense) arrives
    -- after the reimbursement row is gone: allow that.
    if exists (select 1 from public.transaction_reimbursements where id = old.reimbursement_id) then
      raise exception 'This income was recorded by a reimbursement. Remove the reimbursement from its expense instead.'
        using errcode = 'check_violation';
    end if;
    return old;
  end if;

  if new.amount is distinct from old.amount
     or new.account_id is distinct from old.account_id
     or new.type is distinct from old.type
     or new.transaction_date is distinct from old.transaction_date
     or new.household_id is distinct from old.household_id
     or new.transfer_group_id is distinct from old.transfer_group_id
     or new.is_split is distinct from old.is_split
     or new.reimbursement_id is distinct from old.reimbursement_id then
    raise exception 'This income was recorded by a reimbursement. Edit the reimbursement from its expense instead.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."guard_reimbursement_income_transaction"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_replenishment_links"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."guard_replenishment_links"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_transaction_suggestion_write"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."guard_transaction_suggestion_write"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    insert into public.profiles (id, email, full_name, avatar_url)
    values (
        new.id,
        new.email,
        new.raw_user_meta_data->>'full_name',
        new.raw_user_meta_data->>'avatar_url'
    );

    return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."import_statement_batch"("p_batch_id" "uuid", "p_rows" "jsonb", "p_investment_account_id" "uuid" DEFAULT NULL::"uuid") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_batch public.transaction_import_batches%rowtype;
    v_row jsonb;
    v_src text;
    v_seen int[] := '{}';
    v_category uuid;
    v_date timestamptz;
    v_has_investment boolean := false;
    v_group uuid;
    v_count int := 0;
    v_counterpart uuid;
    v_pair uuid;
    v_pair_row public.transactions%rowtype;
    v_pairs_seen uuid[] := '{}';
    v_paired jsonb := '[]'::jsonb;
begin
    select * into v_batch from public.transaction_import_batches where id = p_batch_id for update;
    if not found then raise exception 'import_batch_not_found'; end if;
    -- A retry after a lost response: the first call already did the work.
    if v_batch.status = 'completed' then return v_batch.imported_rows; end if;
    if v_batch.status <> 'preview' then raise exception 'import_batch_not_preview'; end if;

    if (jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) > 0) is not true then
        raise exception 'invalid_rows' using detail = 'p_rows must be a non-empty JSON array';
    end if;
    if jsonb_array_length(p_rows) > v_batch.total_rows then
        raise exception 'invalid_rows' using detail = 'more rows than the statement has';
    end if;

    -- Validate every row before writing anything. Each check is NULL-safe: a missing field fails.
    for v_row in select value from jsonb_array_elements(p_rows) loop
        v_src := coalesce(v_row ->> 'source_row', '?');
        if (case when jsonb_typeof(v_row -> 'source_row') = 'number'
                 then (v_row ->> 'source_row')::numeric = trunc((v_row ->> 'source_row')::numeric)
                      and (v_row ->> 'source_row')::numeric between 2 and v_batch.total_rows + 1
                 else false end) is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: source_row', v_src);
        end if;
        if (v_row ->> 'source_row')::int = any(v_seen) then
            raise exception 'invalid_row' using detail = format('source_row %s: duplicate source_row', v_src);
        end if;
        v_seen := v_seen || (v_row ->> 'source_row')::int;
        if (jsonb_typeof(v_row -> 'fingerprint') = 'string' and btrim(v_row ->> 'fingerprint') <> '') is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: fingerprint', v_src);
        end if;
        if (jsonb_typeof(v_row -> 'title') = 'string' and btrim(v_row ->> 'title') <> '') is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: title', v_src);
        end if;
        if (case when jsonb_typeof(v_row -> 'amount') = 'number' then (v_row ->> 'amount')::numeric > 0 else false end) is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: amount', v_src);
        end if;
        if (jsonb_typeof(v_row -> 'type') = 'string' and v_row ->> 'type' in ('income', 'expense')) is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: type', v_src);
        end if;
        if (jsonb_typeof(v_row -> 'investment') = 'boolean') is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: investment', v_src);
        end if;
        if (coalesce(jsonb_typeof(v_row -> 'notes'), 'null') in ('null', 'string')) is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: notes', v_src);
        end if;
        if (jsonb_typeof(v_row -> 'transaction_date') = 'string') is not true then
            raise exception 'invalid_row' using detail = format('source_row %s: transaction_date', v_src);
        end if;
        begin
            v_date := (v_row ->> 'transaction_date')::date;
        exception when others then
            raise exception 'invalid_row' using detail = format('source_row %s: transaction_date', v_src);
        end;
        v_category := null;
        if coalesce(jsonb_typeof(v_row -> 'category_id'), 'null') <> 'null' then
            begin
                v_category := (v_row ->> 'category_id')::uuid;
            exception when others then
                raise exception 'invalid_row' using detail = format('source_row %s: category_id', v_src);
            end;
            -- The categories FK is not household-scoped, so check ownership here.
            if not exists (select 1 from public.categories c
                            where c.id = v_category and c.household_id = v_batch.household_id and not c.is_archived) then
                raise exception 'invalid_row' using detail = format('source_row %s: category_id', v_src);
            end if;
        end if;

        -- Optional other leg: an existing plain row to pair with, or an account to create it on.
        v_counterpart := null;
        v_pair := null;
        begin
            if coalesce(jsonb_typeof(v_row -> 'counterpart_account_id'), 'null') <> 'null' then
                v_counterpart := (v_row ->> 'counterpart_account_id')::uuid;
            end if;
            if coalesce(jsonb_typeof(v_row -> 'pair_transaction_id'), 'null') <> 'null' then
                v_pair := (v_row ->> 'pair_transaction_id')::uuid;
            end if;
        exception when others then
            raise exception 'invalid_row' using detail = format('source_row %s: counterpart', v_src);
        end;
        if (v_counterpart is not null or v_pair is not null) and (v_row ->> 'investment')::boolean then
            raise exception 'invalid_row' using detail = format('source_row %s: counterpart on an investment row', v_src);
        end if;
        if v_counterpart is not null and (
            v_counterpart = v_batch.account_id
            or not exists (select 1 from public.accounts a
                            where a.id = v_counterpart and a.household_id = v_batch.household_id and not a.is_archived)
        ) then
            raise exception 'invalid_row' using detail = format('source_row %s: counterpart_account_id', v_src);
        end if;
        if v_pair is not null then
            select * into v_pair_row from public.transactions where id = v_pair for update;
            if not found
               or v_pair = any(v_pairs_seen)
               or v_pair_row.household_id <> v_batch.household_id
               or v_pair_row.account_id = v_batch.account_id
               or v_pair_row.type::text = v_row ->> 'type'
               or v_pair_row.amount <> (v_row ->> 'amount')::numeric
               or (v_counterpart is not null and v_counterpart <> v_pair_row.account_id)
               or public.transfer_pair_problem(v_pair) is not null then
                raise exception 'invalid_row' using detail = format('source_row %s: pair_transaction_id', v_src);
            end if;
            v_pairs_seen := v_pairs_seen || v_pair;
        end if;

        v_has_investment := v_has_investment or (v_row ->> 'investment')::boolean;
    end loop;

    if v_has_investment and (
        p_investment_account_id is null
        or p_investment_account_id = v_batch.account_id
        or not exists (select 1 from public.accounts a
                        where a.id = p_investment_account_id and a.household_id = v_batch.household_id and not a.is_archived)
    ) then
        raise exception 'invalid_investment_account';
    end if;

    -- Cross-batch idempotency: never import a statement row twice, even from a new batch.
    if exists (
        select 1
          from public.transactions t
          join jsonb_array_elements(p_rows) r on t.import_fingerprint = r.value ->> 'fingerprint'
         where t.household_id = v_batch.household_id
           and (t.account_id = v_batch.account_id or t.original_account_id = v_batch.account_id)
    ) then
        raise exception 'already_imported';
    end if;

    for v_row in select value from jsonb_array_elements(p_rows) loop
        v_date := ((v_row ->> 'transaction_date')::date)::timestamp at time zone 'UTC';
        v_pair := nullif(v_row ->> 'pair_transaction_id', '')::uuid;
        v_counterpart := coalesce(
            nullif(v_row ->> 'counterpart_account_id', '')::uuid,
            case when (v_row ->> 'investment')::boolean then p_investment_account_id end
        );
        v_group := case when v_pair is not null or v_counterpart is not null then gen_random_uuid() end;
        insert into public.transactions (
            household_id, account_id, category_id, transfer_group_id, title, notes, amount, type,
            transaction_date, created_by, import_batch_id, import_source_row, import_fingerprint
        ) values (
            v_batch.household_id, v_batch.account_id,
            case when v_group is null then (v_row ->> 'category_id')::uuid end,
            v_group, btrim(v_row ->> 'title'), v_row ->> 'notes', (v_row ->> 'amount')::numeric,
            (v_row ->> 'type')::public.transaction_type, v_date, v_batch.created_by,
            p_batch_id, (v_row ->> 'source_row')::int, v_row ->> 'fingerprint'
        );
        if v_pair is not null then
            -- The existing row becomes the other leg; its category is kept in the batch for undo.
            select category_id into v_category from public.transactions where id = v_pair;
            v_paired := v_paired || jsonb_build_array(jsonb_build_object('id', v_pair, 'category_id', v_category));
            update public.transactions set transfer_group_id = v_group, category_id = null where id = v_pair;
        elsif v_counterpart is not null then
            -- Counterpart leg: no provenance (the provenance CHECK/UNIQUE allow only one row per source row).
            insert into public.transactions (
                household_id, account_id, transfer_group_id, title, notes, amount, type, transaction_date, created_by
            ) values (
                v_batch.household_id, v_counterpart, v_group, btrim(v_row ->> 'title'), v_row ->> 'notes',
                (v_row ->> 'amount')::numeric,
                case when v_row ->> 'type' = 'income' then 'expense' else 'income' end::public.transaction_type,
                v_date, v_batch.created_by
            );
        end if;
        v_count := v_count + 1;
    end loop;

    update public.transaction_import_batches
       set status = 'completed', imported_rows = v_count, skipped_rows = greatest(0, total_rows - v_count), completed_at = now(),
           mapping = case when jsonb_array_length(v_paired) > 0
                          then coalesce(mapping, '{}'::jsonb) || jsonb_build_object('paired_transactions', v_paired)
                          else mapping end
     where id = p_batch_id;
    return v_count;
end;
$$;


ALTER FUNCTION "public"."import_statement_batch"("p_batch_id" "uuid", "p_rows" "jsonb", "p_investment_account_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."import_statement_batch"("p_batch_id" "uuid", "p_rows" "jsonb", "p_investment_account_id" "uuid") IS 'Imports the selected rows of a statement preview into the batch account in one transaction. ETF rows (investment = true) become transfer pairs with p_investment_account_id; only the statement-account leg carries import provenance. Idempotent: a completed batch returns its count, and fingerprints already on the account raise already_imported. Every row is validated (NULL-safe) before anything is written.';



CREATE OR REPLACE FUNCTION "public"."increment_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_input_tokens" integer, "p_output_tokens" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."increment_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_input_tokens" integer, "p_output_tokens" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_household_admin"("p_household_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select exists (
        select 1
        from public.household_members hm
        join public.households h
            on h.id = hm.household_id
        where hm.household_id = p_household_id
          and hm.user_id = p_user_id
          and hm.status = 'accepted'
          and hm.role in ('owner', 'admin')
          and h.deleted_at is null
    );
$$;


ALTER FUNCTION "public"."is_household_admin"("p_household_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_household_member"("p_household_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select exists (
        select 1
        from public.household_members hm
        join public.households h
            on h.id = hm.household_id
        where hm.household_id = p_household_id
          and hm.user_id = p_user_id
          and hm.status = 'accepted'
          and h.deleted_at is null
    );
$$;


ALTER FUNCTION "public"."is_household_member"("p_household_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_household_owner"("p_household_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select exists (
        select 1
        from public.household_members hm
        join public.households h
            on h.id = hm.household_id
        where hm.household_id = p_household_id
          and hm.user_id = p_user_id
          and hm.status = 'accepted'
          and hm.role = 'owner'
          and h.deleted_at is null
    );
$$;


ALTER FUNCTION "public"."is_household_owner"("p_household_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_platform_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select exists (
        select 1
        from public.platform_admins pa
        where pa.user_id = auth.uid()
          and pa.is_active
    );
$$;


ALTER FUNCTION "public"."is_platform_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_usable_capture_account"("p_household_id" "uuid", "p_account_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select p_account_id is null or exists (
        select 1 from public.accounts a
         where a.id = p_account_id and a.household_id = p_household_id and not a.is_archived
           and (a.owner_profile_id is null or a.owner_profile_id = (select auth.uid()))
    );
$$;


ALTER FUNCTION "public"."is_usable_capture_account"("p_household_id" "uuid", "p_account_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."leave_household"("p_household_id" "uuid") RETURNS TABLE("success" boolean, "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_current_user_id uuid := auth.uid();
    v_user_is_owner boolean;
    v_remaining_count integer;
    v_default_household uuid;
begin
    -- Validate current user is authenticated
    if v_current_user_id is null then
        return query select false, 'You must be authenticated.'::text;
        return;
    end if;

    -- Verify household exists
    if not exists(select 1 from public.households where id = p_household_id) then
        return query select false, 'Household not found.'::text;
        return;
    end if;

    -- Verify user is a member
    if not exists(
        select 1 from public.household_members
        where household_id = p_household_id and user_id = v_current_user_id
    ) then
        return query select false, 'You are not a member of this household.'::text;
        return;
    end if;

    -- Check if user is the owner
    select role = 'owner'
    into v_user_is_owner
    from public.household_members
    where household_id = p_household_id and user_id = v_current_user_id;

    if v_user_is_owner then
        -- Count other members to see if someone else can take over
        select count(*)
        into v_remaining_count
        from public.household_members
        where household_id = p_household_id and user_id != v_current_user_id and status = 'accepted';

        if v_remaining_count = 0 then
            return query select false, 'You cannot leave as the sole owner. Transfer ownership first.'::text;
            return;
        end if;
    end if;

    -- Clear default_household_id if this is their default
    select default_household_id into v_default_household
    from public.profiles
    where id = v_current_user_id;

    if v_default_household = p_household_id then
        update public.profiles
        set default_household_id = null
        where id = v_current_user_id;
    end if;

    -- Remove the member
    delete from public.household_members
    where household_id = p_household_id and user_id = v_current_user_id;

    return query select true, 'Left household successfully.'::text;
end;
$$;


ALTER FUNCTION "public"."leave_household"("p_household_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_account_ledger"("p_household_id" "uuid", "p_account_id" "uuid", "p_limit" integer DEFAULT 25, "p_offset" integer DEFAULT 0) RETURNS TABLE("movement_id" "uuid", "transaction_id" "uuid", "movement_kind" "text", "title" "text", "is_split" boolean, "is_transfer" boolean, "amount" numeric, "transaction_date" timestamp with time zone, "created_at" timestamp with time zone, "running_balance" numeric, "original_source_type" "text", "original_account_id" "uuid", "original_account_name" "text", "original_pot_id" "uuid", "original_pot_name" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  with account as (
    select a.id, a.initial_balance
    from public.accounts a
    where a.id = p_account_id
      and a.household_id = p_household_id
  ),
  direct_legs as (
    select
      t.id as movement_id,
      t.id as transaction_id,
      t.type::text as movement_kind,
      t.title,
      false as is_split,
      (t.transfer_group_id is not null) as is_transfer,
      t.amount,
      t.transaction_date,
      t.created_at,
      t.original_source_type,
      t.original_account_id,
      oa.name as original_account_name,
      t.original_pot_id,
      op.name as original_pot_name
    from public.transactions t
    left join public.accounts oa on oa.id = t.original_account_id
    left join public.saving_pots op on op.id = t.original_pot_id
    where t.household_id = p_household_id
      and t.account_id = p_account_id
      and t.is_split = false
  ),
  split_legs as (
    select
      ta.id as movement_id,
      t.id as transaction_id,
      t.type::text as movement_kind,
      t.title,
      true as is_split,
      false as is_transfer,
      ta.amount,
      t.transaction_date,
      t.created_at,
      ta.original_source_type,
      ta.original_account_id,
      oaa.name as original_account_name,
      ta.original_pot_id,
      oap.name as original_pot_name
    from public.transaction_allocations ta
    join public.transactions t on t.id = ta.transaction_id
    left join public.accounts oaa on oaa.id = ta.original_account_id
    left join public.saving_pots oap on oap.id = ta.original_pot_id
    where t.household_id = p_household_id
      and ta.account_id = p_account_id
  ),
  legs as (
    select * from direct_legs
    union all
    select * from split_legs
  ),
  ledger as (
    select
      legs.*,
      account.initial_balance
        + sum(
            case when legs.movement_kind = 'income' then legs.amount else -legs.amount end
          ) over (
            order by legs.transaction_date, legs.created_at, legs.transaction_id, legs.movement_id
            rows between unbounded preceding and current row
          ) as running_balance
    from legs
    cross join account
  )
  select
    movement_id,
    transaction_id,
    movement_kind,
    title,
    is_split,
    is_transfer,
    amount,
    transaction_date,
    created_at,
    running_balance,
    original_source_type,
    original_account_id,
    original_account_name,
    original_pot_id,
    original_pot_name
  from ledger
  order by transaction_date desc, created_at desc, transaction_id desc, movement_id desc
  limit p_limit offset p_offset;
$$;


ALTER FUNCTION "public"."list_account_ledger"("p_household_id" "uuid", "p_account_id" "uuid", "p_limit" integer, "p_offset" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."list_account_ledger"("p_household_id" "uuid", "p_account_id" "uuid", "p_limit" integer, "p_offset" integer) IS 'Paginated, newest-first ledger for ONE account, with a real running balance after every row -- including split transactions, unlike list_transaction_movements/balance_after_transaction which return null for those. A transfer appears as two independent rows (one per account) rather than a merged movement, since each leg already carries the right sign and balance for its own account. original_source_type/original_account_id/original_account_name/original_pot_id/original_pot_name are set on a row a replenishment has reassigned (see confirm_replenishment_run) -- the account/pot this row''s money originally came from, before that; all null on a row that has never been replenished.';



CREATE OR REPLACE FUNCTION "public"."list_feedback_retention_objects"("p_withdrawn_days" integer DEFAULT 30, "p_closed_days" integer DEFAULT 365, "p_limit" integer DEFAULT 500) RETURNS TABLE("storage_path" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'storage', 'pg_temp'
    AS $$
begin
    if p_withdrawn_days < 1 or p_closed_days < 30 or p_limit not between 1 and 1000 then
        raise exception 'Invalid feedback retention arguments' using errcode = '22023';
    end if;

    return query
    select candidates.name
    from (
        select o.name, o.created_at
        from storage.objects o
        join public.feedback_attachments a on a.storage_path = o.name
        join public.app_feedback f on f.id = a.feedback_id
        where o.bucket_id = 'feedback-screenshots'
          and (
              (f.withdrawn_at is not null and f.updated_at < now() - make_interval(days => p_withdrawn_days))
              or (f.status in ('resolved', 'closed', 'rejected') and f.updated_at < now() - make_interval(days => p_closed_days))
          )

        union all

        select o.name, o.created_at
        from storage.objects o
        where o.bucket_id = 'feedback-screenshots'
          and o.created_at < now() - interval '1 day'
          and not exists (
              select 1 from public.feedback_attachments a where a.storage_path = o.name
          )
    ) candidates
    order by candidates.created_at
    limit p_limit;
end;
$$;


ALTER FUNCTION "public"."list_feedback_retention_objects"("p_withdrawn_days" integer, "p_closed_days" integer, "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_my_household_invitations"() RETURNS TABLE("id" "uuid", "household_id" "uuid", "household_name" "text", "email" "text", "role" "public"."household_role", "token" "text", "expires_at" timestamp with time zone, "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_user_id uuid := auth.uid();
    v_email text;
begin
    if v_user_id is null then
        raise exception 'You must be authenticated to list invitations.';
    end if;

    select p.email into v_email
    from public.profiles p
    where p.id = v_user_id;

    if v_email is null then
        raise exception 'Profile not found for authenticated user.';
    end if;

    return query
    select
        hi.id,
        hi.household_id,
        h.name as household_name,
        hi.email,
        hi.role,
        hi.token,
        hi.expires_at,
        hi.created_at
    from public.household_invitations hi
    join public.households h on h.id = hi.household_id
    where lower(hi.email) = lower(v_email)
      and hi.accepted_at is null
      and (hi.expires_at is null or hi.expires_at > now())
    order by hi.created_at desc;
end;
$$;


ALTER FUNCTION "public"."list_my_household_invitations"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_transaction_movements"("p_household_id" "uuid", "p_kind" "text" DEFAULT NULL::"text", "p_account_id" "uuid" DEFAULT NULL::"uuid", "p_source_account_id" "uuid" DEFAULT NULL::"uuid", "p_destination_account_id" "uuid" DEFAULT NULL::"uuid", "p_category_id" "uuid" DEFAULT NULL::"uuid", "p_uncategorized" boolean DEFAULT false, "p_created_by" "uuid" DEFAULT NULL::"uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date", "p_sort" "text" DEFAULT 'newest'::"text", "p_limit" integer DEFAULT 25, "p_offset" integer DEFAULT 0, "p_exclude_transfers" boolean DEFAULT false, "p_search" "text" DEFAULT NULL::"text", "p_min_amount" numeric DEFAULT NULL::numeric, "p_max_amount" numeric DEFAULT NULL::numeric, "p_account_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS TABLE("movement_id" "uuid", "movement_kind" "text", "household_id" "uuid", "transaction_id" "uuid", "transfer_group_id" "uuid", "source_transaction_id" "uuid", "destination_transaction_id" "uuid", "account_id" "uuid", "source_account_id" "uuid", "destination_account_id" "uuid", "category_id" "uuid", "created_by" "uuid", "title" "text", "notes" "text", "merchant_name" "text", "amount" numeric, "balance_after_transaction" numeric, "destination_balance_after_transaction" numeric, "is_split" boolean, "transaction_date" timestamp with time zone, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "monthly_budget_run_id" "uuid", "generated_by_rule_id" "uuid", "recurring_execution_id" "uuid", "budget_section" "public"."monthly_budget_section", "account" "jsonb", "source_account" "jsonb", "destination_account" "jsonb", "category" "jsonb", "created_by_profile" "jsonb", "allocations" "jsonb", "original_source_type" "text", "original_account_id" "uuid", "original_pot_id" "uuid", "original_account" "jsonb", "original_pot" "jsonb")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  with transfer_integrity as (
    select t.transfer_group_id
    from public.transactions t
    where t.household_id = p_household_id
      and t.transfer_group_id is not null
    group by t.transfer_group_id
    having count(*) = 2
      and count(*) filter (where t.type = 'expense') = 1
      and count(*) filter (where t.type = 'income') = 1
  ),
  regular as (
    select
      t.id as movement_id,
      t.type::text as movement_kind,
      t.household_id,
      t.id as transaction_id,
      t.transfer_group_id,
      null::uuid as source_transaction_id,
      null::uuid as destination_transaction_id,
      t.account_id,
      null::uuid as source_account_id,
      null::uuid as destination_account_id,
      t.category_id,
      t.created_by,
      t.title,
      t.notes,
      t.merchant_name,
      t.amount,
      t.is_split,
      t.transaction_date,
      t.created_at,
      t.updated_at,
      t.monthly_budget_run_id,
      t.generated_by_rule_id,
      t.recurring_execution_id,
      t.budget_section,
      jsonb_build_object('id', a.id, 'name', a.name, 'owner_profile_id', a.owner_profile_id) as account,
      null::jsonb as source_account,
      null::jsonb as destination_account,
      case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon) end as category,
      case when p.id is null then null else jsonb_build_object('id', p.id, 'full_name', p.full_name) end as created_by_profile,
      t.original_source_type,
      t.original_account_id,
      t.original_pot_id,
      case when oa.id is null then null else jsonb_build_object('id', oa.id, 'name', oa.name, 'owner_profile_id', oa.owner_profile_id) end as original_account,
      case when op.id is null then null else jsonb_build_object('id', op.id, 'name', op.name) end as original_pot
    from public.transactions t
    join public.accounts a on a.id = t.account_id
    left join public.categories c on c.id = t.category_id
    left join public.profiles p on p.id = t.created_by
    left join public.accounts oa on oa.id = t.original_account_id
    left join public.saving_pots op on op.id = t.original_pot_id
    where t.household_id = p_household_id
      and t.transfer_group_id is null
  ),
  transfers as (
    select
      outgoing.transfer_group_id as movement_id,
      'transfer'::text as movement_kind,
      outgoing.household_id,
      null::uuid as transaction_id,
      outgoing.transfer_group_id,
      outgoing.id as source_transaction_id,
      incoming.id as destination_transaction_id,
      null::uuid as account_id,
      outgoing.account_id as source_account_id,
      incoming.account_id as destination_account_id,
      outgoing.category_id,
      outgoing.created_by,
      outgoing.title,
      outgoing.notes,
      outgoing.merchant_name,
      outgoing.amount,
      false as is_split,
      outgoing.transaction_date,
      greatest(outgoing.created_at, incoming.created_at) as created_at,
      greatest(outgoing.updated_at, incoming.updated_at) as updated_at,
      outgoing.monthly_budget_run_id,
      outgoing.generated_by_rule_id,
      outgoing.recurring_execution_id,
      outgoing.budget_section,
      null::jsonb as account,
      jsonb_build_object('id', source.id, 'name', source.name, 'owner_profile_id', source.owner_profile_id) as source_account,
      jsonb_build_object('id', destination.id, 'name', destination.name, 'owner_profile_id', destination.owner_profile_id) as destination_account,
      case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon) end as category,
      case when p.id is null then null else jsonb_build_object('id', p.id, 'full_name', p.full_name) end as created_by_profile,
      null::text as original_source_type,
      null::uuid as original_account_id,
      null::uuid as original_pot_id,
      null::jsonb as original_account,
      null::jsonb as original_pot
    from transfer_integrity valid
    join public.transactions outgoing
      on outgoing.transfer_group_id = valid.transfer_group_id and outgoing.household_id = p_household_id and outgoing.type = 'expense'
    join public.transactions incoming
      on incoming.transfer_group_id = valid.transfer_group_id and incoming.household_id = p_household_id and incoming.type = 'income'
    join public.accounts source on source.id = outgoing.account_id
    join public.accounts destination on destination.id = incoming.account_id
    left join public.categories c on c.id = outgoing.category_id
    left join public.profiles p on p.id = outgoing.created_by
  ),
  movements as (
    select * from regular
    union all
    select * from transfers
  ),
  page as materialized (
    select m.*
    from movements m
    where (p_kind is null or m.movement_kind = p_kind)
      and (not p_exclude_transfers or m.movement_kind <> 'transfer')
      and (
        p_account_id is null
        or m.account_id = p_account_id
        or m.source_account_id = p_account_id
        or m.destination_account_id = p_account_id
        or exists (
          select 1
          from public.transaction_allocations ta
          where ta.transaction_id = m.transaction_id
            and ta.account_id = p_account_id
        )
      )
      and (
        p_account_ids is null
        or m.account_id = any(p_account_ids)
        or m.source_account_id = any(p_account_ids)
        or m.destination_account_id = any(p_account_ids)
        or exists (
          select 1
          from public.transaction_allocations ta
          where ta.transaction_id = m.transaction_id
            and ta.account_id = any(p_account_ids)
        )
      )
      and (p_source_account_id is null or m.source_account_id = p_source_account_id)
      and (p_destination_account_id is null or m.destination_account_id = p_destination_account_id)
      and (not p_uncategorized or (m.movement_kind <> 'transfer' and m.category_id is null))
      and (
        p_uncategorized
        or p_category_id is null
        or m.category_id = p_category_id
        or m.category_id in (
          select c.id
          from public.categories c
          where c.parent_id = p_category_id
            and c.household_id = p_household_id
        )
      )
      and (p_created_by is null or m.created_by = p_created_by)
      and (p_from is null or m.transaction_date::date >= p_from)
      and (p_to is null or m.transaction_date::date <= p_to)
      and (
        p_search is null
        or btrim(p_search) = ''
        or m.title ilike '%' || p_search || '%'
        or m.notes ilike '%' || p_search || '%'
        or m.merchant_name ilike '%' || p_search || '%'
      )
      and (p_min_amount is null or m.amount >= p_min_amount)
      and (p_max_amount is null or m.amount <= p_max_amount)
    order by
      case when p_sort = 'amount_asc' then m.amount end asc,
      case when p_sort = 'amount_desc' then m.amount end desc,
      case when p_sort = 'title_asc' then lower(m.title) end asc,
      case when p_sort = 'title_desc' then lower(m.title) end desc,
      case when p_sort = 'oldest' then m.transaction_date end asc,
      case when p_sort in ('amount_asc', 'amount_desc') then m.transaction_date end desc,
      case when p_sort not in ('oldest', 'amount_asc', 'amount_desc', 'title_asc', 'title_desc') then m.transaction_date end desc,
      m.created_at desc,
      m.movement_id desc
    limit greatest(1, least(coalesce(p_limit, 25), 500))
    offset greatest(0, coalesce(p_offset, 0))
  )
  select
    pg.movement_id,
    pg.movement_kind,
    pg.household_id,
    pg.transaction_id,
    pg.transfer_group_id,
    pg.source_transaction_id,
    pg.destination_transaction_id,
    pg.account_id,
    pg.source_account_id,
    pg.destination_account_id,
    pg.category_id,
    pg.created_by,
    pg.title,
    pg.notes,
    pg.merchant_name,
    pg.amount,
    public.balance_after_transaction(bt) as balance_after_transaction,
    case when dt.id is null then null else public.balance_after_transaction(dt) end as destination_balance_after_transaction,
    pg.is_split,
    pg.transaction_date,
    pg.created_at,
    pg.updated_at,
    pg.monthly_budget_run_id,
    pg.generated_by_rule_id,
    pg.recurring_execution_id,
    pg.budget_section,
    pg.account,
    pg.source_account,
    pg.destination_account,
    pg.category,
    pg.created_by_profile,
    case
      when not pg.is_split then null
      else (
        select jsonb_agg(
          jsonb_build_object(
            'id', ta.id,
            'source_type', ta.source_type,
            'account_id', ta.account_id,
            'account_name', aa.name,
            'account_owner_profile_id', aa.owner_profile_id,
            'pot_id', ta.pot_id,
            'pot_name', sp.name,
            'amount', ta.amount,
            'running_balance', case
              when ta.source_type = 'account'
              then public.account_running_balance(ta.account_id, bt.transaction_date, bt.created_at, bt.id, ta.id)
              else null
            end,
            'original_source_type', ta.original_source_type,
            'original_account_id', ta.original_account_id,
            'original_account_name', oaa.name,
            'original_pot_id', ta.original_pot_id,
            'original_pot_name', osp.name
          )
          order by ta.sort_order
        )
        from public.transaction_allocations ta
        left join public.accounts aa on aa.id = ta.account_id
        left join public.saving_pots sp on sp.id = ta.pot_id
        left join public.accounts oaa on oaa.id = ta.original_account_id
        left join public.saving_pots osp on osp.id = ta.original_pot_id
        where ta.transaction_id = pg.transaction_id
      )
    end as allocations,
    pg.original_source_type,
    pg.original_account_id,
    pg.original_pot_id,
    pg.original_account,
    pg.original_pot
  from page pg
  -- regular rows: the transaction itself; transfers: the outgoing leg.
  join public.transactions bt on bt.id = coalesce(pg.transaction_id, pg.source_transaction_id)
  left join public.transactions dt on dt.id = pg.destination_transaction_id
  order by
    case when p_sort = 'amount_asc' then pg.amount end asc,
    case when p_sort = 'amount_desc' then pg.amount end desc,
    case when p_sort = 'title_asc' then lower(pg.title) end asc,
    case when p_sort = 'title_desc' then lower(pg.title) end desc,
    case when p_sort = 'oldest' then pg.transaction_date end asc,
    case when p_sort in ('amount_asc', 'amount_desc') then pg.transaction_date end desc,
    case when p_sort not in ('oldest', 'amount_asc', 'amount_desc', 'title_asc', 'title_desc') then pg.transaction_date end desc,
    pg.created_at desc,
    pg.movement_id desc;
$$;


ALTER FUNCTION "public"."list_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_sort" "text", "p_limit" integer, "p_offset" integer, "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."list_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_sort" "text", "p_limit" integer, "p_offset" integer, "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) IS 'Lists paginated transaction and completed-transfer movements, including the account balance after the transaction or transfer source transaction (now split-aware -- see account_running_balance()), the transfer destination account''s balance after the transfer arrived (destination_balance_after_transaction, null for non-transfer rows), whether the row is a split transaction (is_split; always false for transfers, which cannot be split), the full funding-source breakdown for split transactions (allocations: array of {id, source_type, account_id, account_name, account_owner_profile_id, pot_id, pot_name, amount, running_balance, original_source_type, original_account_id, original_account_name, original_pot_id, original_pot_name}, ordered by sort_order; null for non-split rows and all transfers), and, for a non-split row that a replenishment has ever reassigned, the source it was originally recorded against (original_source_type/original_account_id/original_pot_id plus joined original_account/original_pot {id, name} objects -- all null on a row that has never been replenished, and always null on transfer rows, which replenishment never touches). Supports sorting by date, amount, or title. Filtering by a parent category also includes its subcategories. p_exclude_transfers drops transfer rows server-side. p_search matches title/notes/merchant_name case-insensitively. p_min_amount/p_max_amount bound the amount column inclusively. p_account_ids matches a movement touching ANY of the given accounts (account_id, source_account_id, or destination_account_id) -- used by the replenishment wizard to show transactions across multiple "accounts to replenish" at once.';



CREATE OR REPLACE FUNCTION "public"."list_transaction_tag_transactions"("p_household_id" "uuid", "p_tag_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("transaction_id" "uuid", "transaction_date" timestamp with time zone, "title" "text", "notes" "text", "amount" numeric, "reimbursed_total" numeric, "net_amount" numeric, "is_split" boolean, "category_id" "uuid", "category_name" "text", "category_icon" "text", "account_id" "uuid", "account_name" "text", "created_by" "uuid", "created_by_name" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select
    t.id as transaction_id,
    t.transaction_date,
    t.title,
    t.notes,
    t.amount,
    coalesce(re.reimbursed_total, 0)::numeric as reimbursed_total,
    (t.amount - coalesce(re.reimbursed_total, 0))::numeric as net_amount,
    t.is_split,
    t.category_id,
    c.name as category_name,
    c.icon as category_icon,
    t.account_id,
    ac.name as account_name,
    t.created_by,
    p.full_name as created_by_name
  from public.transaction_tag_assignments a
  join public.transactions t
    on t.id = a.transaction_id
   and t.household_id = a.household_id
  left join public.categories c on c.id = t.category_id
  left join public.accounts ac on ac.id = t.account_id
  left join public.profiles p on p.id = t.created_by
  left join (
    select r.transaction_id, sum(r.amount) as reimbursed_total
    from public.transaction_reimbursements r
    where r.household_id = p_household_id
    group by r.transaction_id
  ) re on re.transaction_id = t.id
  where a.household_id = p_household_id
    and a.tag_id = p_tag_id
    and t.type = 'expense'
    and t.transfer_group_id is null
    and (p_from is null or t.transaction_date::date >= p_from)
    and (p_to is null or t.transaction_date::date <= p_to)
  order by t.transaction_date desc, t.created_at desc;
$$;


ALTER FUNCTION "public"."list_transaction_tag_transactions"("p_household_id" "uuid", "p_tag_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."match_planned_item_occurrence"("p_occurrence_id" "uuid", "p_transaction_id" "uuid", "p_matched_by" "uuid") RETURNS "public"."planned_item_occurrences"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_occurrence public.planned_item_occurrences%rowtype;
    v_transaction public.transactions%rowtype;
    v_expected_type public.transaction_type;
begin
    select * into v_occurrence
      from public.planned_item_occurrences
     where id = p_occurrence_id
     for update;

    if not found then
        raise exception 'Planned item occurrence % not found', p_occurrence_id;
    end if;

    if not public.is_household_admin(v_occurrence.household_id, auth.uid()) then
        raise exception 'Only household admins can match a planned item occurrence';
    end if;

    select * into v_transaction
      from public.transactions
     where id = p_transaction_id
     for update;

    if not found then
        raise exception 'Transaction % not found', p_transaction_id;
    end if;

    if v_transaction.household_id <> v_occurrence.household_id then
        raise exception 'Transaction % does not belong to the same household as occurrence %', p_transaction_id, p_occurrence_id;
    end if;

    -- source_account_id is null iff the occurrence is inflow (see
    -- planned_items_source_account_by_direction); an inflow occurrence
    -- must match an income transaction, an outflow one an expense.
    v_expected_type := case when v_occurrence.source_account_id is null then 'income' else 'expense' end;
    if v_transaction.type <> v_expected_type then
        raise exception 'Transaction % is type %, but occurrence % needs a % transaction',
            p_transaction_id, v_transaction.type, p_occurrence_id, v_expected_type;
    end if;

    insert into public.planned_item_matches (occurrence_id, transaction_id, matched_by)
    values (p_occurrence_id, p_transaction_id, p_matched_by);

    update public.planned_item_occurrences
       set status = 'matched'
     where id = p_occurrence_id
     returning * into v_occurrence;

    return v_occurrence;
exception
    when unique_violation then
        if exists (select 1 from public.planned_item_matches where occurrence_id = p_occurrence_id) then
            raise exception 'Occurrence % is already matched to a transaction', p_occurrence_id;
        else
            raise exception 'Transaction % is already matched to another occurrence', p_transaction_id;
        end if;
end;
$$;


ALTER FUNCTION "public"."match_planned_item_occurrence"("p_occurrence_id" "uuid", "p_transaction_id" "uuid", "p_matched_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."materialize_planned_item_occurrences"("p_household_id" "uuid", "p_month" "date", "p_resolved" "jsonb") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_entry jsonb;
    v_occ jsonb;
    v_dest jsonb;
    v_occurrence_id uuid;
    v_planned_item_id uuid;
    v_count integer := 0;
begin
    if not public.is_household_admin(p_household_id, auth.uid()) then
        raise exception 'Only household admins can materialize planned item occurrences';
    end if;

    p_resolved := coalesce(p_resolved, '[]'::jsonb);
    if jsonb_typeof(p_resolved) <> 'array' then
        raise exception 'Resolved occurrences must be a JSON array';
    end if;

    for v_entry in select value from jsonb_array_elements(p_resolved)
    loop
        v_occ := v_entry -> 'occurrence';
        if v_occ is null then
            raise exception 'Resolved occurrence entry is missing "occurrence"';
        end if;

        v_planned_item_id := nullif(v_occ ->> 'plannedItemId', '')::uuid;
        if v_planned_item_id is null then
            raise exception 'Resolved occurrence entry is missing a valid plannedItemId';
        end if;

        if not exists (
            select 1 from public.planned_items pi
             where pi.id = v_planned_item_id
               and pi.household_id = p_household_id
        ) then
            raise exception 'Planned item % does not belong to household %', v_planned_item_id, p_household_id;
        end if;

        insert into public.planned_item_occurrences (
            planned_item_id, household_id, month, status, expected_amount,
            source_account_id, category_id, is_estimate, source_definition_version,
            is_overridden
        ) values (
            v_planned_item_id,
            p_household_id,
            p_month,
            'planned',
            (v_occ ->> 'expectedAmount')::numeric,
            nullif(v_occ ->> 'sourceAccountId', '')::uuid,
            (v_occ ->> 'categoryId')::uuid,
            coalesce((v_occ ->> 'isEstimate')::boolean, false),
            coalesce((v_occ ->> 'sourceDefinitionVersion')::integer, 1),
            false
        )
        on conflict (planned_item_id, month) do update
            set expected_amount = excluded.expected_amount,
                source_account_id = excluded.source_account_id,
                category_id = excluded.category_id,
                is_estimate = excluded.is_estimate,
                source_definition_version = excluded.source_definition_version
            where planned_item_occurrences.status = 'planned'
              and not planned_item_occurrences.is_overridden
        returning id into v_occurrence_id;

        if v_occurrence_id is null then
            -- The occurrence exists but is no longer 'planned' (or has
            -- since been hand-overridden) -- the TS resolver should never
            -- send such an entry, but if a concurrent confirm/override
            -- raced it, leave the existing row untouched rather than
            -- failing the whole batch.
            continue;
        end if;

        delete from public.planned_item_occurrence_destinations
         where occurrence_id = v_occurrence_id;

        for v_dest in select value from jsonb_array_elements(coalesce(v_entry -> 'destinations', '[]'::jsonb))
        loop
            insert into public.planned_item_occurrence_destinations (
                occurrence_id, planned_item_destination_id, destination_account_id,
                amount, category_id
            ) values (
                v_occurrence_id,
                nullif(v_dest ->> 'plannedItemDestinationId', '')::uuid,
                (v_dest ->> 'destinationAccountId')::uuid,
                (v_dest ->> 'amount')::numeric,
                nullif(v_dest ->> 'categoryId', '')::uuid
            );
        end loop;

        v_count := v_count + 1;
    end loop;

    return v_count;
end;
$$;


ALTER FUNCTION "public"."materialize_planned_item_occurrences"("p_household_id" "uuid", "p_month" "date", "p_resolved" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."maybe_close_monthly_budget_period"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
    update public.monthly_budget_periods p
        set status = 'closed'
        where p.household_id = new.household_id
            and p.month = new.month
            and p.status = 'committed'
            and not exists (
                select 1
                from public.planned_item_occurrences o
                where o.household_id = new.household_id
                    and o.month = new.month
                    and o.status = 'planned'
            );

    return new;
end;
$$;


ALTER FUNCTION "public"."maybe_close_monthly_budget_period"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."maybe_close_monthly_budget_period"() IS 'AFTER UPDATE trigger on planned_item_occurrences (only when status changes away from planned): closes the household+month''s monthly_budget_periods row once it is committed and no occurrence in that month is still planned. Purely derived -- application code never sets status = closed directly.';



CREATE OR REPLACE FUNCTION "public"."merge_category_into"("p_from" "uuid", "p_to" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
declare
    v_from public.categories;
    v_to public.categories;
    r record;
begin
    if p_from is null or p_to is null or p_from = p_to then
        return;
    end if;

    select * into v_from from public.categories where id = p_from;
    select * into v_to from public.categories where id = p_to;

    if v_from.id is null or v_to.id is null then
        return;
    end if;

    if v_from.household_id <> v_to.household_id or v_from.type <> v_to.type then
        raise exception 'Can only merge categories of the same household and type.';
    end if;

    -- If the target is currently a child of the category being merged away,
    -- lift it to that category's parent first so the generic parent_id
    -- rewrite below can't make it its own parent.
    update public.categories
       set parent_id = v_from.parent_id
     where id = p_to
       and parent_id = p_from;

    -- One budget per category per month: when both have one for the same
    -- month, the target's wins.
    delete from public.category_budgets b
     where b.category_id = p_from
       and exists (
           select 1 from public.category_budgets o
            where o.category_id = p_to
              and o.effective_month = b.effective_month
       );

    -- Repoint every foreign key that references categories.id (including
    -- categories.parent_id, which moves the duplicate's children over).
    -- Discovered from the system catalog so a future FK is never missed.
    for r in
        select cl.relname as table_name, att.attname as column_name
          from pg_constraint con
          join pg_class cl on cl.oid = con.conrelid
          join pg_namespace ns on ns.oid = cl.relnamespace
          cross join lateral unnest(con.conkey, con.confkey) as k(attnum, fattnum)
          join pg_attribute att on att.attrelid = con.conrelid and att.attnum = k.attnum
          join pg_attribute fatt on fatt.attrelid = con.confrelid and fatt.attnum = k.fattnum
         where con.contype = 'f'
           and con.confrelid = 'public.categories'::regclass
           and ns.nspname = 'public'
           and fatt.attname = 'id'
    loop
        execute format('update public.%I set %I = $1 where %I = $2', r.table_name, r.column_name, r.column_name)
          using p_to, p_from;
    end loop;

    update public.categories
       set is_archived = true,
           is_default = false
     where id = p_from;
end;
$_$;


ALTER FUNCTION "public"."merge_category_into"("p_from" "uuid", "p_to" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."merge_category_into"("p_from" "uuid", "p_to" "uuid") IS 'Moves everything that references p_from (all FKs to categories.id, child categories, Wage Flow category_ids) onto p_to, then archives p_from. Same household and type only. Where both have a category budget for the same month, p_from''s is dropped.';



CREATE OR REPLACE FUNCTION "public"."next_recurring_occurrence"("p_date" "date", "p_frequency" "public"."recurring_frequency", "p_excluded_months" smallint[] DEFAULT '{}'::smallint[]) RETURNS "date"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_next date;
begin
  case p_frequency
    when 'daily' then return p_date + 1;
    when 'weekly' then return p_date + 7;
    when 'yearly' then return (p_date + interval '1 year')::date;
    when 'monthly' then return (p_date + interval '1 month')::date;
    when 'custom' then
      v_next := (p_date + interval '1 month')::date;

      while extract(month from v_next)::smallint = any(coalesce(p_excluded_months, '{}')) loop
        v_next := (v_next + interval '1 month')::date;
      end loop;

      return v_next;
    else
      raise exception 'Unsupported recurring frequency: %', p_frequency;
  end case;
end;
$$;


ALTER FUNCTION "public"."next_recurring_occurrence"("p_date" "date", "p_frequency" "public"."recurring_frequency", "p_excluded_months" smallint[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notes_before_write"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    if tg_op = 'INSERT' then
        new.version := 1;
        new.created_at := now();
        new.updated_at := now();
        return new;
    end if;

    if new.household_id is distinct from old.household_id
       or new.owner_profile_id is distinct from old.owner_profile_id then
        raise exception 'A note cannot be moved to another household or owner.'
            using errcode = '42501';
    end if;

    new.id := old.id;
    new.created_at := old.created_at;
    new.version := old.version + 1;
    new.updated_at := now();
    return new;
end;
$$;


ALTER FUNCTION "public"."notes_before_write"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_feedback_recipient"("p_recipient_id" "uuid", "p_type" "text", "p_title" "text", "p_body" "text", "p_data" "jsonb", "p_source_key" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    insert into public.app_notifications (
        recipient_id, type, title, body, data, source_key
    )
    values (
        p_recipient_id, p_type, p_title, p_body,
        coalesce(p_data, '{}'::jsonb), p_source_key
    )
    on conflict (source_key) do nothing;

    perform public.queue_feedback_email(
        p_recipient_id,
        p_type,
        jsonb_build_object('title', p_title, 'body', p_body, 'data', coalesce(p_data, '{}'::jsonb)),
        'email:' || p_source_key
    );
end;
$$;


ALTER FUNCTION "public"."notify_feedback_recipient"("p_recipient_id" "uuid", "p_type" "text", "p_title" "text", "p_body" "text", "p_data" "jsonb", "p_source_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pair_as_transfer"("p_transaction_id" "uuid", "p_counterpart_id" "uuid" DEFAULT NULL::"uuid", "p_counterpart_account_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."pair_as_transfer"("p_transaction_id" "uuid", "p_counterpart_id" "uuid", "p_counterpart_account_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."pair_as_transfer"("p_transaction_id" "uuid", "p_counterpart_id" "uuid", "p_counterpart_account_id" "uuid") IS 'Turns a plain income/expense into a transfer leg: paired with an existing opposite row of the same amount on another account (p_counterpart_id), or with a new leg created on p_counterpart_account_id. Categories are cleared (transfers carry none of income/expense type). Errors: invalid_counterpart, not_authorized, already_transfer, split_transaction, reimbursement_income, has_reimbursements, replenishment_links_exist.';



CREATE OR REPLACE FUNCTION "public"."purge_feedback_retention"("p_withdrawn_days" integer DEFAULT 30, "p_closed_days" integer DEFAULT 365, "p_delivery_days" integer DEFAULT 90) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'storage', 'pg_temp'
    AS $$
declare
    v_feedback integer := 0;
    v_outbox integer := 0;
    v_rpc integer := 0;
    v_limits integer := 0;
begin
    if p_withdrawn_days < 1 or p_closed_days < 30 or p_delivery_days < 7 then
        raise exception 'Retention periods are below the allowed minimum' using errcode = '22023';
    end if;

    delete from public.app_feedback f
    where (
          (f.withdrawn_at is not null and f.updated_at < now() - make_interval(days => p_withdrawn_days))
          or (f.status in ('resolved', 'closed', 'rejected') and f.updated_at < now() - make_interval(days => p_closed_days))
      )
      and not exists (
          select 1
          from public.feedback_attachments a
          join storage.objects o
            on o.bucket_id = 'feedback-screenshots' and o.name = a.storage_path
          where a.feedback_id = f.id
      );
    get diagnostics v_feedback = row_count;

    delete from public.feedback_email_outbox
    where status in ('sent', 'dead')
      and updated_at < now() - make_interval(days => p_delivery_days);
    get diagnostics v_outbox = row_count;

    delete from public.feedback_rpc_requests
    where created_at < now() - interval '30 days';
    get diagnostics v_rpc = row_count;

    delete from public.feedback_rate_limit_events
    where created_at < now() - interval '2 days';
    get diagnostics v_limits = row_count;

    return jsonb_build_object(
        'feedback_deleted', v_feedback,
        'outbox_deleted', v_outbox,
        'idempotency_deleted', v_rpc,
        'rate_limit_events_deleted', v_limits
    );
end;
$$;


ALTER FUNCTION "public"."purge_feedback_retention"("p_withdrawn_days" integer, "p_closed_days" integer, "p_delivery_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purge_read_notifications_older_than"("p_days" integer DEFAULT 30) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cutoff timestamptz := now() - make_interval(days => p_days);
  v_deleted integer;
begin
  delete from public.app_notifications
  where read_at is not null
    and read_at < v_cutoff;

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;


ALTER FUNCTION "public"."purge_read_notifications_older_than"("p_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purge_soft_deleted_budget_rules"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_deleted_count integer;
begin
  delete from public.budget_rules
   where deleted_at < now() - interval '30 days';

  get diagnostics v_deleted_count = row_count;
  return v_deleted_count;
end;
$$;


ALTER FUNCTION "public"."purge_soft_deleted_budget_rules"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purge_transaction_candidates_older_than"("p_days" integer DEFAULT 30) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."purge_transaction_candidates_older_than"("p_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purge_transaction_intelligence_cache"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_deleted integer;
begin
  delete from public.transaction_intelligence_cache where expires_at <= now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;


ALTER FUNCTION "public"."purge_transaction_intelligence_cache"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."queue_feedback_email"("p_recipient_id" "uuid", "p_template" "text", "p_payload" "jsonb", "p_source_key" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    insert into public.feedback_email_outbox (
        recipient_id, recipient_email, template, payload, source_key
    )
    select p.id, p.email, p_template, coalesce(p_payload, '{}'::jsonb), p_source_key
    from public.profiles p
    where p.id = p_recipient_id
    on conflict (source_key) do nothing;
end;
$$;


ALTER FUNCTION "public"."queue_feedback_email"("p_recipient_id" "uuid", "p_template" "text", "p_payload" "jsonb", "p_source_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reassign_transactions_before_category_delete"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
    v_fallback_category_id uuid;
begin
    select c.id
      into v_fallback_category_id
      from public.categories c
     where c.household_id = old.household_id
       and c.type = old.type
       and c.id <> old.id
       and (
         (old.type = 'income' and lower(c.name) in ('other income', 'outros rendimentos'))
         or
         (old.type = 'expense' and lower(c.name) in ('other expenses', 'other expense', 'outras despesas'))
       )
     order by c.is_archived asc, c.is_default desc, c.sort_order asc, c.created_at asc
     limit 1;

    if v_fallback_category_id is null then
        update public.transactions t
           set category_id = null
         where t.category_id = old.id;
    else
        update public.transactions t
           set category_id = v_fallback_category_id
         where t.category_id = old.id;
    end if;

    return old;
end;
$$;


ALTER FUNCTION "public"."reassign_transactions_before_category_delete"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_ai_provider_outcome"("p_success" boolean, "p_retryable_failure" boolean, "p_failure_threshold" integer DEFAULT 5, "p_cooldown_seconds" integer DEFAULT 60) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."record_ai_provider_outcome"("p_success" boolean, "p_retryable_failure" boolean, "p_failure_threshold" integer, "p_cooldown_seconds" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_reserved_tokens" integer, "p_input_tokens" integer, "p_output_tokens" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."record_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_reserved_tokens" integer, "p_input_tokens" integer, "p_output_tokens" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_feedback_email_attempt"("p_outbox_id" "uuid", "p_attempt_number" integer, "p_worker_id" "text", "p_succeeded" boolean, "p_provider_message_id" "text" DEFAULT NULL::"text", "p_error_code" "text" DEFAULT NULL::"text", "p_error_message" "text" DEFAULT NULL::"text", "p_provider_response" "jsonb" DEFAULT '{}'::"jsonb", "p_retry_after" interval DEFAULT '00:05:00'::interval) RETURNS "public"."feedback_email_outbox"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_outbox public.feedback_email_outbox%rowtype;
begin
    select * into v_outbox
    from public.feedback_email_outbox
    where id = p_outbox_id for update;

    if not found then raise exception 'Email outbox item not found' using errcode = 'P0002'; end if;
    if exists (
        select 1
        from public.feedback_email_attempts a
        where a.outbox_id = p_outbox_id
          and a.attempt_number = p_attempt_number
          and a.succeeded = p_succeeded
    ) then
        return v_outbox;
    end if;
    if v_outbox.status <> 'processing' then
        raise exception 'Email outbox item is not processing' using errcode = 'P0001';
    end if;
    if v_outbox.attempt_count <> p_attempt_number
       or v_outbox.locked_by is distinct from left(coalesce(nullif(p_worker_id, ''), 'unnamed-worker'), 160) then
        raise exception 'Email claim is stale or belongs to another worker' using errcode = 'P0001';
    end if;
    if p_provider_response is null or jsonb_typeof(p_provider_response) <> 'object'
       or octet_length(p_provider_response::text) > 32768 then
        raise exception 'Provider response must be a JSON object no larger than 32 KiB' using errcode = '22023';
    end if;

    insert into public.feedback_email_attempts(
        outbox_id, attempt_number, succeeded, provider_message_id,
        error_code, error_message, provider_response
    ) values (
        p_outbox_id, v_outbox.attempt_count, p_succeeded, p_provider_message_id,
        p_error_code, left(p_error_message, 4000), p_provider_response
    );

    update public.feedback_email_outbox
    set status = case
            when p_succeeded then 'sent'
            when attempt_count >= 5 then 'dead'
            else 'retry'
        end,
        available_at = case
            when p_succeeded or attempt_count >= 5 then available_at
            else now() + greatest(coalesce(p_retry_after, interval '5 minutes'), interval '1 minute')
        end,
        sent_at = case when p_succeeded then now() else null end,
        locked_at = null,
        locked_by = null,
        last_error = case when p_succeeded then null else left(coalesce(p_error_message, p_error_code), 4000) end
    where id = p_outbox_id
    returning * into v_outbox;

    return v_outbox;
end;
$$;


ALTER FUNCTION "public"."record_feedback_email_attempt"("p_outbox_id" "uuid", "p_attempt_number" integer, "p_worker_id" "text", "p_succeeded" boolean, "p_provider_message_id" "text", "p_error_code" "text", "p_error_message" "text", "p_provider_response" "jsonb", "p_retry_after" interval) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."feedback_attachments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "feedback_id" "uuid" NOT NULL,
    "message_id" "uuid",
    "uploaded_by" "uuid" NOT NULL,
    "storage_path" "text" NOT NULL,
    "file_name" "text" NOT NULL,
    "mime_type" "text" NOT NULL,
    "file_size" bigint NOT NULL,
    "width" integer,
    "height" integer,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "feedback_attachments_file_name_check" CHECK ((("char_length"("file_name") >= 1) AND ("char_length"("file_name") <= 255))),
    CONSTRAINT "feedback_attachments_file_size_check" CHECK ((("file_size" >= 1) AND ("file_size" <= 10485760))),
    CONSTRAINT "feedback_attachments_height_check" CHECK ((("height" IS NULL) OR (("height" >= 1) AND ("height" <= 20000)))),
    CONSTRAINT "feedback_attachments_mime_type_check" CHECK (("mime_type" = ANY (ARRAY['image/jpeg'::"text", 'image/png'::"text", 'image/webp'::"text"]))),
    CONSTRAINT "feedback_attachments_storage_path_check" CHECK ((("char_length"("storage_path") >= 10) AND ("char_length"("storage_path") <= 1024))),
    CONSTRAINT "feedback_attachments_width_check" CHECK ((("width" IS NULL) OR (("width" >= 1) AND ("width" <= 20000))))
);


ALTER TABLE "public"."feedback_attachments" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_storage_path" "text", "p_file_name" "text", "p_mime_type" "text", "p_file_size" bigint, "p_message_id" "uuid" DEFAULT NULL::"uuid") RETURNS "public"."feedback_attachments"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_result jsonb;
begin
    v_result := public.register_feedback_attachment(
        p_feedback_id,
        md5(coalesce(auth.uid()::text, '') || ':' || p_storage_path),
        p_storage_path,
        p_file_name,
        p_mime_type,
        p_file_size,
        null,
        null,
        p_message_id
    );
    return jsonb_populate_record(null::public.feedback_attachments, v_result);
end;
$$;


ALTER FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_storage_path" "text", "p_file_name" "text", "p_mime_type" "text", "p_file_size" bigint, "p_message_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_storage_path" "text", "p_original_filename" "text", "p_mime_type" "text", "p_size_bytes" bigint, "p_width" integer DEFAULT NULL::integer, "p_height" integer DEFAULT NULL::integer, "p_message_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'storage', 'pg_temp'
    AS $$
declare
    v_actor uuid := auth.uid();
    v_feedback public.app_feedback%rowtype;
    v_attachment public.feedback_attachments%rowtype;
    v_response jsonb;
    v_object_metadata jsonb;
begin
    if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    perform public.assert_feedback_idempotency_key(p_idempotency_key);
    perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':attachment:' || p_idempotency_key, 0));

    select response into v_response from public.feedback_rpc_requests
    where actor_id = v_actor and operation = 'attachment' and idempotency_key = p_idempotency_key;
    if found then return v_response; end if;

    select * into v_feedback from public.app_feedback
    where id = p_feedback_id and user_id = v_actor for update;
    if not found then raise exception 'Feedback not found' using errcode = 'P0002'; end if;
    if v_feedback.status in ('resolved', 'closed', 'rejected', 'withdrawn') then
        raise exception 'Attachments are closed for this feedback' using errcode = 'P0001';
    end if;
    if public.feedback_storage_author_id(p_storage_path) <> v_actor
       or public.feedback_storage_feedback_id(p_storage_path) <> p_feedback_id then
        raise exception 'Invalid feedback screenshot path' using errcode = '22023';
    end if;
    select metadata into v_object_metadata
    from storage.objects
    where bucket_id = 'feedback-screenshots' and name = p_storage_path;
    if not found then
        raise exception 'Uploaded screenshot was not found' using errcode = 'P0002';
    end if;
    if (v_object_metadata ? 'size' and (v_object_metadata ->> 'size')::bigint <> p_size_bytes)
       or (v_object_metadata ? 'mimetype' and v_object_metadata ->> 'mimetype' <> p_mime_type) then
        raise exception 'Screenshot metadata does not match the uploaded object' using errcode = '22023';
    end if;
    if (select count(*) from public.feedback_attachments where feedback_id = p_feedback_id) >= 10 then
        raise exception 'A feedback item can have at most 10 screenshots' using errcode = 'P0001';
    end if;
    if p_message_id is not null and not exists (
        select 1 from public.feedback_messages
        where id = p_message_id and feedback_id = p_feedback_id
    ) then
        raise exception 'Feedback message not found' using errcode = '22023';
    end if;

    perform public.consume_feedback_rate_limit(v_actor, 'attachment', 20, interval '1 hour');

    insert into public.feedback_attachments(
        feedback_id, message_id, uploaded_by, storage_path, file_name,
        mime_type, file_size, width, height
    ) values (
        p_feedback_id, p_message_id, v_actor, p_storage_path, btrim(p_original_filename),
        p_mime_type, p_size_bytes, p_width, p_height
    ) returning * into v_attachment;

    update public.app_feedback set last_activity_at = now() where id = p_feedback_id;

    insert into public.feedback_events(feedback_id, actor_id, event_type, metadata)
    values (
        p_feedback_id, v_actor, 'attachment_added',
        jsonb_build_object('attachment_id', v_attachment.id)
    );

    v_response := to_jsonb(v_attachment);
    insert into public.feedback_rpc_requests(actor_id, operation, idempotency_key, response)
    values (v_actor, 'attachment', p_idempotency_key, v_response);
    return v_response;
end;
$$;


ALTER FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_storage_path" "text", "p_original_filename" "text", "p_mime_type" "text", "p_size_bytes" bigint, "p_width" integer, "p_height" integer, "p_message_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."remove_household_member"("p_household_id" "uuid", "p_user_id_to_remove" "uuid") RETURNS TABLE("success" boolean, "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_current_user_id uuid := auth.uid();
    v_is_admin boolean;
    v_target_is_owner boolean;
    v_remaining_count integer;
begin
    -- Validate current user is authenticated
    if v_current_user_id is null then
        return query select false, 'You must be authenticated.'::text;
        return;
    end if;

    -- Verify household exists
    if not exists(select 1 from public.households where id = p_household_id) then
        return query select false, 'Household not found.'::text;
        return;
    end if;

    -- Check if current user is admin or owner
    select public.is_household_admin(p_household_id, v_current_user_id)
    into v_is_admin;

    if not v_is_admin then
        return query select false, 'Only household admins or owners can remove members.'::text;
        return;
    end if;

    -- Prevent self-removal via this RPC (use leave_household instead)
    if p_user_id_to_remove = v_current_user_id then
        return query select false, 'Use leave_household to remove yourself.'::text;
        return;
    end if;

    -- Check if target user is the owner
    select role = 'owner'
    into v_target_is_owner
    from public.household_members
    where household_id = p_household_id and user_id = p_user_id_to_remove;

    if v_target_is_owner then
        return query select false, 'Cannot remove the household owner. Transfer ownership first.'::text;
        return;
    end if;

    -- Count remaining members (to prevent total removal)
    select count(*)
    into v_remaining_count
    from public.household_members
    where household_id = p_household_id and status = 'accepted' and user_id != p_user_id_to_remove;

    if v_remaining_count = 0 then
        return query select false, 'Cannot remove the last member of the household.'::text;
        return;
    end if;

    -- Remove the member
    delete from public.household_members
    where household_id = p_household_id and user_id = p_user_id_to_remove;

    return query select true, 'Member removed successfully.'::text;
end;
$$;


ALTER FUNCTION "public"."remove_household_member"("p_household_id" "uuid", "p_user_id_to_remove" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."replenishable_units"("p_household_id" "uuid", "p_transaction_ids" "uuid"[]) RETURNS TABLE("transaction_id" "uuid", "account_id" "uuid", "unit_amount" numeric, "reimbursed_amount" numeric, "replenishable_amount" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    with tx as (
        select t.id, t.amount, t.is_split, t.account_id
          from public.transactions t
         where t.household_id = p_household_id
           and t.id = any (p_transaction_ids)
           and t.type = 'expense'
           and t.transfer_group_id is null
    ),
    reimbursed as (
        select r.transaction_id, sum(r.amount) as total
          from public.transaction_reimbursements r
         where r.household_id = p_household_id
           and r.transaction_id = any (p_transaction_ids)
         group by r.transaction_id
    ),
    received as (
        select r.transaction_id, r.account_id, sum(r.amount) as total
          from public.transaction_reimbursements r
         where r.household_id = p_household_id
           and r.transaction_id = any (p_transaction_ids)
           and r.source_type = 'account'
           and r.account_id is not null
         group by r.transaction_id, r.account_id
    ),
    plain as (
        select tx.id as transaction_id,
               tx.account_id,
               tx.amount as unit_amount,
               least(coalesce(re.total, 0), tx.amount) as reimbursed_amount
          from tx
          left join reimbursed re on re.transaction_id = tx.id
         where not tx.is_split
           and tx.account_id is not null
    ),
    alloc as (
        select a.transaction_id,
               a.source_type,
               a.account_id,
               a.amount,
               least(coalesce(re.total, 0), tx.amount) as reimbursed_total,
               -- What this allocation's own account received back.
               least(coalesce(rv.total, 0), a.amount) as received,
               row_number() over (partition by a.transaction_id order by a.sort_order desc, a.id desc) as rn_last
          from public.transaction_allocations a
          join tx on tx.id = a.transaction_id and tx.is_split
          left join reimbursed re on re.transaction_id = a.transaction_id
          left join received rv on rv.transaction_id = a.transaction_id and rv.account_id = a.account_id
    ),
    pooled as (
        -- Reimbursements not received in any of the split's accounts
        -- (legacy rows) are still spread over what is left of each
        -- allocation, in proportion to it.
        select alloc.*,
               greatest(alloc.reimbursed_total - sum(alloc.received) over (partition by alloc.transaction_id), 0) as unreceived_total,
               sum(alloc.amount - alloc.received) over (partition by alloc.transaction_id) as open_total
          from alloc
    ),
    shares as (
        select pooled.*,
               case when rn_last = 1 then null
                    else round(unreceived_total * (amount - received) / nullif(open_total, 0), 2)
               end as share
          from pooled
    ),
    split_units as (
        select s.transaction_id,
               s.account_id,
               s.amount as unit_amount,
               s.received + least(
                   s.amount - s.received,
                   greatest(
                       0,
                       coalesce(s.share, s.unreceived_total - coalesce(sum(s.share) over (partition by s.transaction_id), 0))
                   )
               ) as reimbursed_amount,
               s.source_type
          from shares s
    )
    select transaction_id, account_id, unit_amount, reimbursed_amount,
           greatest(unit_amount - reimbursed_amount, 0) as replenishable_amount
      from plain
    union all
    select transaction_id, account_id, unit_amount, reimbursed_amount,
           greatest(unit_amount - reimbursed_amount, 0) as replenishable_amount
      from split_units
     where source_type = 'account';
$$;


ALTER FUNCTION "public"."replenishable_units"("p_household_id" "uuid", "p_transaction_ids" "uuid"[]) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."replenishable_units"("p_household_id" "uuid", "p_transaction_ids" "uuid"[]) IS 'Per replenishable unit of the given expense transactions (a whole non-split expense, or one account allocation of a split one): unit_amount, its share of the expense''s reimbursements (reimbursed_amount; for a split expense, what that account received back, plus a proportional share of reimbursements not received in any split account) and replenishable_amount = what a replenishment may still cover. Used by the replenishment wizard and validated by confirm_replenishment_run. Security invoker -- RLS applies.';



CREATE OR REPLACE FUNCTION "public"."reserve_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_max_requests" integer, "p_max_tokens" integer, "p_reserved_tokens" integer) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."reserve_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_max_requests" integer, "p_max_tokens" integer, "p_reserved_tokens" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reset_planned_item_occurrence_to_template"("p_occurrence_id" "uuid") RETURNS "public"."planned_item_occurrences"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_occurrence public.planned_item_occurrences%rowtype;
begin
    select * into v_occurrence
      from public.planned_item_occurrences
     where id = p_occurrence_id
     for update;

    if not found then
        raise exception 'Planned item occurrence % not found', p_occurrence_id;
    end if;

    if not public.is_household_admin(v_occurrence.household_id, auth.uid()) then
        raise exception 'Only household admins can reset a planned item occurrence';
    end if;

    if v_occurrence.status <> 'planned' then
        raise exception 'Only a planned occurrence can be reset to its template (occurrence % is %)', p_occurrence_id, v_occurrence.status;
    end if;

    update public.planned_item_occurrences
       set is_overridden = false,
           source_definition_version = 0
     where id = p_occurrence_id
     returning * into v_occurrence;

    return v_occurrence;
end;
$$;


ALTER FUNCTION "public"."reset_planned_item_occurrence_to_template"("p_occurrence_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."restore_budget_rule"("p_rule_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  update public.budget_rules br
     set deleted_at = null
    from public.budget_configs bc
   where br.id = p_rule_id
     and br.budget_config_id = bc.id
     and br.deleted_at is not null
     and public.is_household_admin(bc.household_id, auth.uid());

  return found;
end;
$$;


ALTER FUNCTION "public"."restore_budget_rule"("p_rule_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."restore_default_categories"("p_household_id" "uuid", "p_locale" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    if auth.uid() is null or not public.is_household_member(p_household_id, auth.uid()) then
        raise exception 'You do not have access to this household.' using errcode = '42501';
    end if;

    perform public.apply_default_categories(p_household_id, p_locale);
end;
$$;


ALTER FUNCTION "public"."restore_default_categories"("p_household_id" "uuid", "p_locale" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."restore_default_categories"("p_household_id" "uuid", "p_locale" "text") IS 'Member-only wrapper around apply_default_categories(): adds missing default categories and fixes names/icons/structure without creating duplicates.';



CREATE OR REPLACE FUNCTION "public"."revert_monthly_budget_month"("p_household_id" "uuid", "p_month" "date") RETURNS "public"."monthly_budget_periods"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_period public.monthly_budget_periods%rowtype;
    v_blocked_count integer;
    v_occurrence_ids uuid[];
begin
    if not public.is_household_admin(p_household_id, auth.uid()) then
        raise exception 'Only household admins can revert a monthly budget month';
    end if;

    -- Income occurrences + movement occurrences (at least one destination).
    select coalesce(array_agg(poc.id), '{}'::uuid[]) into v_occurrence_ids
      from public.planned_item_occurrences poc
     where poc.household_id = p_household_id
       and poc.month = p_month
       and (
             poc.source_account_id is null
             or exists (
                 select 1
                   from public.planned_item_occurrence_destinations pod
                  where pod.occurrence_id = poc.id
             )
           );

    select count(*) into v_blocked_count
      from public.transactions t
      join public.replenishment_run_transactions rrt on rrt.transaction_id = t.id
     where t.household_id = p_household_id
       and t.planned_item_occurrence_id = any(v_occurrence_ids);

    if v_blocked_count > 0 then
        raise exception 'Cannot reset Monthly Budget for %: % transaction(s) generated for this month are referenced by a Replenishment (Reposição) run. Remove them from that run first, then try again.',
            to_char(p_month, 'YYYY-MM'), v_blocked_count;
    end if;

    delete from public.transactions
     where household_id = p_household_id
       and planned_item_occurrence_id = any(v_occurrence_ids);

    update public.planned_item_occurrences
       set status = 'planned',
           confirmed_at = null,
           confirmed_by = null,
           is_overridden = false
     where household_id = p_household_id
       and month = p_month
       and status in ('confirmed', 'skipped', 'cancelled')
       and id = any(v_occurrence_ids);

    -- Any live "Create all transfers" batch for this month is now empty --
    -- mark it undone so the month can be created again.
    update public.monthly_budget_batches
       set status = 'undone',
           undone_at = now(),
           undone_by = auth.uid()
     where household_id = p_household_id
       and month = p_month
       and status = 'active';

    update public.monthly_budget_periods
       set status = 'open',
           confirmed_at = null,
           confirmed_by = null
     where household_id = p_household_id
       and month = p_month
     returning * into v_period;

    if v_period.id is null then
        select * into v_period
          from public.monthly_budget_periods
         where household_id = p_household_id
           and month = p_month;
    end if;

    return v_period;
end;
$$;


ALTER FUNCTION "public"."revert_monthly_budget_month"("p_household_id" "uuid", "p_month" "date") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."revert_monthly_budget_month"("p_household_id" "uuid", "p_month" "date") IS 'Undoes a Monthly Budget save for this household+month: deletes the income and movement (transfer) transactions it generated, resets those occurrences back to planned, and reopens the monthly_budget_periods row. Plain recurring expenses paid on Category Budgets and matched/hand-entered transactions are never touched. See 20260929100000_monthly_budget_save_scope.sql; also marks the month''s batch undone (20260929120000).';



CREATE OR REPLACE FUNCTION "public"."revert_planned_item_occurrence"("p_occurrence_id" "uuid") RETURNS "public"."planned_item_occurrences"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_occurrence public.planned_item_occurrences%rowtype;
    v_period_status public.monthly_budget_period_status;
begin
    select * into v_occurrence
      from public.planned_item_occurrences
     where id = p_occurrence_id
     for update;

    if not found then
        raise exception 'Planned item occurrence % not found', p_occurrence_id;
    end if;

    if not public.is_household_admin(v_occurrence.household_id, auth.uid()) then
        raise exception 'Only household admins can revert a planned item occurrence';
    end if;

    select status into v_period_status
      from public.monthly_budget_periods
     where household_id = v_occurrence.household_id
       and month = v_occurrence.month;

    if coalesce(v_period_status, 'open') <> 'open' then
        raise exception 'Cannot revert: month % is %, edit the transaction directly instead',
            to_char(v_occurrence.month, 'YYYY-MM'), v_period_status;
    end if;

    delete from public.transactions
     where planned_item_occurrence_id = p_occurrence_id;

    update public.planned_item_occurrences
       set status = 'planned',
           confirmed_at = null,
           confirmed_by = null
     where id = p_occurrence_id
     returning * into v_occurrence;

    return v_occurrence;
end;
$$;


ALTER FUNCTION "public"."revert_planned_item_occurrence"("p_occurrence_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rollback_import_batch"("p_batch_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_batch public.transaction_import_batches%rowtype;
    v_paired uuid[];
    v_ids uuid[];
    v_deleted int;
begin
    select * into v_batch from public.transaction_import_batches where id = p_batch_id for update;
    if not found then raise exception 'import_batch_not_found'; end if;
    if v_batch.status <> 'completed' then raise exception 'import_batch_not_completed'; end if;

    -- Rows that existed before the import and were paired as the other leg: restored, not deleted.
    select coalesce(array_agg((p ->> 'id')::uuid), '{}') into v_paired
      from jsonb_array_elements(coalesce(v_batch.mapping -> 'paired_transactions', '[]'::jsonb)) p;

    -- Lock the imported rows and their counterpart legs before checking them, so nothing
    -- (an edit, a tag, a reimbursement) can attach between the checks and the delete.
    perform 1
       from public.transactions t
      where t.import_batch_id = p_batch_id
         or (t.import_batch_id is null and t.transfer_group_id in (
                select s.transfer_group_id from public.transactions s
                 where s.import_batch_id = p_batch_id and s.transfer_group_id is not null))
        for update;
    select array_agg(t.id) into v_ids
      from public.transactions t
     where (t.import_batch_id = p_batch_id
        or (t.import_batch_id is null and t.transfer_group_id in (
               select s.transfer_group_id from public.transactions s
                where s.import_batch_id = p_batch_id and s.transfer_group_id is not null)))
       and not t.id = any(v_paired);
    v_ids := coalesce(v_ids, '{}');

    -- Refuse rather than silently delete the user's later work (most references cascade).
    if exists (select 1 from public.transactions where (id = any(v_ids) or id = any(v_paired)) and updated_at > v_batch.completed_at)
       or exists (select 1 from public.replenishment_allocations
                   where inbound_leg_id = any(v_ids) or expense_id = any(v_ids) or inbound_leg_id = any(v_paired))
       or exists (select 1 from public.transfer_routings
                   where inbound_leg_id = any(v_ids) or outbound_leg_id = any(v_ids)
                      or inbound_leg_id = any(v_paired) or outbound_leg_id = any(v_paired))
       or exists (select 1 from public.transaction_reimbursements where transaction_id = any(v_ids))
       or exists (select 1 from public.transaction_allocations where transaction_id = any(v_ids))
       or exists (select 1 from public.transaction_splits where transaction_id = any(v_ids))
       or exists (select 1 from public.transaction_tag_assignments where transaction_id = any(v_ids))
       or exists (select 1 from public.attachments where transaction_id = any(v_ids))
       or exists (select 1 from public.planned_item_matches where transaction_id = any(v_ids))
       or exists (select 1 from public.recurring_expense_matches where transaction_id = any(v_ids)) then
        raise exception 'import_batch_modified';
    end if;

    delete from public.transactions where id = any(v_ids);
    get diagnostics v_deleted = row_count;
    update public.transactions t
       set transfer_group_id = null, category_id = (p ->> 'category_id')::uuid
      from jsonb_array_elements(coalesce(v_batch.mapping -> 'paired_transactions', '[]'::jsonb)) p
     where t.id = (p ->> 'id')::uuid;
    update public.transaction_import_batches set status = 'rolled_back', rolled_back_at = now() where id = p_batch_id;
    return v_deleted;
end;
$$;


ALTER FUNCTION "public"."rollback_import_batch"("p_batch_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rollback_import_batch"("p_batch_id" "uuid") IS 'Undoes a completed statement import: deletes its rows and their ETF counterpart legs in one transaction. Refuses with import_batch_modified if any of them changed after the import or is referenced by tags, reimbursements, allocations, splits, attachments, matches or a replenishment.';



CREATE OR REPLACE FUNCTION "public"."route_monthly_budget_batch"("p_batch_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."route_monthly_budget_batch"("p_batch_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_monthly_budget_configuration"("p_household_id" "uuid", "p_config_id" "uuid", "p_name" "text", "p_income_mode" "public"."household_income_mode", "p_remaining_cash_strategy" "public"."remaining_cash_strategy", "p_fixed_remaining_cash_amount" numeric, "p_excess_cash_distribution_method" "public"."excess_cash_distribution_method", "p_rules" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_config_id uuid;
  v_rule jsonb;
  v_rule_id uuid;
  v_rule_name text;
  v_source_account_id uuid;
  v_amount numeric;
  v_allocation_mode public.budget_rule_allocation_mode;
  v_dest_ids uuid[];
  v_alloc_amounts numeric[];
  v_alloc_category_ids uuid[];
  v_category_id uuid;
  v_count integer;
  v_distinct_count integer;
  v_total_cents integer;
  v_base_cents integer;
  v_remainder_cents integer;
  v_sum numeric;
begin
  if auth.uid() is null
    or not public.is_household_admin(p_household_id, auth.uid()) then
    raise exception 'Only household administrators can save a monthly budget.';
  end if;

  if coalesce(trim(p_name), '') = '' then
    raise exception 'A monthly budget name is required.';
  end if;

  if jsonb_typeof(p_rules) <> 'array' then
    raise exception 'Budget rules must be an array.';
  end if;

  if p_config_id is null then
    update public.budget_configs
       set is_active = false
     where household_id = p_household_id
       and is_active;

    insert into public.budget_configs (household_id, name, is_active)
    values (p_household_id, trim(p_name), true)
    returning id into v_config_id;
  else
    select id into v_config_id
      from public.budget_configs
     where id = p_config_id
       and household_id = p_household_id
     for update;

    if v_config_id is null then
      raise exception 'Monthly budget configuration not found.';
    end if;

    update public.budget_configs
       set is_active = false
     where household_id = p_household_id
       and id <> v_config_id
       and is_active;

    update public.budget_configs
       set name = trim(p_name),
           is_active = true
     where id = v_config_id;
  end if;

  update public.households
     set income_mode = p_income_mode,
         remaining_cash_strategy = p_remaining_cash_strategy,
         fixed_remaining_cash_amount = p_fixed_remaining_cash_amount,
         excess_cash_distribution_method = p_excess_cash_distribution_method,
         updated_at = now()
   where id = p_household_id;

  -- Rules no longer sent by the editor are retained for 30 days.
  update public.budget_rules br
     set deleted_at = now()
   where br.budget_config_id = v_config_id
     and br.deleted_at is null
     and not exists (
       select 1
       from jsonb_array_elements(p_rules) candidate
       where candidate ? 'id'
         and nullif(candidate->>'id', '')::uuid = br.id
     );

  for v_rule in select value from jsonb_array_elements(p_rules)
  loop
    v_rule_id := nullif(v_rule->>'id', '')::uuid;
    v_rule_name := trim(v_rule->>'name');
    v_source_account_id := nullif(v_rule->>'source_account_id', '')::uuid;
    v_amount := (v_rule->>'amount')::numeric;
    v_allocation_mode := coalesce(nullif(v_rule->>'allocation_mode', ''), 'equal_split')::public.budget_rule_allocation_mode;

    if v_rule->'allocations' is null
       or jsonb_typeof(v_rule->'allocations') <> 'array'
       or jsonb_array_length(v_rule->'allocations') = 0 then
      raise exception 'Rule "%" needs at least one destination account.', v_rule_name;
    end if;

    v_dest_ids := array(
      select nullif(elem->>'destination_account_id', '')::uuid
      from jsonb_array_elements(v_rule->'allocations') elem
    );
    v_alloc_category_ids := array(
      select nullif(elem->>'category_id', '')::uuid
      from jsonb_array_elements(v_rule->'allocations') elem
    );
    v_count := array_length(v_dest_ids, 1);

    if exists (select 1 from unnest(v_dest_ids) d where d is null) then
      raise exception 'Rule "%" has an allocation with no destination account.', v_rule_name;
    end if;

    select count(distinct d) into v_distinct_count from unnest(v_dest_ids) d;
    if v_distinct_count <> v_count then
      raise exception 'Rule "%" cannot use the same destination account twice.', v_rule_name;
    end if;

    if v_source_account_id is not null and v_source_account_id = any(v_dest_ids) then
      raise exception 'Rule "%" cannot use the same source and destination account.', v_rule_name;
    end if;

    foreach v_category_id in array v_alloc_category_ids
    loop
      if v_category_id is not null and not exists (
        select 1 from public.categories
         where id = v_category_id
           and household_id = p_household_id
      ) then
        raise exception 'Rule "%" has an allocation category that does not belong to this household.', v_rule_name;
      end if;
    end loop;

    v_total_cents := round(coalesce(v_amount, 0) * 100)::integer;

    if v_allocation_mode = 'equal_split' then
      -- Recomputed server-side so the client never has to (and can't
      -- desync) — distribute the remainder cent-by-cent to the first N
      -- accounts in the given order so the sum always equals the total.
      v_base_cents := v_total_cents / v_count;
      v_remainder_cents := v_total_cents % v_count;
      v_alloc_amounts := array(
        select (case when gs <= v_remainder_cents then v_base_cents + 1 else v_base_cents end)::numeric / 100.0
        from generate_series(1, v_count) gs
      );
    else
      v_alloc_amounts := array(
        select round(coalesce((elem->>'amount')::numeric, 0), 2)
        from jsonb_array_elements(v_rule->'allocations') elem
      );

      if exists (select 1 from unnest(v_alloc_amounts) x where x <= 0) then
        raise exception 'Rule "%" needs a positive amount for every destination account.', v_rule_name;
      end if;

      select coalesce(sum(x), 0) into v_sum from unnest(v_alloc_amounts) x;
      if round(v_sum, 2) <> round(coalesce(v_amount, 0), 2) then
        raise exception 'Rule "%" custom allocation amounts (%) do not match its total (%).', v_rule_name, v_sum, v_amount;
      end if;
    end if;

    if v_rule_id is null then
      insert into public.budget_rules (
        budget_config_id, name, section, source_account_id,
        owner_member_id, amount, allocation_mode, frequency, priority, is_active,
        active_months, active_from_month, active_to_month
      )
      values (
        v_config_id,
        v_rule_name,
        (v_rule->>'section')::public.monthly_budget_section,
        v_source_account_id,
        nullif(v_rule->>'owner_member_id', '')::uuid,
        v_amount,
        v_allocation_mode,
        'monthly'::public.recurring_frequency,
        coalesce((v_rule->>'priority')::integer, 0),
        coalesce((v_rule->>'is_active')::boolean, true),
        coalesce(array(select jsonb_array_elements_text(coalesce(v_rule->'active_months', '[]'::jsonb))::smallint), '{}'::smallint[]),
        nullif(v_rule->>'active_from_month', '')::smallint,
        nullif(v_rule->>'active_to_month', '')::smallint
      )
      returning id into v_rule_id;
    else
      update public.budget_rules
         set name = v_rule_name,
             section = (v_rule->>'section')::public.monthly_budget_section,
             source_account_id = v_source_account_id,
             owner_member_id = nullif(v_rule->>'owner_member_id', '')::uuid,
             amount = v_amount,
             allocation_mode = v_allocation_mode,
             frequency = 'monthly'::public.recurring_frequency,
             priority = coalesce((v_rule->>'priority')::integer, 0),
             is_active = coalesce((v_rule->>'is_active')::boolean, true),
             active_months = coalesce(array(select jsonb_array_elements_text(coalesce(v_rule->'active_months', '[]'::jsonb))::smallint), '{}'::smallint[]),
             active_from_month = nullif(v_rule->>'active_from_month', '')::smallint,
             active_to_month = nullif(v_rule->>'active_to_month', '')::smallint,
             deleted_at = null
       where id = v_rule_id
         and budget_config_id = v_config_id;

      if not found then
        raise exception 'A budget rule does not belong to this configuration.';
      end if;
    end if;

    delete from public.budget_rule_allocations where rule_id = v_rule_id;

    insert into public.budget_rule_allocations (rule_id, destination_account_id, amount, category_id, sort_order)
    select v_rule_id, v_dest_ids[gs], v_alloc_amounts[gs], v_alloc_category_ids[gs], gs - 1
    from generate_series(1, v_count) gs;
  end loop;

  return v_config_id;
end;
$$;


ALTER FUNCTION "public"."save_monthly_budget_configuration"("p_household_id" "uuid", "p_config_id" "uuid", "p_name" "text", "p_income_mode" "public"."household_income_mode", "p_remaining_cash_strategy" "public"."remaining_cash_strategy", "p_fixed_remaining_cash_amount" numeric, "p_excess_cash_distribution_method" "public"."excess_cash_distribution_method", "p_rules" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_replenishment_links"("p_inbound_leg_id" "uuid", "p_allocations" "jsonb" DEFAULT '[]'::"jsonb", "p_routings" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."save_replenishment_links"("p_inbound_leg_id" "uuid", "p_allocations" "jsonb", "p_routings" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."save_replenishment_links"("p_inbound_leg_id" "uuid", "p_allocations" "jsonb", "p_routings" "jsonb") IS 'Replaces the replenishment links of one incoming transfer leg. p_allocations: [{expense_id, amount}] (money that arrived on the leg''s account repays that expense part); p_routings: [{outbound_leg_id, amount}] (money passed on by an onward transfer from the same account). Errors: not_authorized, invalid_inbound_leg, invalid_payload, invalid_amount, invalid_expense, expense_not_on_leg_account, expense_over_replenished, invalid_routing, outbound_over_routed, inbound_over_allocated.';



CREATE OR REPLACE FUNCTION "public"."save_transaction_allocations"("p_transaction_id" "uuid", "p_allocations" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_household_id uuid;
  v_amount numeric;
  v_transfer_group_id uuid;
  v_allocation jsonb;
  v_source_type text;
  v_account_id uuid;
  v_pot_id uuid;
  v_amount_value numeric;
  v_sum numeric := 0;
  v_seen_keys text[] := '{}';
  v_seen_account_ids uuid[] := '{}';
  v_seen_pot_ids uuid[] := '{}';
  v_key text;
  v_sort_order integer := 0;
  v_representative_account_id uuid;
  v_representative_amount numeric;
begin
  select household_id, amount, transfer_group_id
  into v_household_id, v_amount, v_transfer_group_id
  from public.transactions
  where id = p_transaction_id
  for update;

  if v_household_id is null then
    raise exception using errcode = '22023', message = 'Transaction not found.';
  end if;

  if not public.is_household_member(v_household_id, (select auth.uid())) then
    raise exception using errcode = '42501', message = 'Household membership is required.';
  end if;

  if v_transfer_group_id is not null then
    raise exception using errcode = '22023', message = 'Transfers cannot be split.';
  end if;

  if p_allocations is null or jsonb_typeof(p_allocations) <> 'array' then
    raise exception using errcode = '22023', message = 'Allocations must be an array.';
  end if;

  -- Empty array = convert a split transaction back to a single source. The
  -- transaction's own account_id/pot_id (set separately via the normal
  -- transaction update path) become authoritative again.
  if jsonb_array_length(p_allocations) = 0 then
    delete from public.transaction_allocations where transaction_id = p_transaction_id;
    update public.transactions set is_split = false where id = p_transaction_id;
    return;
  end if;

  if jsonb_array_length(p_allocations) < 2 then
    raise exception using errcode = '22023', message = 'A split transaction requires at least two allocations.';
  end if;

  for v_allocation in select value from jsonb_array_elements(p_allocations)
  loop
    v_source_type := v_allocation->>'source_type';
    v_account_id := nullif(v_allocation->>'account_id', '')::uuid;
    v_pot_id := nullif(v_allocation->>'pot_id', '')::uuid;
    v_amount_value := round(coalesce((v_allocation->>'amount')::numeric, 0), 2);

    if v_source_type not in ('account', 'pot') then
      raise exception using errcode = '22023', message = 'Each allocation needs source_type "account" or "pot".';
    end if;

    if v_source_type = 'account' then
      if v_account_id is null or v_pot_id is not null then
        raise exception using errcode = '22023', message = 'An account allocation needs account_id and no pot_id.';
      end if;
      if not exists (select 1 from public.accounts a where a.id = v_account_id and a.household_id = v_household_id) then
        raise exception using errcode = '22023', message = 'Allocation account must belong to this household.';
      end if;
      v_key := 'account:' || v_account_id::text;
      v_seen_account_ids := array_append(v_seen_account_ids, v_account_id);
    else
      if v_pot_id is null or v_account_id is not null then
        raise exception using errcode = '22023', message = 'A pot allocation needs pot_id and no account_id.';
      end if;
      if not exists (select 1 from public.saving_pots sp where sp.id = v_pot_id and sp.household_id = v_household_id) then
        raise exception using errcode = '22023', message = 'Allocation pot must belong to this household.';
      end if;
      v_key := 'pot:' || v_pot_id::text;
      v_seen_pot_ids := array_append(v_seen_pot_ids, v_pot_id);
    end if;

    if v_amount_value <= 0 then
      raise exception using errcode = '22023', message = 'Every allocation amount must be greater than zero.';
    end if;

    if v_key = any(v_seen_keys) then
      raise exception using errcode = '23505', message = 'Each account or pot can only be used once per transaction.';
    end if;
    v_seen_keys := array_append(v_seen_keys, v_key);

    v_sum := v_sum + v_amount_value;
  end loop;

  -- Guard against double counting: an allocation cannot use both a pot and
  -- (on another row of the same transaction) an account that backs that
  -- same pot -- otherwise money leaving that account would be counted
  -- twice by account_balances/saving_pot_balances (once via the account
  -- row, once via the pot row). See docs/split-transactions-plan.md §2.6.
  if array_length(v_seen_account_ids, 1) > 0 and array_length(v_seen_pot_ids, 1) > 0
    and exists (
      select 1
      from public.saving_pot_accounts spa
      where spa.pot_id = any(v_seen_pot_ids)
        and spa.account_id = any(v_seen_account_ids)
    )
  then
    raise exception using
      errcode = '23514',
      message = 'An allocation cannot use both a pot and one of its own backing accounts on the same transaction.';
  end if;

  if round(v_sum, 2) <> round(v_amount, 2) then
    raise exception using
      errcode = '22023',
      message = format('Allocations (%s) must sum to the transaction amount (%s).', v_sum, v_amount);
  end if;

  delete from public.transaction_allocations where transaction_id = p_transaction_id;

  v_sort_order := 0;
  v_representative_account_id := null;
  v_representative_amount := -1;

  for v_allocation in select value from jsonb_array_elements(p_allocations)
  loop
    v_account_id := nullif(v_allocation->>'account_id', '')::uuid;
    v_amount_value := round(coalesce((v_allocation->>'amount')::numeric, 0), 2);

    insert into public.transaction_allocations (
      household_id, transaction_id, source_type, account_id, pot_id, amount, sort_order
    )
    values (
      v_household_id,
      p_transaction_id,
      v_allocation->>'source_type',
      v_account_id,
      nullif(v_allocation->>'pot_id', '')::uuid,
      v_amount_value,
      v_sort_order
    );

    -- The largest account allocation becomes the transaction's
    -- representative account_id, used by account filters/joins that are
    -- not split-aware. Ties keep the first row in the given order.
    if v_account_id is not null and v_amount_value > v_representative_amount then
      v_representative_account_id := v_account_id;
      v_representative_amount := v_amount_value;
    end if;

    v_sort_order := v_sort_order + 1;
  end loop;

  update public.transactions
  set is_split = true,
      pot_id = null,
      account_id = coalesce(v_representative_account_id, account_id)
  where id = p_transaction_id;
end;
$$;


ALTER FUNCTION "public"."save_transaction_allocations"("p_transaction_id" "uuid", "p_allocations" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."save_transaction_allocations"("p_transaction_id" "uuid", "p_allocations" "jsonb") IS 'Replaces a transaction''s funding-source breakdown. p_allocations is a JSON array of {source_type: "account"|"pot", account_id|pot_id, amount}. Validates household membership, no duplicate/self-conflicting sources, and that amounts sum to the transaction''s amount to the cent. An empty array reverts the transaction to a single (non-split) source.';



CREATE OR REPLACE FUNCTION "public"."save_transaction_funding"("p_transaction_id" "uuid", "p_effective_allocations" "jsonb", "p_reimbursements" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_tx public.transactions%rowtype;
    v_row jsonb;
    v_account_id uuid;
    v_amount numeric;
    v_reimbursed_total numeric := 0;
    v_effective_total numeric := 0;
    v_received jsonb := '{}'::jsonb;
    v_split_accounts uuid[] := '{}';
    v_full jsonb := '[]'::jsonb;
    v_keep_ids uuid[] := '{}';
    v_reimbursement_id uuid;
    v_payer text;
    v_received_on date;
    v_full_amount numeric;
begin
    select * into v_tx from public.transactions where id = p_transaction_id for update;
    if not found then
        raise exception using errcode = '22023', message = 'Transaction not found.';
    end if;
    if not public.is_household_member(v_tx.household_id, (select auth.uid())) then
        raise exception using errcode = '42501', message = 'Household membership is required.';
    end if;
    if v_tx.type <> 'expense' or v_tx.transfer_group_id is not null then
        raise exception using errcode = '22023', message = 'Only expenses can have a split with reimbursements.';
    end if;
    if p_effective_allocations is null or jsonb_typeof(p_effective_allocations) <> 'array'
       or p_reimbursements is null or jsonb_typeof(p_reimbursements) <> 'array' then
        raise exception using errcode = '22023', message = 'Allocations and reimbursements must be arrays.';
    end if;

    -- Split accounts (validated below when there is a split).
    for v_row in select value from jsonb_array_elements(p_effective_allocations)
    loop
        v_account_id := nullif(v_row ->> 'account_id', '')::uuid;
        if v_account_id is null then
            raise exception using errcode = '22023', message = 'Each split row needs an account.';
        end if;
        if v_account_id = any (v_split_accounts) then
            raise exception using errcode = '23505', message = 'Each account can only be used once per transaction.';
        end if;
        if not exists (select 1 from public.accounts where id = v_account_id and household_id = v_tx.household_id) then
            raise exception using errcode = '22023', message = 'Split account must belong to this household.';
        end if;
        v_split_accounts := v_split_accounts || v_account_id;
    end loop;

    if jsonb_array_length(p_effective_allocations) = 1 then
        raise exception using errcode = '22023', message = 'A split transaction requires at least two allocations.';
    end if;

    -- Reimbursements: validate, then upsert the final set.
    for v_row in select value from jsonb_array_elements(p_reimbursements)
    loop
        v_reimbursement_id := nullif(v_row ->> 'id', '')::uuid;
        v_payer := btrim(coalesce(v_row ->> 'payer_name', ''));
        v_amount := round(coalesce((v_row ->> 'amount')::numeric, 0), 2);
        v_account_id := nullif(v_row ->> 'account_id', '')::uuid;
        v_received_on := coalesce(nullif(v_row ->> 'received_on', '')::date, current_date);

        if v_payer = '' then
            raise exception using errcode = '22023', message = 'Every reimbursement needs a payer name.';
        end if;
        if v_amount <= 0 then
            raise exception using errcode = '22023', message = 'Every reimbursement amount must be greater than zero.';
        end if;
        if v_account_id is null then
            raise exception using errcode = '22023', message = 'Every reimbursement needs the account it was received in.';
        end if;
        if cardinality(v_split_accounts) > 0 then
            if not (v_account_id = any (v_split_accounts)) then
                raise exception using errcode = '22023', message = 'A reimbursement can only be received in one of the accounts the expense was paid from.';
            end if;
        elsif v_account_id <> v_tx.account_id then
            raise exception using errcode = '22023', message = 'A reimbursement can only be received in the account the expense was paid from.';
        end if;

        if v_reimbursement_id is not null then
            update public.transaction_reimbursements
               set payer_name = v_payer,
                   amount = v_amount,
                   note = nullif(v_row ->> 'note', ''),
                   source_type = 'account',
                   account_id = v_account_id,
                   pot_id = null,
                   received_on = v_received_on
             where id = v_reimbursement_id
               and transaction_id = v_tx.id;
            if not found then
                raise exception using errcode = '22023', message = 'Reimbursement does not belong to this transaction.';
            end if;
        else
            insert into public.transaction_reimbursements (
                household_id, transaction_id, payer_name, amount, note, created_by,
                source_type, account_id, pot_id, received_on
            ) values (
                v_tx.household_id, v_tx.id, v_payer, v_amount, nullif(v_row ->> 'note', ''), (select auth.uid()),
                'account', v_account_id, null, v_received_on
            )
            returning id into v_reimbursement_id;
        end if;

        v_keep_ids := v_keep_ids || v_reimbursement_id;
        v_reimbursed_total := v_reimbursed_total + v_amount;
        v_received := jsonb_set(
            v_received,
            array[v_account_id::text],
            to_jsonb(coalesce((v_received ->> v_account_id::text)::numeric, 0) + v_amount)
        );
    end loop;

    delete from public.transaction_reimbursements
     where transaction_id = v_tx.id
       and not (id = any (v_keep_ids));

    if cardinality(v_split_accounts) = 0 then
        perform public.save_transaction_allocations(v_tx.id, '[]'::jsonb);
        return;
    end if;

    -- Split: effective rows must cover amount - reimbursed exactly.
    if round(v_reimbursed_total, 2) >= round(v_tx.amount, 2) then
        raise exception using errcode = '22023', message = 'A fully reimbursed expense cannot be split.';
    end if;

    for v_row in select value from jsonb_array_elements(p_effective_allocations)
    loop
        v_account_id := (v_row ->> 'account_id')::uuid;
        v_amount := round(coalesce((v_row ->> 'amount')::numeric, 0), 2);
        if v_amount < 0 then
            raise exception using errcode = '22023', message = 'Split amounts cannot be negative.';
        end if;
        if v_amount = 0 and not (v_received ? v_account_id::text) then
            raise exception using errcode = '22023', message = 'Every split amount must be greater than zero.';
        end if;
        v_effective_total := v_effective_total + v_amount;
        v_full_amount := v_amount + coalesce((v_received ->> v_account_id::text)::numeric, 0);
        v_full := v_full || jsonb_build_object(
            'source_type', 'account',
            'account_id', v_account_id,
            'pot_id', null,
            'amount', v_full_amount
        );
    end loop;

    if round(v_effective_total, 2) <> round(v_tx.amount - v_reimbursed_total, 2) then
        raise exception using
            errcode = '22023',
            message = format('The split (%s) must sum to the amount not reimbursed (%s).', v_effective_total, v_tx.amount - v_reimbursed_total);
    end if;

    perform public.save_transaction_allocations(v_tx.id, v_full);
end;
$$;


ALTER FUNCTION "public"."save_transaction_funding"("p_transaction_id" "uuid", "p_effective_allocations" "jsonb", "p_reimbursements" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."save_transaction_funding"("p_transaction_id" "uuid", "p_effective_allocations" "jsonb", "p_reimbursements" "jsonb") IS 'Saves an expense''s reimbursements and Split Source together, in one transaction. p_reimbursements is the full final set [{id|null, payer_name, amount, note, account_id, received_on}] (rows left out are deleted); each must be received in an account the expense is paid from (the transaction''s account, or one of the split''s accounts). p_effective_allocations [{account_id, amount}] splits the effective cost (amount - reimbursed) and is stored as full allocations (effective + reimbursements received per account) via save_transaction_allocations; an empty array means no split. Security invoker -- RLS and save_transaction_allocations'' membership checks apply.';



CREATE OR REPLACE FUNCTION "public"."seed_categories_on_household_insert"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    perform public.create_default_categories(new.id);
    return new;
end;
$$;


ALTER FUNCTION "public"."seed_categories_on_household_insert"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_ai_vault_secret"("p_key" "text", "p_user_id" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."set_ai_vault_secret"("p_key" "text", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_default_account_category"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    if new.category_id is null then
        new.category_id := public.default_account_category_id(new.household_id, new.type);
    end if;
    return new;
end;
$$;


ALTER FUNCTION "public"."set_default_account_category"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_default_household"("p_household_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_user_id uuid := auth.uid();
begin
    if v_user_id is null then
        raise exception 'You must be authenticated to set a default household.';
    end if;

    if not exists (
        select 1
        from public.household_members hm
        where hm.user_id = v_user_id
            and hm.household_id = p_household_id
            and hm.status = 'accepted'
    ) then
        raise exception 'You are not an accepted member of this household.';
    end if;

    update public.profiles
    set default_household_id = p_household_id
    where id = v_user_id;

    return p_household_id;
end;
$$;


ALTER FUNCTION "public"."set_default_household"("p_household_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_default_saving_pot_category"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    if new.category_id is null then
        perform public.ensure_saving_pot_category(new.id);
    end if;
    return new;
end;
$$;


ALTER FUNCTION "public"."set_default_saving_pot_category"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_saving_pot_accounts"("p_pot_id" "uuid", "p_account_ids" "uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_household_id uuid;
    v_invalid_account_ids uuid[];
    v_conflicting_account_id uuid;
begin
    select household_id
    into v_household_id
    from public.saving_pots
    where id = p_pot_id
    for update;

    if v_household_id is null then
        raise exception 'Saving pot not found';
    end if;

    if not public.is_household_member(v_household_id, auth.uid()) then
        raise exception 'Not authorized to update this saving pot';
    end if;

    if coalesce(cardinality(p_account_ids), 0) = 0 then
        raise exception using
            errcode = '23514',
            message = 'A saving pot must have at least one account.';
    end if;

    if array_position(p_account_ids, null) is not null then
        raise exception using
            errcode = '23502',
            message = 'Saving pot account selections cannot contain null values.';
    end if;

    if cardinality(p_account_ids) <> (
        select count(distinct account_id)
        from unnest(p_account_ids) as selected(account_id)
    ) then
        raise exception using
            errcode = '23505',
            message = 'A saving pot account can only be selected once.';
    end if;

    select array_agg(selected.account_id order by selected.account_id)
    into v_invalid_account_ids
    from unnest(p_account_ids) as selected(account_id)
    left join public.accounts a on a.id = selected.account_id
    where a.id is null
       or a.household_id <> v_household_id;

    if v_invalid_account_ids is not null then
        raise exception using
            errcode = '23514',
            message = 'Every saving pot account must belong to the same household as the saving pot.',
            detail = array_to_string(v_invalid_account_ids, ', ');
    end if;

    -- Lock the selected accounts so concurrent updates cannot race the
    -- account-to-pot uniqueness constraint with misleading UI state.
    perform 1
    from public.accounts a
    where a.id = any(p_account_ids)
    for update;

    select spa.account_id
    into v_conflicting_account_id
    from public.saving_pot_accounts spa
    where spa.account_id = any(p_account_ids)
      and spa.pot_id <> p_pot_id
    limit 1;

    if v_conflicting_account_id is not null then
        raise exception using
            errcode = '23505',
            message = 'An account can belong to only one saving pot.',
            detail = format('Account %s is already assigned to another saving pot.', v_conflicting_account_id);
    end if;

    delete from public.saving_pot_accounts
    where pot_id = p_pot_id;

    insert into public.saving_pot_accounts (pot_id, account_id)
    select p_pot_id, selected.account_id
    from unnest(p_account_ids) as selected(account_id);
end;
$$;


ALTER FUNCTION "public"."set_saving_pot_accounts"("p_pot_id" "uuid", "p_account_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_household_id uuid;
  v_type public.transaction_type;
  v_transfer_group_id uuid;
  v_count integer := 0;
  v_tag_ids uuid[] := array(
    select distinct tag_id
    from unnest(coalesce(p_tag_ids, '{}'::uuid[])) as tag_id
    where tag_id is not null
  );
begin
  select t.household_id, t.type, t.transfer_group_id
    into v_household_id, v_type, v_transfer_group_id
  from public.transactions t
  where t.id = p_transaction_id;

  if v_household_id is null then
    raise exception 'Transaction not found.' using errcode = 'no_data_found';
  end if;

  if not public.is_household_member(v_household_id, auth.uid()) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  if cardinality(v_tag_ids) > 0
     and (v_type <> 'expense' or v_transfer_group_id is not null) then
    raise exception 'Tags can only be assigned to expense transactions.'
      using errcode = 'check_violation';
  end if;

  delete from public.transaction_tag_assignments
  where transaction_id = p_transaction_id
    and household_id = v_household_id;

  if cardinality(v_tag_ids) > 0 then
    insert into public.transaction_tag_assignments (household_id, transaction_id, tag_id)
    select v_household_id, p_transaction_id, tag_id
    from unnest(v_tag_ids) as tag_id;
    get diagnostics v_count = row_count;
  end if;

  return v_count;
end;
$$;


ALTER FUNCTION "public"."set_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."skip_planned_item_occurrence"("p_occurrence_id" "uuid") RETURNS "public"."planned_item_occurrences"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_occurrence public.planned_item_occurrences%rowtype;
begin
    select * into v_occurrence
      from public.planned_item_occurrences
     where id = p_occurrence_id
     for update;

    if not found then
        raise exception 'Planned item occurrence % not found', p_occurrence_id;
    end if;

    if not public.is_household_admin(v_occurrence.household_id, auth.uid()) then
        raise exception 'Only household admins can skip a planned item occurrence';
    end if;

    if v_occurrence.status <> 'planned' then
        raise exception 'Only a planned occurrence can be skipped (occurrence % is %)', p_occurrence_id, v_occurrence.status;
    end if;

    update public.planned_item_occurrences
       set status = 'skipped'
     where id = p_occurrence_id
     returning * into v_occurrence;

    return v_occurrence;
end;
$$;


ALTER FUNCTION "public"."skip_planned_item_occurrence"("p_occurrence_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."store_ai_transaction_suggestions"("p_rows" "jsonb") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."store_ai_transaction_suggestions"("p_rows" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_app_feedback"("p_category" "text", "p_title" "text", "p_description" "text", "p_app_context" "jsonb", "p_idempotency_key" "text") RETURNS "public"."app_feedback"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_result jsonb;
begin
    v_result := public.submit_app_feedback(
        p_idempotency_key,
        p_category,
        p_title,
        p_description,
        null,
        case
            when p_app_context ->> 'platform' in ('android', 'ios', 'web')
            then p_app_context ->> 'platform'
            else null
        end,
        coalesce(p_app_context, '{}'::jsonb)
    );
    return jsonb_populate_record(null::public.app_feedback, v_result);
end;
$$;


ALTER FUNCTION "public"."submit_app_feedback"("p_category" "text", "p_title" "text", "p_description" "text", "p_app_context" "jsonb", "p_idempotency_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_app_feedback"("p_idempotency_key" "text", "p_category" "text", "p_title" "text", "p_description" "text", "p_app_version" "text" DEFAULT NULL::"text", "p_platform" "text" DEFAULT NULL::"text", "p_context" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_actor uuid := auth.uid();
    v_feedback public.app_feedback%rowtype;
    v_response jsonb;
    v_admin record;
begin
    if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    perform public.assert_feedback_idempotency_key(p_idempotency_key);
    perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':submit:' || p_idempotency_key, 0));

    select response into v_response
    from public.feedback_rpc_requests
    where actor_id = v_actor and operation = 'submit' and idempotency_key = p_idempotency_key;
    if found then return v_response; end if;

    perform public.consume_feedback_rate_limit(v_actor, 'submit', 5, interval '1 hour');
    perform public.consume_feedback_rate_limit(v_actor, 'submit_daily', 20, interval '24 hours');

    if p_context is null or jsonb_typeof(p_context) <> 'object' or octet_length(p_context::text) > 16384 then
        raise exception 'Context must be a JSON object no larger than 16 KiB' using errcode = '22023';
    end if;

    insert into public.app_feedback (
        user_id, category, title, description, app_version, platform, app_context, idempotency_key
    ) values (
        v_actor, p_category, btrim(p_title), btrim(p_description),
        nullif(btrim(p_app_version), ''), p_platform, p_context, p_idempotency_key
    ) returning * into v_feedback;

    insert into public.feedback_events(feedback_id, actor_id, event_type, to_value)
    values (v_feedback.id, v_actor, 'submitted', 'submitted');

    -- Creation alerts go only to active platform admins, never back to the author.
    for v_admin in
        select user_id from public.platform_admins where is_active and user_id <> v_actor
    loop
        perform public.notify_feedback_recipient(
            v_admin.user_id,
            'feedback_created',
            'New app feedback',
            v_feedback.title,
            jsonb_build_object('feedback_id', v_feedback.id, 'category', v_feedback.category),
            'feedback:new:' || v_feedback.id::text || ':admin:' || v_admin.user_id::text
        );
    end loop;

    v_response := to_jsonb(v_feedback);
    insert into public.feedback_rpc_requests(actor_id, operation, idempotency_key, response)
    values (v_actor, 'submit', p_idempotency_key, v_response);
    return v_response;
end;
$$;


ALTER FUNCTION "public"."submit_app_feedback"("p_idempotency_key" "text", "p_category" "text", "p_title" "text", "p_description" "text", "p_app_version" "text", "p_platform" "text", "p_context" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."suggest_transfer_routings"("p_inbound_leg_id" "uuid", "p_window_days" integer DEFAULT 3) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'not_authorized'; end if;
  return public.suggest_transfer_routings_internal(p_inbound_leg_id, p_window_days, v_user);
end;
$$;


ALTER FUNCTION "public"."suggest_transfer_routings"("p_inbound_leg_id" "uuid", "p_window_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."suggest_transfer_routings_internal"("p_inbound_leg_id" "uuid", "p_window_days" integer, "p_actor_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."suggest_transfer_routings_internal"("p_inbound_leg_id" "uuid", "p_window_days" integer, "p_actor_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."summarize_transaction_movements"("p_household_id" "uuid", "p_kind" "text" DEFAULT NULL::"text", "p_account_id" "uuid" DEFAULT NULL::"uuid", "p_source_account_id" "uuid" DEFAULT NULL::"uuid", "p_destination_account_id" "uuid" DEFAULT NULL::"uuid", "p_category_id" "uuid" DEFAULT NULL::"uuid", "p_uncategorized" boolean DEFAULT false, "p_created_by" "uuid" DEFAULT NULL::"uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date", "p_exclude_transfers" boolean DEFAULT false, "p_search" "text" DEFAULT NULL::"text", "p_min_amount" numeric DEFAULT NULL::numeric, "p_max_amount" numeric DEFAULT NULL::numeric, "p_account_ids" "uuid"[] DEFAULT NULL::"uuid"[]) RETURNS TABLE("movement_count" integer, "income_total" numeric, "expense_total" numeric, "net_total" numeric)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  with transfer_integrity as (
    select t.transfer_group_id
    from public.transactions t
    where t.household_id = p_household_id
      and t.transfer_group_id is not null
    group by t.transfer_group_id
    having count(*) = 2
      and count(*) filter (where t.type = 'expense') = 1
      and count(*) filter (where t.type = 'income') = 1
  ),
  regular as (
    select
      t.id as movement_id,
      t.id as transaction_id,
      t.type::text as movement_kind,
      t.household_id,
      t.account_id,
      null::uuid as source_account_id,
      null::uuid as destination_account_id,
      t.category_id,
      t.created_by,
      t.title,
      t.notes,
      t.merchant_name,
      t.amount,
      t.transaction_date
    from public.transactions t
    where t.household_id = p_household_id
      and t.transfer_group_id is null
  ),
  transfers as (
    select
      outgoing.transfer_group_id as movement_id,
      null::uuid as transaction_id,
      'transfer'::text as movement_kind,
      outgoing.household_id,
      null::uuid as account_id,
      outgoing.account_id as source_account_id,
      incoming.account_id as destination_account_id,
      outgoing.category_id,
      outgoing.created_by,
      outgoing.title,
      outgoing.notes,
      outgoing.merchant_name,
      outgoing.amount,
      outgoing.transaction_date
    from transfer_integrity valid
    join public.transactions outgoing
      on outgoing.transfer_group_id = valid.transfer_group_id and outgoing.household_id = p_household_id and outgoing.type = 'expense'
    join public.transactions incoming
      on incoming.transfer_group_id = valid.transfer_group_id and incoming.household_id = p_household_id and incoming.type = 'income'
  ),
  movements as (
    select * from regular
    union all
    select * from transfers
  ),
  filtered as (
    select m.*
    from movements m
    where (p_kind is null or m.movement_kind = p_kind)
      and (not p_exclude_transfers or m.movement_kind <> 'transfer')
      and (
        p_account_id is null
        or m.account_id = p_account_id
        or m.source_account_id = p_account_id
        or m.destination_account_id = p_account_id
        or exists (
          select 1
          from public.transaction_allocations ta
          where ta.transaction_id = m.transaction_id
            and ta.account_id = p_account_id
        )
      )
      and (
        p_account_ids is null
        or m.account_id = any(p_account_ids)
        or m.source_account_id = any(p_account_ids)
        or m.destination_account_id = any(p_account_ids)
        or exists (
          select 1
          from public.transaction_allocations ta
          where ta.transaction_id = m.transaction_id
            and ta.account_id = any(p_account_ids)
        )
      )
      and (p_source_account_id is null or m.source_account_id = p_source_account_id)
      and (p_destination_account_id is null or m.destination_account_id = p_destination_account_id)
      and (not p_uncategorized or (m.movement_kind <> 'transfer' and m.category_id is null))
      and (
        p_uncategorized
        or p_category_id is null
        or m.category_id = p_category_id
        or m.category_id in (
          select c.id
          from public.categories c
          where c.parent_id = p_category_id
            and c.household_id = p_household_id
        )
      )
      and (p_created_by is null or m.created_by = p_created_by)
      and (p_from is null or m.transaction_date::date >= p_from)
      and (p_to is null or m.transaction_date::date <= p_to)
      and (
        p_search is null
        or btrim(p_search) = ''
        or m.title ilike '%' || p_search || '%'
        or m.notes ilike '%' || p_search || '%'
        or m.merchant_name ilike '%' || p_search || '%'
      )
      and (p_min_amount is null or m.amount >= p_min_amount)
      and (p_max_amount is null or m.amount <= p_max_amount)
  )
  select
    count(*)::integer as movement_count,
    coalesce(sum(amount) filter (where movement_kind = 'income'), 0) as income_total,
    coalesce(sum(amount) filter (where movement_kind = 'expense'), 0) as expense_total,
    coalesce(sum(amount) filter (where movement_kind = 'income'), 0)
      - coalesce(sum(amount) filter (where movement_kind = 'expense'), 0) as net_total
  from filtered;
$$;


ALTER FUNCTION "public"."summarize_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."summarize_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) IS 'Aggregates the full transaction/transfer movement set matching the same filters as list_transaction_movements (minus sort/limit/offset). p_account_ids matches a movement touching ANY of the given accounts -- used by the replenishment wizard''s "total selected / total per account" summary across multiple "accounts to replenish".';



CREATE OR REPLACE FUNCTION "public"."summarize_transaction_tags"("p_household_id" "uuid", "p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS TABLE("tag_id" "uuid", "name" "text", "color" "text", "created_by" "uuid", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "transaction_count" integer, "gross_total" numeric, "reimbursed_total" numeric, "net_total" numeric, "last_transaction_date" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  with reimbursements as (
    select r.transaction_id, sum(r.amount) as reimbursed_total
    from public.transaction_reimbursements r
    where r.household_id = p_household_id
    group by r.transaction_id
  ),
  tagged as (
    select
      a.tag_id,
      t.id as transaction_id,
      t.amount,
      coalesce(re.reimbursed_total, 0) as reimbursed_total,
      t.transaction_date
    from public.transaction_tag_assignments a
    join public.transactions t
      on t.id = a.transaction_id
     and t.household_id = a.household_id
    left join reimbursements re on re.transaction_id = t.id
    where a.household_id = p_household_id
      and t.type = 'expense'
      and t.transfer_group_id is null
      and (p_from is null or t.transaction_date::date >= p_from)
      and (p_to is null or t.transaction_date::date <= p_to)
  )
  select
    tag.id as tag_id,
    tag.name,
    tag.color,
    tag.created_by,
    tag.created_at,
    tag.updated_at,
    count(x.transaction_id)::integer as transaction_count,
    coalesce(sum(x.amount), 0)::numeric as gross_total,
    coalesce(sum(x.reimbursed_total), 0)::numeric as reimbursed_total,
    (coalesce(sum(x.amount), 0) - coalesce(sum(x.reimbursed_total), 0))::numeric as net_total,
    max(x.transaction_date) as last_transaction_date
  from public.transaction_tags tag
  left join tagged x on x.tag_id = tag.id
  where tag.household_id = p_household_id
  group by tag.id;
$$;


ALTER FUNCTION "public"."summarize_transaction_tags"("p_household_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_reimbursement_income_transaction"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_expense_title text;
  v_title text;
begin
  select t.title into v_expense_title
  from public.transactions t
  where t.id = new.transaction_id;

  v_title := coalesce(v_expense_title, '') || ' · ' || new.payer_name;

  perform set_config('app.reimbursement_sync', 'on', true);

  if new.source_type = 'account' and new.account_id is not null then
    update public.transactions
    set account_id = new.account_id,
        amount = new.amount,
        transaction_date = new.received_on::timestamptz,
        title = v_title,
        notes = new.note
    where reimbursement_id = new.id;

    if not found then
      insert into public.transactions (
        household_id, account_id, category_id, title, notes, amount, type,
        transaction_date, created_by, reimbursement_id
      )
      values (
        new.household_id, new.account_id, null, v_title, new.note, new.amount, 'income',
        new.received_on::timestamptz, new.created_by, new.id
      );
    end if;
  else
    -- Pot (or legacy source-less) reimbursement: no income row.
    delete from public.transactions where reimbursement_id = new.id;
  end if;

  perform set_config('app.reimbursement_sync', 'off', true);
  return new;
end;
$$;


ALTER FUNCTION "public"."sync_reimbursement_income_transaction"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."transaction_candidates_guard_update"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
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


ALTER FUNCTION "public"."transaction_candidates_guard_update"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."transfer_household_ownership"("p_household_id" "uuid", "p_new_owner_id" "uuid") RETURNS TABLE("success" boolean, "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_current_user_id uuid := auth.uid();
    v_current_owner_id uuid;
    v_new_owner_exists boolean;
    v_new_owner_accepted boolean;
begin
    -- Validate current user is authenticated
    if v_current_user_id is null then
        return query select false, 'You must be authenticated.'::text;
        return;
    end if;

    -- Get current owner
    select owner_id into v_current_owner_id
    from public.households
    where id = p_household_id;

    if v_current_owner_id is null then
        return query select false, 'Household not found.'::text;
        return;
    end if;

    -- Verify caller is the owner
    if v_current_owner_id != v_current_user_id then
        return query select false, 'Only the household owner can transfer ownership.'::text;
        return;
    end if;

    -- Prevent transferring to self
    if p_new_owner_id = v_current_user_id then
        return query select false, 'Cannot transfer ownership to yourself.'::text;
        return;
    end if;

    -- Verify new owner is an accepted member
    select exists(
        select 1 from public.household_members
        where household_id = p_household_id
          and user_id = p_new_owner_id
          and status = 'accepted'
    ) into v_new_owner_exists;

    if not v_new_owner_exists then
        return query select false, 'New owner must be an accepted member of the household.'::text;
        return;
    end if;

    -- Update household owner
    update public.households
    set owner_id = p_new_owner_id, updated_at = now()
    where id = p_household_id;

    -- Promote new owner to 'owner' role
    update public.household_members
    set role = 'owner'
    where household_id = p_household_id and user_id = p_new_owner_id;

    -- Demote current owner to 'admin'
    update public.household_members
    set role = 'admin'
    where household_id = p_household_id and user_id = v_current_user_id;

    return query select true, 'Ownership transferred successfully.'::text;
end;
$$;


ALTER FUNCTION "public"."transfer_household_ownership"("p_household_id" "uuid", "p_new_owner_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."transfer_pair_problem"("p_transaction_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select case
    when t.id is null then 'not_found'
    when t.transfer_group_id is not null then 'already_transfer'
    when t.is_split then 'split_transaction'
    when t.reimbursement_id is not null then 'reimbursement_income'
    when exists (select 1 from public.transaction_reimbursements r where r.transaction_id = t.id) then 'has_reimbursements'
    when exists (select 1 from public.replenishment_allocations a where a.expense_id = t.id) then 'replenishment_links_exist'
  end
  from (select 1) one
  left join public.transactions t on t.id = p_transaction_id;
$$;


ALTER FUNCTION "public"."transfer_pair_problem"("p_transaction_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."trigger_route_monthly_budget_batch"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."trigger_route_monthly_budget_batch"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."trigger_suggest_transfer_routings"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."trigger_suggest_transfer_routings"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."monthly_budget_batches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "month" "date" NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "income_count" integer DEFAULT 0 NOT NULL,
    "income_total" numeric(14,2) DEFAULT 0 NOT NULL,
    "transfer_count" integer DEFAULT 0 NOT NULL,
    "transfer_total" numeric(14,2) DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "undone_by" "uuid",
    "undone_at" timestamp with time zone,
    CONSTRAINT "monthly_budget_batches_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'undone'::"text"])))
);


ALTER TABLE "public"."monthly_budget_batches" OWNER TO "postgres";


COMMENT ON TABLE "public"."monthly_budget_batches" IS 'One row per Monthly Budget "Create all transfers" action. transactions.monthly_budget_batch_id links every transaction it created, so "Undo batch" removes exactly those. See 20260929120000_monthly_budget_batches.sql.';



CREATE OR REPLACE FUNCTION "public"."undo_monthly_budget_batch"("p_batch_id" "uuid") RETURNS "public"."monthly_budget_batches"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_batch public.monthly_budget_batches%rowtype;
    v_occurrence_ids uuid[];
    v_blocked_count integer;
begin
    select * into v_batch
      from public.monthly_budget_batches
     where id = p_batch_id
     for update;

    if not found then
        raise exception 'Monthly budget batch % not found', p_batch_id;
    end if;
    if not public.is_household_admin(v_batch.household_id, auth.uid()) then
        raise exception 'Only household admins can undo a monthly budget batch';
    end if;
    if v_batch.status <> 'active' then
        return v_batch; -- already undone: nothing to do
    end if;

    select count(*) into v_blocked_count
      from public.transactions t
      join public.replenishment_run_transactions rrt on rrt.transaction_id = t.id
     where t.monthly_budget_batch_id = p_batch_id;

    if v_blocked_count > 0 then
        raise exception 'Cannot undo: % transaction(s) from this batch are used in a Replenishment (Reposição) run. Remove them from that run first.', v_blocked_count;
    end if;

    select coalesce(array_agg(distinct t.planned_item_occurrence_id), '{}'::uuid[]) into v_occurrence_ids
      from public.transactions t
     where t.monthly_budget_batch_id = p_batch_id
       and t.planned_item_occurrence_id is not null;

    delete from public.transactions
     where monthly_budget_batch_id = p_batch_id;

    update public.planned_item_occurrences
       set status = 'planned',
           confirmed_at = null,
           confirmed_by = null,
           is_overridden = false
     where id = any(v_occurrence_ids)
       and status = 'confirmed';

    update public.monthly_budget_periods
       set status = 'open',
           confirmed_at = null,
           confirmed_by = null
     where household_id = v_batch.household_id
       and month = v_batch.month
       and status in ('committed', 'closed');

    update public.monthly_budget_batches
       set status = 'undone',
           undone_at = now(),
           undone_by = auth.uid()
     where id = p_batch_id
     returning * into v_batch;

    return v_batch;
end;
$$;


ALTER FUNCTION "public"."undo_monthly_budget_batch"("p_batch_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."undo_monthly_budget_batch"("p_batch_id" "uuid") IS 'Deletes exactly the transactions a Monthly Budget "Create all transfers" batch created (transactions.monthly_budget_batch_id), returns their occurrences to planned, reopens the month and marks the batch undone. Never touches any other transaction.';



CREATE OR REPLACE FUNCTION "public"."unlink_planned_item_occurrence_transaction"("p_occurrence_id" "uuid") RETURNS "public"."planned_item_occurrences"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_occurrence public.planned_item_occurrences%rowtype;
    v_transaction_id uuid;
begin
    select * into v_occurrence
      from public.planned_item_occurrences
     where id = p_occurrence_id
     for update;

    if not found then
        raise exception 'Planned item occurrence % not found', p_occurrence_id;
    end if;

    if not public.is_household_admin(v_occurrence.household_id, auth.uid()) then
        raise exception 'Only household admins can unlink a planned item occurrence''s transaction';
    end if;

    if v_occurrence.status <> 'confirmed' then
        raise exception 'Occurrence % is %, not confirmed -- use unmatch_planned_item_occurrence for a matched occurrence instead', p_occurrence_id, v_occurrence.status;
    end if;

    select id into v_transaction_id
      from public.transactions
     where planned_item_occurrence_id = p_occurrence_id
       and planned_item_occurrence_destination_id is null
       and planned_item_transaction_role = 'plain_expense'
     for update;

    if v_transaction_id is not null then
        update public.transactions
           set planned_item_occurrence_id = null,
               planned_item_occurrence_destination_id = null,
               planned_item_transaction_role = null
         where id = v_transaction_id;
    end if;

    update public.planned_item_occurrences
       set status = 'planned',
           confirmed_at = null,
           confirmed_by = null
     where id = p_occurrence_id
     returning * into v_occurrence;

    return v_occurrence;
end;
$$;


ALTER FUNCTION "public"."unlink_planned_item_occurrence_transaction"("p_occurrence_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."unmatch_planned_item_occurrence"("p_occurrence_id" "uuid") RETURNS "public"."planned_item_occurrences"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_occurrence public.planned_item_occurrences%rowtype;
begin
    select * into v_occurrence
      from public.planned_item_occurrences
     where id = p_occurrence_id
     for update;

    if not found then
        raise exception 'Planned item occurrence % not found', p_occurrence_id;
    end if;

    if not public.is_household_admin(v_occurrence.household_id, auth.uid()) then
        raise exception 'Only household admins can unmatch a planned item occurrence';
    end if;

    delete from public.planned_item_matches where occurrence_id = p_occurrence_id;

    update public.planned_item_occurrences
       set status = 'planned'
     where id = p_occurrence_id
     returning * into v_occurrence;

    return v_occurrence;
end;
$$;


ALTER FUNCTION "public"."unmatch_planned_item_occurrence"("p_occurrence_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."unpair_transfer"("p_transfer_group_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_user uuid := (select auth.uid());
  v_household uuid;
  v_ids uuid[];
begin
  perform 1 from public.transactions t where t.transfer_group_id = p_transfer_group_id order by t.id for update;
  select min(t.household_id::text)::uuid, array_agg(t.id) into v_household, v_ids
    from public.transactions t where t.transfer_group_id = p_transfer_group_id;
  if v_household is null or v_user is null or not public.is_household_member(v_household, v_user) then
    raise exception 'not_authorized';
  end if;
  if exists (select 1 from public.replenishment_allocations a where a.inbound_leg_id = any(v_ids))
     or exists (select 1 from public.transfer_routings r where r.inbound_leg_id = any(v_ids) or r.outbound_leg_id = any(v_ids)) then
    raise exception 'replenishment_links_exist';
  end if;
  update public.transactions set transfer_group_id = null, category_id = null where id = any(v_ids);
end;
$$;


ALTER FUNCTION "public"."unpair_transfer"("p_transfer_group_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."unpair_transfer"("p_transfer_group_id" "uuid") IS 'Splits a transfer back into a plain expense and a plain income (uncategorised). Refused while replenishment links use it.';



CREATE OR REPLACE FUNCTION "public"."update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_title" "text" DEFAULT NULL::"text", "p_description" "text" DEFAULT NULL::"text", "p_category" "text" DEFAULT NULL::"text", "p_app_version" "text" DEFAULT NULL::"text", "p_platform" "text" DEFAULT NULL::"text", "p_context" "jsonb" DEFAULT NULL::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_actor uuid := auth.uid();
    v_feedback public.app_feedback%rowtype;
    v_response jsonb;
    v_changes jsonb := '{}'::jsonb;
begin
    if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    perform public.assert_feedback_idempotency_key(p_idempotency_key);
    perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':update:' || p_idempotency_key, 0));

    select response into v_response from public.feedback_rpc_requests
    where actor_id = v_actor and operation = 'update' and idempotency_key = p_idempotency_key;
    if found then return v_response; end if;

    select * into v_feedback from public.app_feedback
    where id = p_feedback_id and user_id = v_actor for update;
    if not found then raise exception 'Feedback not found' using errcode = 'P0002'; end if;
    if v_feedback.status in ('resolved', 'closed', 'rejected', 'withdrawn') then
        raise exception 'Terminal feedback cannot be edited' using errcode = 'P0001';
    end if;
    if p_title is null and p_description is null and p_category is null
       and p_app_version is null and p_platform is null and p_context is null then
        raise exception 'At least one field is required' using errcode = '22023';
    end if;
    if p_context is not null
       and (jsonb_typeof(p_context) <> 'object' or octet_length(p_context::text) > 16384) then
        raise exception 'Context must be a JSON object no larger than 16 KiB' using errcode = '22023';
    end if;

    perform public.consume_feedback_rate_limit(v_actor, 'update', 30, interval '1 hour');

    if p_title is not null then v_changes := v_changes || jsonb_build_object('title', true); end if;
    if p_description is not null then v_changes := v_changes || jsonb_build_object('description', true); end if;
    if p_category is not null then v_changes := v_changes || jsonb_build_object('category', true); end if;
    if p_app_version is not null then v_changes := v_changes || jsonb_build_object('app_version', true); end if;
    if p_platform is not null then v_changes := v_changes || jsonb_build_object('platform', true); end if;
    if p_context is not null then v_changes := v_changes || jsonb_build_object('context', true); end if;

    update public.app_feedback
    set title = case when p_title is null then title else btrim(p_title) end,
        description = case when p_description is null then description else btrim(p_description) end,
        category = coalesce(p_category, category),
        app_version = case when p_app_version is null then app_version else nullif(btrim(p_app_version), '') end,
        platform = coalesce(p_platform, platform),
        app_context = coalesce(p_context, app_context),
        last_activity_at = now()
    where id = p_feedback_id
    returning * into v_feedback;

    insert into public.feedback_events(feedback_id, actor_id, event_type, metadata)
    values (p_feedback_id, v_actor, 'author_updated', jsonb_build_object('changed', v_changes));

    v_response := to_jsonb(v_feedback);
    insert into public.feedback_rpc_requests(actor_id, operation, idempotency_key, response)
    values (v_actor, 'update', p_idempotency_key, v_response);
    return v_response;
end;
$$;


ALTER FUNCTION "public"."update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_title" "text", "p_description" "text", "p_category" "text", "p_app_version" "text", "p_platform" "text", "p_context" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_completed_transfer"("p_transfer_group_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text" DEFAULT NULL::"text", "p_transaction_date" timestamp with time zone DEFAULT "now"(), "p_category_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_household_id uuid;
  v_row_count integer;
begin
  if p_amount <= 0 then raise exception 'Transfer amount must be greater than zero'; end if;
  if p_source_account_id = p_destination_account_id then raise exception 'Source and destination accounts must be different'; end if;
  if nullif(btrim(p_title), '') is null then raise exception 'Transfer title is required'; end if;

  perform 1 from public.transactions t
  where t.transfer_group_id = p_transfer_group_id
  order by t.id
  for update;

  select min(t.household_id::text)::uuid, count(*) into v_household_id, v_row_count
  from public.transactions t
  where t.transfer_group_id = p_transfer_group_id;

  if v_row_count <> 2
    or (select count(*) from public.transactions t where t.transfer_group_id = p_transfer_group_id and t.type = 'expense') <> 1
    or (select count(*) from public.transactions t where t.transfer_group_id = p_transfer_group_id and t.type = 'income') <> 1
  then raise exception 'Transfer group is malformed or unavailable'; end if;

  if not public.is_household_member(v_household_id, (select auth.uid())) then raise exception 'Not authorized for this household'; end if;
  if (select count(*) from public.accounts a where a.id in (p_source_account_id, p_destination_account_id) and a.household_id = v_household_id) <> 2
  then raise exception 'Transfer accounts must belong to the transfer household'; end if;
  if p_category_id is not null and not exists (
    select 1 from public.categories c
     where c.id = p_category_id
       and c.household_id = v_household_id
       and c.type in ('account', 'expense')
  ) then raise exception 'Transfer category must be an account or expense category in this household'; end if;

  update public.transactions t
  set account_id = case when t.type = 'expense' then p_source_account_id else p_destination_account_id end,
      category_id = p_category_id,
      amount = p_amount,
      title = btrim(p_title),
      notes = nullif(btrim(coalesce(p_notes, '')), ''),
      transaction_date = p_transaction_date
  where t.transfer_group_id = p_transfer_group_id;

  if not found then raise exception 'Transfer group is unavailable'; end if;
  return p_transfer_group_id;
end;
$$;


ALTER FUNCTION "public"."update_completed_transfer"("p_transfer_group_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_category_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_planned_item_with_destinations"("p_item_id" "uuid", "p_item" "jsonb", "p_destinations" "jsonb" DEFAULT NULL::"jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
    v_merged public.planned_items%rowtype;
    v_found boolean;
begin
    select (jsonb_populate_record(t, p_item)).*
        into v_merged
        from public.planned_items t
        where t.id = p_item_id
        for update;
    v_found := found;
    if not v_found then
        raise exception 'Planned item % not found', p_item_id using errcode = 'P0002';
    end if;

    update public.planned_items set
        name = v_merged.name,
        direction = v_merged.direction,
        amount = v_merged.amount,
        source_account_id = v_merged.source_account_id,
        category_id = v_merged.category_id,
        owner_member_id = v_merged.owner_member_id,
        is_estimate = v_merged.is_estimate,
        allocation_mode = v_merged.allocation_mode,
        recurrence_type = v_merged.recurrence_type,
        recurrence_months = v_merged.recurrence_months,
        recurrence_interval_months = v_merged.recurrence_interval_months,
        one_time_month = v_merged.one_time_month,
        start_month = v_merged.start_month,
        end_month = v_merged.end_month,
        is_active = v_merged.is_active,
        notes = v_merged.notes
    where id = p_item_id;

    -- null = leave the destination set untouched (e.g. a rename).
    if p_destinations is null then
        return;
    end if;

    -- Drop destinations whose account is no longer in the set.
    delete from public.planned_item_destinations d
    where d.planned_item_id = p_item_id
      and d.destination_account_id not in (
          select (e->>'destination_account_id')::uuid
          from jsonb_array_elements(p_destinations) e
      );

    -- Update the ones that stay (keeping their id), insert the new ones.
    insert into public.planned_item_destinations (
        planned_item_id, destination_account_id, amount, percent, category_id, sort_order
    )
    select
        p_item_id,
        (e->>'destination_account_id')::uuid,
        (e->>'amount')::numeric,
        (e->>'percent')::numeric,
        (e->>'category_id')::uuid,
        coalesce((e->>'sort_order')::smallint, 0)
    from jsonb_array_elements(p_destinations) e
    on conflict (planned_item_id, destination_account_id) do update set
        amount = excluded.amount,
        percent = excluded.percent,
        category_id = excluded.category_id,
        sort_order = excluded.sort_order;
end;
$$;


ALTER FUNCTION "public"."update_planned_item_with_destinations"("p_item_id" "uuid", "p_item" "jsonb", "p_destinations" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
    new.updated_at = now();
    return new;
end;
$$;


ALTER FUNCTION "public"."update_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_destination_category"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    if new.category_id is not null and not exists (
        select 1 from public.categories c
         where c.id = new.category_id
           and c.household_id = new.household_id
           and c.type = 'expense'
    ) then
        raise exception 'The category must be an expense category of the same household.' using errcode = '23514';
    end if;
    return new;
end;
$$;


ALTER FUNCTION "public"."validate_destination_category"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_planned_item_destination"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
declare
    v_source_account_id uuid;
    v_allocation_mode public.planned_item_allocation_mode;
begin
    select source_account_id, allocation_mode
        into v_source_account_id, v_allocation_mode
        from public.planned_items
        where id = new.planned_item_id;

    if not found then
        raise exception 'Planned item % does not exist', new.planned_item_id;
    end if;

    if v_source_account_id is not null and new.destination_account_id = v_source_account_id then
        raise exception 'Destination account cannot be the same as the planned item''s source account (item %)', new.planned_item_id;
    end if;

    if v_allocation_mode in ('single', 'equal_split') then
        if new.amount is not null or new.percent is not null then
            raise exception '% destinations must not specify amount or percent (item %)', v_allocation_mode, new.planned_item_id;
        end if;
    elsif v_allocation_mode = 'custom_amount' then
        if new.amount is null then
            raise exception 'custom_amount destinations require an amount (item %)', new.planned_item_id;
        end if;
        if new.percent is not null then
            raise exception 'custom_amount destinations must not specify percent (item %)', new.planned_item_id;
        end if;
    elsif v_allocation_mode = 'custom_percent' then
        if new.percent is null then
            raise exception 'custom_percent destinations require a percent (item %)', new.planned_item_id;
        end if;
        if new.amount is not null then
            raise exception 'custom_percent destinations must not specify amount (item %)', new.planned_item_id;
        end if;
    end if;

    return new;
end;
$$;


ALTER FUNCTION "public"."validate_planned_item_destination"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."validate_planned_item_destination"() IS 'BEFORE INSERT OR UPDATE trigger on planned_item_destinations: rejects a destination equal to the parent''s source account, and enforces that amount/percent are populated (or not) according to the parent planned_items.allocation_mode. single/equal_split treated identically -- neither stores a per-destination figure at the template level.';



CREATE OR REPLACE FUNCTION "public"."validate_recurring_run_execution_household"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_rule_household_id uuid;
begin
    select rule.household_id
    into v_rule_household_id
    from public.recurring_transactions rule
    where rule.id = new.recurring_transaction_id;

    if not found then
        raise exception 'Recurring execution must reference an existing rule';
    end if;

    if new.household_id is null then
        new.household_id := v_rule_household_id;
    elsif new.household_id <> v_rule_household_id then
        raise exception 'Recurring execution must belong to the rule household';
    end if;

    return new;
end;
$$;


ALTER FUNCTION "public"."validate_recurring_run_execution_household"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_recurring_transaction_destinations"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    if not exists (
        select 1 from public.accounts account
        where account.id = new.account_id
          and account.household_id = new.household_id
    ) then
        raise exception 'Recurring source account must belong to the same household';
    end if;

    if new.category_id is not null and not exists (
        select 1 from public.categories category
        where category.id = new.category_id
          and category.household_id = new.household_id
    ) then
        raise exception 'Recurring category must belong to the same household';
    end if;

    if new.pot_id is not null and not exists (
        select 1 from public.saving_pots pot
        where pot.id = new.pot_id
          and pot.household_id = new.household_id
    ) then
        raise exception 'Recurring pot must belong to the same household';
    end if;

    if new.destination_account_id is not null and not exists (
        select 1 from public.accounts account
        where account.id = new.destination_account_id
          and account.household_id = new.household_id
    ) then
        raise exception 'Recurring destination account must belong to the same household';
    end if;

    if new.destination_pot_id is not null and not exists (
        select 1 from public.saving_pots pot
        where pot.id = new.destination_pot_id
          and pot.household_id = new.household_id
    ) then
        raise exception 'Recurring destination pot must belong to the same household';
    end if;

    return new;
end;
$$;


ALTER FUNCTION "public"."validate_recurring_transaction_destinations"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_transaction_recurring_execution_household"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    if new.recurring_execution_id is not null and not exists (
        select 1 from public.recurring_run_executions execution
        where execution.id = new.recurring_execution_id
          and execution.household_id = new.household_id
    ) then
        raise exception 'Recurring execution must belong to the transaction household';
    end if;

    return new;
end;
$$;


ALTER FUNCTION "public"."validate_transaction_recurring_execution_household"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."withdraw_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_reason" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_actor uuid := auth.uid();
    v_feedback public.app_feedback%rowtype;
    v_response jsonb;
    v_from_status text;
begin
    if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
    perform public.assert_feedback_idempotency_key(p_idempotency_key);
    if p_reason is not null and char_length(p_reason) > 1000 then
        raise exception 'Withdrawal reason is too long' using errcode = '22023';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':withdraw:' || p_idempotency_key, 0));

    select response into v_response from public.feedback_rpc_requests
    where actor_id = v_actor and operation = 'withdraw' and idempotency_key = p_idempotency_key;
    if found then return v_response; end if;

    select * into v_feedback from public.app_feedback
    where id = p_feedback_id and user_id = v_actor for update;
    if not found then raise exception 'Feedback not found' using errcode = 'P0002'; end if;
    if v_feedback.status = 'closed' and v_feedback.withdrawn_at is not null then
        v_response := to_jsonb(v_feedback);
    else
        v_from_status := v_feedback.status;
        update public.app_feedback
        set status = 'closed', withdrawn_at = now(), resolved_at = null,
            closed_at = now(), last_activity_at = now()
        where id = p_feedback_id returning * into v_feedback;

        insert into public.feedback_events(
            feedback_id, actor_id, event_type, from_value, to_value, metadata
        ) values (
            p_feedback_id, v_actor, 'status_changed', v_from_status, 'closed',
            jsonb_strip_nulls(jsonb_build_object('withdrawn', true, 'reason', p_reason))
        );
        v_response := to_jsonb(v_feedback);
    end if;

    insert into public.feedback_rpc_requests(actor_id, operation, idempotency_key, response)
    values (v_actor, 'withdraw', p_idempotency_key, v_response);
    return v_response;
end;
$$;


ALTER FUNCTION "public"."withdraw_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_reason" "text") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "owner_profile_id" "uuid",
    "name" "text" NOT NULL,
    "type" "public"."account_type" NOT NULL,
    "currency" "public"."currency_code" DEFAULT 'EUR'::"public"."currency_code" NOT NULL,
    "initial_balance" numeric(14,2) DEFAULT 0 NOT NULL,
    "icon" "text",
    "color" "text",
    "is_archived" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "initial_balance_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    "category_id" "uuid"
);


ALTER TABLE "public"."accounts" OWNER TO "postgres";


COMMENT ON TABLE "public"."accounts" IS 'Household members can manage accounts by current product design; owner/shared account semantics are enforced in application flows.';



COMMENT ON COLUMN "public"."accounts"."owner_profile_id" IS 'NULL indicates a shared household account.';



COMMENT ON COLUMN "public"."accounts"."initial_balance" IS 'Opening balance. Current balance is calculated from transactions.';



COMMENT ON COLUMN "public"."accounts"."category_id" IS 'Expense category for money moved INTO this account (e.g. Investments for an investment account). Used by Monthly Budget movements -- see destination_category_for_account.';



CREATE TABLE IF NOT EXISTS "public"."transaction_allocations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "transaction_id" "uuid" NOT NULL,
    "source_type" "text" NOT NULL,
    "account_id" "uuid",
    "pot_id" "uuid",
    "amount" numeric(14,2) NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "original_source_type" "text",
    "original_account_id" "uuid",
    "original_pot_id" "uuid",
    CONSTRAINT "transaction_allocations_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "transaction_allocations_check" CHECK (((("source_type" = 'account'::"text") AND ("account_id" IS NOT NULL) AND ("pot_id" IS NULL)) OR (("source_type" = 'pot'::"text") AND ("pot_id" IS NOT NULL) AND ("account_id" IS NULL)))),
    CONSTRAINT "transaction_allocations_original_source_shape_check" CHECK (((("original_source_type" IS NULL) AND ("original_account_id" IS NULL) AND ("original_pot_id" IS NULL)) OR (("original_source_type" = 'account'::"text") AND ("original_account_id" IS NOT NULL) AND ("original_pot_id" IS NULL)) OR (("original_source_type" = 'pot'::"text") AND ("original_pot_id" IS NOT NULL) AND ("original_account_id" IS NULL)))),
    CONSTRAINT "transaction_allocations_original_source_type_check" CHECK (("original_source_type" = ANY (ARRAY['account'::"text", 'pot'::"text"]))),
    CONSTRAINT "transaction_allocations_sort_order_check" CHECK (("sort_order" >= 0)),
    CONSTRAINT "transaction_allocations_source_type_check" CHECK (("source_type" = ANY (ARRAY['account'::"text", 'pot'::"text"])))
);


ALTER TABLE "public"."transaction_allocations" OWNER TO "postgres";


COMMENT ON TABLE "public"."transaction_allocations" IS 'Funding-source breakdown for a split transaction. amount is the source of truth; percentage is always derived client-side (never stored). Requires transactions.is_split = true and >= 2 rows summing exactly to transactions.amount -- enforced by enforce_transaction_allocations_integrity below. The only intended write path is save_transaction_allocations().';



COMMENT ON COLUMN "public"."transaction_allocations"."original_source_type" IS 'Same idea as transactions.original_source_type, scoped to this one allocation row: which account/pot this specific funding slice came from before a replenishment reassigned it.';



CREATE OR REPLACE VIEW "public"."account_balances" WITH ("security_invoker"='true') AS
 WITH "direct" AS (
         SELECT "t"."account_id",
            "sum"(
                CASE
                    WHEN ("t"."type" = 'income'::"public"."transaction_type") THEN "t"."amount"
                    ELSE (- "t"."amount")
                END) AS "delta"
           FROM "public"."transactions" "t"
          WHERE ("t"."is_split" = false)
          GROUP BY "t"."account_id"
        ), "split" AS (
         SELECT "ta"."account_id",
            "sum"(
                CASE
                    WHEN ("t"."type" = 'income'::"public"."transaction_type") THEN "ta"."amount"
                    ELSE (- "ta"."amount")
                END) AS "delta"
           FROM ("public"."transaction_allocations" "ta"
             JOIN "public"."transactions" "t" ON (("t"."id" = "ta"."transaction_id")))
          WHERE ("ta"."account_id" IS NOT NULL)
          GROUP BY "ta"."account_id"
        )
 SELECT "a"."id",
    "a"."household_id",
    "a"."name",
    "a"."type",
    "a"."currency",
    "a"."initial_balance",
    (("a"."initial_balance" + COALESCE("direct"."delta", (0)::numeric)) + COALESCE("split"."delta", (0)::numeric)) AS "current_balance"
   FROM (("public"."accounts" "a"
     LEFT JOIN "direct" ON (("direct"."account_id" = "a"."id")))
     LEFT JOIN "split" ON (("split"."account_id" = "a"."id")));


ALTER VIEW "public"."account_balances" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."account_reconciliations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "account_id" "uuid" NOT NULL,
    "statement_date" "date" NOT NULL,
    "statement_balance" numeric(14,2) NOT NULL,
    "ledger_balance" numeric(14,2) NOT NULL,
    "difference" numeric(14,2) GENERATED ALWAYS AS (("statement_balance" - "ledger_balance")) STORED,
    "notes" "text",
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "statement_balance_enc" "bytea",
    "ledger_balance_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."account_reconciliations" OWNER TO "postgres";


COMMENT ON TABLE "public"."account_reconciliations" IS 'Immutable statement checkpoints. Difference records statement minus ledger balance without altering transaction history.';



CREATE TABLE IF NOT EXISTS "public"."account_valuations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "account_id" "uuid" NOT NULL,
    "as_of" "date" NOT NULL,
    "value" numeric(14,2) NOT NULL,
    "value_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "account_valuations_value_non_negative" CHECK (("value" >= (0)::numeric))
);


ALTER TABLE "public"."account_valuations" OWNER TO "postgres";


COMMENT ON TABLE "public"."account_valuations" IS 'Market value of an (investment) account on a given day, entered by a household member. Used with net money put in to show returns. Household-shared (RLS).';



COMMENT ON COLUMN "public"."account_valuations"."value_enc" IS 'Ciphertext of value, encrypted client-side with the household data key. NULL until this household completes the E2E migration. See docs/e2e-encryption-plan.md.';



CREATE TABLE IF NOT EXISTS "public"."ai_provider_circuit" (
    "provider" "text" NOT NULL,
    "consecutive_failures" integer DEFAULT 0 NOT NULL,
    "opened_until" timestamp with time zone,
    "last_failure_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "ai_provider_circuit_consecutive_failures_check" CHECK (("consecutive_failures" >= 0)),
    CONSTRAINT "ai_provider_circuit_provider_check" CHECK (("provider" = 'groq'::"text"))
);


ALTER TABLE "public"."ai_provider_circuit" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."ai_usage_daily" (
    "user_id" "uuid" NOT NULL,
    "day" "date" DEFAULT CURRENT_DATE NOT NULL,
    "requests" integer DEFAULT 0 NOT NULL,
    "input_tokens" integer DEFAULT 0 NOT NULL,
    "output_tokens" integer DEFAULT 0 NOT NULL,
    "reserved_tokens" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "ai_usage_daily_input_tokens_check" CHECK (("input_tokens" >= 0)),
    CONSTRAINT "ai_usage_daily_output_tokens_check" CHECK (("output_tokens" >= 0)),
    CONSTRAINT "ai_usage_daily_requests_check" CHECK (("requests" >= 0)),
    CONSTRAINT "ai_usage_daily_reserved_tokens_check" CHECK (("reserved_tokens" >= 0))
);


ALTER TABLE "public"."ai_usage_daily" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."app_notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid",
    "recipient_id" "uuid" NOT NULL,
    "type" "text" NOT NULL,
    "title" "text" NOT NULL,
    "body" "text" NOT NULL,
    "data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "source_key" "text",
    "read_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "push_dispatch_status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "push_dispatch_attempted_at" timestamp with time zone,
    "native_push_dispatched_at" timestamp with time zone,
    "web_push_dispatched_at" timestamp with time zone,
    "push_dispatched_at" timestamp with time zone,
    CONSTRAINT "app_notifications_push_dispatch_status_check" CHECK (("push_dispatch_status" = ANY (ARRAY['pending'::"text", 'processing'::"text", 'delivered'::"text"])))
);


ALTER TABLE "public"."app_notifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."app_releases" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "version" "text" NOT NULL,
    "build_number" "text" DEFAULT 'unknown'::"text" NOT NULL,
    "channel" "text" DEFAULT 'production'::"text" NOT NULL,
    "commit_sha" "text",
    "platform" "text" DEFAULT 'all'::"text" NOT NULL,
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "title" "text",
    "release_notes" "text",
    "is_active" boolean DEFAULT false NOT NULL,
    "released_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "app_releases_build_number_check" CHECK ((("char_length"("btrim"("build_number")) >= 1) AND ("char_length"("btrim"("build_number")) <= 64))),
    CONSTRAINT "app_releases_channel_check" CHECK (("channel" = ANY (ARRAY['development'::"text", 'preview'::"text", 'production'::"text"]))),
    CONSTRAINT "app_releases_check" CHECK ((("status" <> 'published'::"text") OR ("released_at" IS NOT NULL))),
    CONSTRAINT "app_releases_platform_check" CHECK (("platform" = ANY (ARRAY['all'::"text", 'android'::"text", 'ios'::"text", 'web'::"text"]))),
    CONSTRAINT "app_releases_release_notes_check" CHECK ((("release_notes" IS NULL) OR ("char_length"("release_notes") <= 20000))),
    CONSTRAINT "app_releases_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'published'::"text", 'withdrawn'::"text"]))),
    CONSTRAINT "app_releases_title_check" CHECK ((("title" IS NULL) OR (("char_length"("btrim"("title")) >= 1) AND ("char_length"("btrim"("title")) <= 160)))),
    CONSTRAINT "app_releases_version_check" CHECK ((("char_length"("btrim"("version")) >= 1) AND ("char_length"("btrim"("version")) <= 64)))
);


ALTER TABLE "public"."app_releases" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."attachments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "transaction_id" "uuid" NOT NULL,
    "storage_path" "text" NOT NULL,
    "file_name" "text" NOT NULL,
    "mime_type" "text" NOT NULL,
    "file_size" bigint NOT NULL,
    "uploaded_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "attachments_file_size_check" CHECK (("file_size" > 0))
);


ALTER TABLE "public"."attachments" OWNER TO "postgres";


COMMENT ON TABLE "public"."attachments" IS 'Attachment metadata is protected through transaction household membership. Storage objects are additionally restricted by bucket path policies.';



CREATE TABLE IF NOT EXISTS "public"."audit_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid",
    "profile_id" "uuid",
    "table_name" "text" NOT NULL,
    "record_id" "uuid" NOT NULL,
    "action" "text" NOT NULL,
    "old_data" "jsonb",
    "new_data" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "audit_logs_action_check" CHECK (("action" = ANY (ARRAY['INSERT'::"text", 'UPDATE'::"text", 'DELETE'::"text"])))
);


ALTER TABLE "public"."audit_logs" OWNER TO "postgres";


COMMENT ON TABLE "public"."audit_logs" IS 'Tracks changes made to financial records.';



CREATE TABLE IF NOT EXISTS "public"."budget_configs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."budget_configs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."budget_rule_allocations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "rule_id" "uuid" NOT NULL,
    "destination_account_id" "uuid" NOT NULL,
    "amount" numeric(14,2) DEFAULT 0 NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "category_id" "uuid",
    "amount_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    CONSTRAINT "budget_rule_allocations_amount_check" CHECK (("amount" >= (0)::numeric))
);


ALTER TABLE "public"."budget_rule_allocations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."budget_rules" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "budget_config_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "section" "public"."monthly_budget_section" NOT NULL,
    "source_account_id" "uuid" NOT NULL,
    "owner_member_id" "uuid",
    "amount" numeric(14,2) DEFAULT 0 NOT NULL,
    "frequency" "public"."recurring_frequency" DEFAULT 'monthly'::"public"."recurring_frequency" NOT NULL,
    "priority" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "active_months" smallint[] DEFAULT '{}'::smallint[] NOT NULL,
    "active_from_month" smallint,
    "active_to_month" smallint,
    "deleted_at" timestamp with time zone,
    "allocation_mode" "public"."budget_rule_allocation_mode" DEFAULT 'equal_split'::"public"."budget_rule_allocation_mode" NOT NULL,
    "amount_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    CONSTRAINT "budget_rules_active_from_month_check" CHECK ((("active_from_month" IS NULL) OR (("active_from_month" >= 1) AND ("active_from_month" <= 12)))),
    CONSTRAINT "budget_rules_active_to_month_check" CHECK ((("active_to_month" IS NULL) OR (("active_to_month" >= 1) AND ("active_to_month" <= 12)))),
    CONSTRAINT "budget_rules_amount_check" CHECK (("amount" >= (0)::numeric))
);


ALTER TABLE "public"."budget_rules" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."categories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "type" "public"."category_type" NOT NULL,
    "icon" "text",
    "color" "text",
    "parent_id" "uuid",
    "is_default" boolean DEFAULT false NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "is_archived" boolean DEFAULT false NOT NULL,
    "is_discretionary" boolean DEFAULT false NOT NULL
);


ALTER TABLE "public"."categories" OWNER TO "postgres";


COMMENT ON COLUMN "public"."categories"."is_discretionary" IS 'Household-set flag marking this category as discretionary/non-essential spending (used by spending breakdowns like the Wage Flow chart). Meaningful for expense-type categories; ignored for income/account categories.';



CREATE TABLE IF NOT EXISTS "public"."category_budgets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "category_id" "uuid" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "effective_month" "date" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "category_budgets_amount_check" CHECK (("amount" > (0)::numeric))
);


ALTER TABLE "public"."category_budgets" OWNER TO "postgres";


COMMENT ON TABLE "public"."category_budgets" IS 'Monthly spending limit for a category, effective-dated so changing a limit never rewrites an already-reported month. The active limit for a category in month Y is the row with the latest effective_month <= Y (see resolveActiveCategoryBudgets in category-budget-view-model.ts). "Amount spent" is computed separately, client-side, from transactions + planned_item_occurrences -- this table only stores the limit itself.';



COMMENT ON COLUMN "public"."category_budgets"."effective_month" IS 'First-of-month date this limit takes effect from (inclusive), applying to every later month until a newer row for the same category_id supersedes it. Rows are immutable in practice -- the app always inserts a new row to change a limit, never updates one.';



CREATE TABLE IF NOT EXISTS "public"."dashboard_network_configs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "profile_id" "uuid" NOT NULL,
    "account_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "investment_account_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "savings_account_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "pot_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."dashboard_network_configs" OWNER TO "postgres";


COMMENT ON TABLE "public"."dashboard_network_configs" IS 'Per-profile display preference: which accounts/pots appear as nodes in the Dashboard 3D accounts network. One row per profile.';



COMMENT ON COLUMN "public"."dashboard_network_configs"."account_ids" IS 'Every-day accounts (bank, cash, credit card) selected to appear in the network.';



COMMENT ON COLUMN "public"."dashboard_network_configs"."investment_account_ids" IS 'Investment/ppr accounts selected to appear in the network.';



COMMENT ON COLUMN "public"."dashboard_network_configs"."savings_account_ids" IS 'Savings accounts selected to appear in the network.';



COMMENT ON COLUMN "public"."dashboard_network_configs"."pot_ids" IS 'Saving pots selected to appear in the network.';



CREATE TABLE IF NOT EXISTS "public"."feedback_email_attempts" (
    "id" bigint NOT NULL,
    "outbox_id" "uuid" NOT NULL,
    "attempt_number" integer NOT NULL,
    "succeeded" boolean NOT NULL,
    "provider_message_id" "text",
    "error_code" "text",
    "error_message" "text",
    "provider_response" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "attempted_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "feedback_email_attempts_attempt_number_check" CHECK (("attempt_number" > 0)),
    CONSTRAINT "feedback_email_attempts_provider_response_check" CHECK (("jsonb_typeof"("provider_response") = 'object'::"text")),
    CONSTRAINT "feedback_email_attempts_provider_response_check1" CHECK (("octet_length"(("provider_response")::"text") <= 32768))
);


ALTER TABLE "public"."feedback_email_attempts" OWNER TO "postgres";


ALTER TABLE "public"."feedback_email_attempts" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."feedback_email_attempts_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."feedback_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "feedback_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "event_type" "text" NOT NULL,
    "from_value" "text",
    "to_value" "text",
    "metadata" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "visible_to_author" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "feedback_events_event_type_check" CHECK (("event_type" = ANY (ARRAY['submitted'::"text", 'author_updated'::"text", 'withdrawn'::"text", 'status_changed'::"text", 'admin_updated'::"text", 'reply_added'::"text", 'internal_note_added'::"text", 'attachment_added'::"text", 'attachment_removed'::"text", 'priority_changed'::"text", 'assigned'::"text", 'message_added'::"text", 'attachment_deleted'::"text"]))),
    CONSTRAINT "feedback_events_metadata_check" CHECK (("jsonb_typeof"("metadata") = 'object'::"text")),
    CONSTRAINT "feedback_events_metadata_check1" CHECK (("octet_length"(("metadata")::"text") <= 16384))
);


ALTER TABLE "public"."feedback_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."feedback_rate_limit_events" (
    "id" bigint NOT NULL,
    "actor_id" "uuid" NOT NULL,
    "action" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "feedback_rate_limit_events_action_check" CHECK ((("char_length"("action") >= 1) AND ("char_length"("action") <= 64)))
);


ALTER TABLE "public"."feedback_rate_limit_events" OWNER TO "postgres";


ALTER TABLE "public"."feedback_rate_limit_events" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."feedback_rate_limit_events_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."feedback_rpc_requests" (
    "actor_id" "uuid" NOT NULL,
    "operation" "text" NOT NULL,
    "idempotency_key" "text" NOT NULL,
    "response" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "feedback_rpc_requests_idempotency_key_check" CHECK ((("char_length"("idempotency_key") >= 8) AND ("char_length"("idempotency_key") <= 128))),
    CONSTRAINT "feedback_rpc_requests_operation_check" CHECK ((("char_length"("operation") >= 1) AND ("char_length"("operation") <= 64))),
    CONSTRAINT "feedback_rpc_requests_response_check" CHECK (("jsonb_typeof"("response") = 'object'::"text"))
);


ALTER TABLE "public"."feedback_rpc_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."household_encryption_status" (
    "household_id" "uuid" NOT NULL,
    "is_enabled" boolean DEFAULT false NOT NULL,
    "enabled_at" timestamp with time zone,
    "enabled_by" "uuid",
    "migration_status" "text" DEFAULT 'not_started'::"text" NOT NULL,
    "migration_progress" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "household_encryption_status_migration_status_check" CHECK (("migration_status" = ANY (ARRAY['not_started'::"text", 'in_progress'::"text", 'completed'::"text"])))
);


ALTER TABLE "public"."household_encryption_status" OWNER TO "postgres";


COMMENT ON TABLE "public"."household_encryption_status" IS 'One row per household. migration_progress is a per-table row-count/cursor map used by the client-side migration tool to resume after interruption — see docs/e2e-encryption-plan.md §5.';



CREATE TABLE IF NOT EXISTS "public"."household_invitations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "role" "public"."household_role" DEFAULT 'member'::"public"."household_role" NOT NULL,
    "token" "text" NOT NULL,
    "expires_at" timestamp with time zone,
    "accepted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."household_invitations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."household_key_wraps" (
    "household_id" "uuid" NOT NULL,
    "member_user_id" "uuid" NOT NULL,
    "wrapped_household_key" "bytea" NOT NULL,
    "wrapped_by_user_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."household_key_wraps" OWNER TO "postgres";


COMMENT ON TABLE "public"."household_key_wraps" IS 'Per-member wrap of a household''s data key (HDK). wrapped_by_user_id is an audit trail of which member performed the wrap (see docs/e2e-encryption-plan.md §2.2).';



CREATE TABLE IF NOT EXISTS "public"."household_members" (
    "household_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "role" "public"."household_role" NOT NULL,
    "status" "public"."household_member_status" NOT NULL,
    "joined_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."household_members" OWNER TO "postgres";


COMMENT ON TABLE "public"."household_members" IS 'Membership table. Policies intentionally allow household admins to manage members, while owner-only destructive actions stay enforced by RPCs.';



CREATE TABLE IF NOT EXISTS "public"."income_sources" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "notes" "text",
    "amount" numeric(14,2) NOT NULL,
    "category_id" "uuid",
    "destination_account_id" "uuid" NOT NULL,
    "owner_member_id" "uuid",
    "recurrence_type" "public"."recurring_expense_recurrence_type" DEFAULT 'monthly'::"public"."recurring_expense_recurrence_type" NOT NULL,
    "recurrence_months" smallint[] DEFAULT '{}'::smallint[] NOT NULL,
    "recurrence_interval_months" integer,
    "one_time_month" "date",
    "start_date" "date" NOT NULL,
    "end_date" "date",
    "is_paused" boolean DEFAULT false NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "income_sources_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "income_sources_end_date_after_start" CHECK ((("end_date" IS NULL) OR ("end_date" >= "start_date"))),
    CONSTRAINT "income_sources_recurrence_months_valid" CHECK (("recurrence_months" <@ ARRAY[(1)::smallint, (2)::smallint, (3)::smallint, (4)::smallint, (5)::smallint, (6)::smallint, (7)::smallint, (8)::smallint, (9)::smallint, (10)::smallint, (11)::smallint, (12)::smallint])),
    CONSTRAINT "income_sources_recurrence_shape" CHECK (((("recurrence_type" = 'monthly'::"public"."recurring_expense_recurrence_type") AND ("recurrence_months" = '{}'::smallint[]) AND ("recurrence_interval_months" IS NULL) AND ("one_time_month" IS NULL)) OR (("recurrence_type" = 'specific_months'::"public"."recurring_expense_recurrence_type") AND ("array_length"("recurrence_months", 1) > 0) AND ("recurrence_interval_months" IS NULL) AND ("one_time_month" IS NULL)) OR (("recurrence_type" = 'interval'::"public"."recurring_expense_recurrence_type") AND ("recurrence_interval_months" IS NOT NULL) AND ("recurrence_interval_months" > 0) AND ("recurrence_months" = '{}'::smallint[]) AND ("one_time_month" IS NULL)) OR (("recurrence_type" = 'one_time'::"public"."recurring_expense_recurrence_type") AND ("one_time_month" IS NOT NULL) AND ("recurrence_months" = '{}'::smallint[]) AND ("recurrence_interval_months" IS NULL))))
);


ALTER TABLE "public"."income_sources" OWNER TO "postgres";


COMMENT ON TABLE "public"."income_sources" IS 'Named, recurring or one-time income sources feeding the Monthly Budget overview (Salary, Meal Allowance, Rent Income, Bonus, ...). Planning data -- see monthly_income_inputs for what was actually credited when a month is confirmed.';



COMMENT ON COLUMN "public"."income_sources"."destination_account_id" IS 'Account this income is expected to be credited to.';



COMMENT ON COLUMN "public"."income_sources"."owner_member_id" IS 'Household member this income belongs to. Null means shared/household income, same convention as budget_rules.owner_member_id.';



COMMENT ON COLUMN "public"."income_sources"."one_time_month" IS 'First day of the single month this income happens, e.g. 2026-12-01. Only set when recurrence_type = one_time.';



CREATE TABLE IF NOT EXISTS "public"."invitation_email_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "requested_by" "uuid" NOT NULL,
    "recipient_email" "text" NOT NULL,
    "recipient_role" "public"."household_role" NOT NULL,
    "invite_link" "text" NOT NULL,
    "provider" "text" DEFAULT 'resend'::"text" NOT NULL,
    "provider_message_id" "text",
    "status" "text" NOT NULL,
    "error_message" "text",
    "sent_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "invitation_email_logs_status_check" CHECK (("status" = ANY (ARRAY['queued'::"text", 'sent'::"text", 'failed'::"text"])))
);


ALTER TABLE "public"."invitation_email_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."merchant_aliases" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "alias" "text" NOT NULL,
    "normalized_alias" "text" NOT NULL,
    "merchant_name" "text" NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "alias_enc" "bytea",
    "normalized_alias_enc" "bytea",
    "merchant_name_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    CONSTRAINT "merchant_aliases_alias_check" CHECK ((("length"("btrim"("alias")) >= 1) AND ("length"("btrim"("alias")) <= 240))),
    CONSTRAINT "merchant_aliases_merchant_name_check" CHECK ((("length"("btrim"("merchant_name")) >= 1) AND ("length"("btrim"("merchant_name")) <= 160))),
    CONSTRAINT "merchant_aliases_normalized_alias_check" CHECK ((("length"("btrim"("normalized_alias")) >= 1) AND ("length"("btrim"("normalized_alias")) <= 240)))
);


ALTER TABLE "public"."merchant_aliases" OWNER TO "postgres";


COMMENT ON TABLE "public"."merchant_aliases" IS 'Household-specific mappings from bank descriptions to canonical merchants.';



CREATE TABLE IF NOT EXISTS "public"."transaction_reimbursements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "transaction_id" "uuid" NOT NULL,
    "payer_name" "text" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "amount_enc" "text",
    "enc_version" integer DEFAULT 0 NOT NULL,
    "note" "text",
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "source_type" "text",
    "account_id" "uuid",
    "pot_id" "uuid",
    "received_on" "date" DEFAULT CURRENT_DATE NOT NULL,
    CONSTRAINT "transaction_reimbursements_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "transaction_reimbursements_payer_name_check" CHECK (("length"("btrim"("payer_name")) > 0)),
    CONSTRAINT "transaction_reimbursements_source_target_check" CHECK (((("source_type" IS NULL) AND ("account_id" IS NULL) AND ("pot_id" IS NULL)) OR (("source_type" = 'account'::"text") AND ("account_id" IS NOT NULL) AND ("pot_id" IS NULL)) OR (("source_type" = 'pot'::"text") AND ("pot_id" IS NOT NULL) AND ("account_id" IS NULL)))),
    CONSTRAINT "transaction_reimbursements_source_type_check" CHECK (("source_type" = ANY (ARRAY['account'::"text", 'pot'::"text"])))
);


ALTER TABLE "public"."transaction_reimbursements" OWNER TO "postgres";


COMMENT ON TABLE "public"."transaction_reimbursements" IS 'Money a third party paid back toward one expense transaction. Sum(amount) for a transaction can exceed the transaction''s own amount (the payer covered more than the expense cost); the resulting effective amount then goes negative -- see transaction_effective_amounts.';



COMMENT ON COLUMN "public"."transaction_reimbursements"."amount_enc" IS 'Reserved for the in-progress E2E-encryption migration (docs/e2e-encryption-plan.md). Unused today, mirrors the amount_enc/enc_version shape already present on every other money column in this schema.';



COMMENT ON COLUMN "public"."transaction_reimbursements"."source_type" IS 'Which of the household''s own accounts/pots this reimbursement''s money landed in. Null on a legacy payer-name-only row.';



COMMENT ON COLUMN "public"."transaction_reimbursements"."account_id" IS 'Set when source_type = ''account''. The account the reimbursement was deposited into.';



COMMENT ON COLUMN "public"."transaction_reimbursements"."pot_id" IS 'Set when source_type = ''pot''. The saving pot the reimbursement was deposited into.';



COMMENT ON COLUMN "public"."transaction_reimbursements"."received_on" IS 'Date the repayment was received. Dates the linked income transaction (account reimbursements). Backfilled from the expense date for rows created before this column existed.';



CREATE OR REPLACE VIEW "public"."transaction_effective_amounts" WITH ("security_invoker"='true') AS
 SELECT "t"."id" AS "transaction_id",
    "t"."household_id",
    "t"."amount" AS "original_amount",
    COALESCE("r"."reimbursed_total", (0)::numeric) AS "reimbursed_total",
        CASE
            WHEN ("t"."reimbursement_id" IS NOT NULL) THEN (0)::numeric
            WHEN ("t"."type" = 'expense'::"public"."transaction_type") THEN ("t"."amount" - COALESCE("r"."reimbursed_total", (0)::numeric))
            ELSE "t"."amount"
        END AS "effective_amount",
    ("t"."reimbursement_id" IS NOT NULL) AS "is_reimbursement_income"
   FROM ("public"."transactions" "t"
     LEFT JOIN ( SELECT "transaction_reimbursements"."transaction_id",
            "sum"("transaction_reimbursements"."amount") AS "reimbursed_total"
           FROM "public"."transaction_reimbursements"
          GROUP BY "transaction_reimbursements"."transaction_id") "r" ON (("r"."transaction_id" = "t"."id")));


ALTER VIEW "public"."transaction_effective_amounts" OWNER TO "postgres";


COMMENT ON VIEW "public"."transaction_effective_amounts" IS 'One row per transaction. effective_amount = amount minus reimbursements for expenses (can go negative when reimbursed more than spent); unchanged for income. Feeds monthly_summary and monthly_category_spending so reimbursed/over-reimbursed expenses net correctly into monthly totals.';



CREATE OR REPLACE VIEW "public"."monthly_category_spending" WITH ("security_invoker"='true') AS
 SELECT "t"."household_id",
    "t"."category_id",
    ("date_trunc"('month'::"text", "t"."transaction_date"))::"date" AS "month",
    "sum"("tea"."effective_amount") AS "total"
   FROM ("public"."transactions" "t"
     JOIN "public"."transaction_effective_amounts" "tea" ON (("tea"."transaction_id" = "t"."id")))
  WHERE ("t"."type" = 'expense'::"public"."transaction_type")
  GROUP BY "t"."household_id", "t"."category_id", ("date_trunc"('month'::"text", "t"."transaction_date"));


ALTER VIEW "public"."monthly_category_spending" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."monthly_income_inputs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "monthly_budget_run_id" "uuid" NOT NULL,
    "member_id" "uuid",
    "cash_account_id" "uuid" NOT NULL,
    "amount" numeric(14,2) DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "available_month" "date" NOT NULL,
    "amount_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    "income_source_id" "uuid",
    "name" "text",
    "category_id" "uuid",
    CONSTRAINT "monthly_income_inputs_amount_check" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "monthly_income_inputs_available_month_first_day" CHECK (("available_month" = ("date_trunc"('month'::"text", ("available_month")::timestamp with time zone))::"date"))
);


ALTER TABLE "public"."monthly_income_inputs" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."monthly_summary" WITH ("security_invoker"='true') AS
 SELECT "t"."household_id",
    ("date_trunc"('month'::"text", "t"."transaction_date"))::"date" AS "month",
    "sum"(
        CASE
            WHEN ("t"."type" = 'income'::"public"."transaction_type") THEN "tea"."effective_amount"
            ELSE (0)::numeric
        END) AS "income",
    "sum"(
        CASE
            WHEN ("t"."type" = 'expense'::"public"."transaction_type") THEN "tea"."effective_amount"
            ELSE (0)::numeric
        END) AS "expenses",
    "sum"(
        CASE
            WHEN ("t"."type" = 'income'::"public"."transaction_type") THEN "tea"."effective_amount"
            ELSE (- "tea"."effective_amount")
        END) AS "balance"
   FROM ("public"."transactions" "t"
     JOIN "public"."transaction_effective_amounts" "tea" ON (("tea"."transaction_id" = "t"."id")))
  GROUP BY "t"."household_id", ("date_trunc"('month'::"text", "t"."transaction_date"));


ALTER VIEW "public"."monthly_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."notes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "owner_profile_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "title" "text" DEFAULT ''::"text" NOT NULL,
    "content" "text" DEFAULT ''::"text" NOT NULL,
    "version" integer DEFAULT 1 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "notes_content_length" CHECK (("char_length"("content") <= 100000)),
    CONSTRAINT "notes_title_length" CHECK (("char_length"("title") <= 200))
);


ALTER TABLE "public"."notes" OWNER TO "postgres";


COMMENT ON TABLE "public"."notes" IS 'Personal notes (Notes screen). Private to owner_profile_id within household_id -- other household members cannot read or change them (see the RLS policies). version is bumped on every update for optimistic concurrency: the app updates with "where version = <seen>" so a stale save never overwrites newer text.';



COMMENT ON COLUMN "public"."notes"."version" IS 'Starts at 1, incremented by notes_before_write on every update. Used as the optimistic-concurrency token for autosave.';



CREATE TABLE IF NOT EXISTS "public"."notification_account_mappings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "profile_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "package_name" "text" NOT NULL,
    "account_ref" "text" DEFAULT ''::"text" NOT NULL,
    "account_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "notification_account_mappings_account_ref" CHECK ((("account_ref" = ''::"text") OR ("account_ref" ~ '^[0-9]{4}$'::"text"))),
    CONSTRAINT "notification_account_mappings_package_length" CHECK ((("char_length"("package_name") >= 1) AND ("char_length"("package_name") <= 255)))
);


ALTER TABLE "public"."notification_account_mappings" OWNER TO "postgres";


COMMENT ON TABLE "public"."notification_account_mappings" IS 'Automatic tracking (bank notification capture): bank app package (+ last 4 account digits, or '''' for the whole app) -> account, per person and household. Private to profile_id; account must be shared or owned by profile_id and not archived (RLS).';



CREATE TABLE IF NOT EXISTS "public"."planned_item_destinations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "planned_item_id" "uuid" NOT NULL,
    "destination_account_id" "uuid" NOT NULL,
    "amount" numeric(14,2),
    "amount_enc" "bytea",
    "percent" numeric(5,2),
    "category_id" "uuid",
    "sort_order" smallint DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "enc_version" smallint DEFAULT 0 NOT NULL,
    CONSTRAINT "planned_item_destinations_percent_check" CHECK ((("percent" > (0)::numeric) AND ("percent" <= (100)::numeric)))
);


ALTER TABLE "public"."planned_item_destinations" OWNER TO "postgres";


COMMENT ON TABLE "public"."planned_item_destinations" IS 'Template-level fan-out of a planned_items row across destination accounts. amount is populated only when the parent''s allocation_mode = custom_amount; percent only when custom_percent. equal_split/single destinations carry neither -- there is nothing stored to sum at the template level for those modes.';



COMMENT ON COLUMN "public"."planned_item_destinations"."enc_version" IS 'Shared per-row E2E encryption marker for amount_enc, same convention as planned_items.enc_version.';



CREATE TABLE IF NOT EXISTS "public"."planned_item_matches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "occurrence_id" "uuid" NOT NULL,
    "transaction_id" "uuid" NOT NULL,
    "matched_by" "uuid",
    "matched_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."planned_item_matches" OWNER TO "postgres";


COMMENT ON TABLE "public"."planned_item_matches" IS 'Reconciliation link between an estimate planned_item_occurrence and the real transaction that settled it. transaction_id is unique (added in architecture review) so one real transaction can never be matched to more than one occurrence.';



CREATE TABLE IF NOT EXISTS "public"."planned_item_occurrence_destinations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "occurrence_id" "uuid" NOT NULL,
    "planned_item_destination_id" "uuid",
    "destination_account_id" "uuid" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "amount_enc" "bytea",
    "category_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "enc_version" smallint DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."planned_item_occurrence_destinations" OWNER TO "postgres";


COMMENT ON TABLE "public"."planned_item_occurrence_destinations" IS 'Resolved (always-concrete) per-account split for one occurrence, this month. No generated_transaction_id column by design -- transaction lineage lives on transactions.planned_item_occurrence_destination_id / transactions.planned_item_occurrence_id instead.';



CREATE TABLE IF NOT EXISTS "public"."planned_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "name_enc" "bytea",
    "direction" "public"."planned_item_direction" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "amount_enc" "bytea",
    "source_account_id" "uuid",
    "category_id" "uuid" NOT NULL,
    "owner_member_id" "uuid",
    "is_estimate" boolean DEFAULT false NOT NULL,
    "allocation_mode" "public"."planned_item_allocation_mode" DEFAULT 'single'::"public"."planned_item_allocation_mode" NOT NULL,
    "recurrence_type" "public"."planned_item_recurrence_type" DEFAULT 'monthly'::"public"."planned_item_recurrence_type" NOT NULL,
    "recurrence_months" smallint[],
    "recurrence_interval_months" smallint,
    "one_time_month" "date",
    "start_month" "date",
    "end_month" "date",
    "is_active" boolean DEFAULT true NOT NULL,
    "definition_version" integer DEFAULT 1 NOT NULL,
    "notes" "text",
    "notes_enc" "bytea",
    "deleted_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "enc_version" smallint DEFAULT 0 NOT NULL,
    CONSTRAINT "planned_items_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "planned_items_recurrence_months_valid" CHECK ((("recurrence_months" IS NULL) OR ("recurrence_months" <@ ARRAY[(1)::smallint, (2)::smallint, (3)::smallint, (4)::smallint, (5)::smallint, (6)::smallint, (7)::smallint, (8)::smallint, (9)::smallint, (10)::smallint, (11)::smallint, (12)::smallint]))),
    CONSTRAINT "planned_items_recurrence_shape" CHECK (((("recurrence_type" = 'monthly'::"public"."planned_item_recurrence_type") AND (COALESCE("recurrence_months", '{}'::smallint[]) = '{}'::smallint[]) AND ("recurrence_interval_months" IS NULL) AND ("one_time_month" IS NULL)) OR (("recurrence_type" = 'specific_months'::"public"."planned_item_recurrence_type") AND ("recurrence_months" IS NOT NULL) AND ("array_length"("recurrence_months", 1) > 0) AND ("recurrence_interval_months" IS NULL) AND ("one_time_month" IS NULL)) OR (("recurrence_type" = 'interval'::"public"."planned_item_recurrence_type") AND ("recurrence_interval_months" IS NOT NULL) AND ("recurrence_interval_months" > 0) AND (COALESCE("recurrence_months", '{}'::smallint[]) = '{}'::smallint[]) AND ("one_time_month" IS NULL)) OR (("recurrence_type" = 'one_time'::"public"."planned_item_recurrence_type") AND ("one_time_month" IS NOT NULL) AND (COALESCE("recurrence_months", '{}'::smallint[]) = '{}'::smallint[]) AND ("recurrence_interval_months" IS NULL)))),
    CONSTRAINT "planned_items_source_account_by_direction" CHECK (((("direction" = 'outflow'::"public"."planned_item_direction") AND ("source_account_id" IS NOT NULL)) OR (("direction" = 'inflow'::"public"."planned_item_direction") AND ("source_account_id" IS NULL))))
);


ALTER TABLE "public"."planned_items" OWNER TO "postgres";


COMMENT ON TABLE "public"."planned_items" IS 'Definition of a planned, recurring or one-time expense/income for the Monthly Budget rebuild (Phase 2). Ground-up replacement for budget_rules/income_sources/recurring_transactions in this domain -- those tables are migrated away from in a later phase, not this one.';



COMMENT ON COLUMN "public"."planned_items"."category_id" IS 'Mandatory by design (Phase 2 architecture review) -- every planned item must be categorized, unlike the optional category on income_sources/budget_rule_allocations.';



COMMENT ON COLUMN "public"."planned_items"."definition_version" IS 'Bumped whenever a change to this row (amount, source_account_id, category_id, allocation_mode) or to its destinations would invalidate the snapshot already captured on existing planned_item_occurrences. See planned_item_occurrences.source_definition_version.';



COMMENT ON COLUMN "public"."planned_items"."enc_version" IS 'Shared per-row E2E encryption marker for this table''s *_enc columns (name_enc, amount_enc, notes_enc), same convention as budget_rules.enc_version / transactions.enc_version (see 20260814120000_e2e_encryption_foundation.sql). 0 = plaintext only / not yet migrated, 1 = ciphertext populated.';



COMMENT ON CONSTRAINT "planned_items_recurrence_shape" ON "public"."planned_items" IS 'Mirrors income_sources_recurrence_shape (20260901001000_income_sources.sql) for the same four recurrence_type branches, adapted to be null-safe since planned_items.recurrence_months is nullable (income_sources.recurrence_months is NOT NULL DEFAULT ''{}''), unlike income_sources.';



CREATE TABLE IF NOT EXISTS "public"."platform_admins" (
    "user_id" "uuid" NOT NULL,
    "role" "text" DEFAULT 'support'::"text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "platform_admins_role_check" CHECK (("role" = ANY (ARRAY['support'::"text", 'admin'::"text", 'super_admin'::"text"])))
);


ALTER TABLE "public"."platform_admins" OWNER TO "postgres";


COMMENT ON TABLE "public"."platform_admins" IS 'Platform-wide support administrators. Membership is managed only by service_role/database operators.';



CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "full_name" "text",
    "avatar_url" "text",
    "preferred_currency" "text" DEFAULT 'EUR'::"text" NOT NULL,
    "locale" "text" DEFAULT 'en'::"text" NOT NULL,
    "timezone" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "default_household_id" "uuid",
    "onboarding_guides" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "theme" "text" DEFAULT 'dark'::"text" NOT NULL,
    CONSTRAINT "profiles_onboarding_guides_is_object" CHECK (("jsonb_typeof"("onboarding_guides") = 'object'::"text")),
    CONSTRAINT "profiles_theme_is_valid" CHECK (("theme" = ANY (ARRAY['light'::"text", 'dark'::"text", 'blue'::"text", 'ultra'::"text", 'system'::"text"])))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


COMMENT ON TABLE "public"."profiles" IS 'User profiles linked to auth.users.';



COMMENT ON COLUMN "public"."profiles"."preferred_currency" IS 'ISO 4217 currency code (EUR, USD, GBP...)';



COMMENT ON COLUMN "public"."profiles"."locale" IS 'Preferred locale (en, pt-PT, es...)';



COMMENT ON COLUMN "public"."profiles"."timezone" IS 'IANA timezone (Europe/Lisbon, Europe/Madrid...)';



COMMENT ON COLUMN "public"."profiles"."onboarding_guides" IS 'Map of onboarding guide keys to the latest completed guide version for the profile.';



COMMENT ON COLUMN "public"."profiles"."theme" IS 'Preferred UI theme (light, dark, blue, ultra, system).';



CREATE TABLE IF NOT EXISTS "public"."push_devices" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "expo_push_token" "text" NOT NULL,
    "platform" "text" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "push_devices_platform_check" CHECK (("platform" = ANY (ARRAY['android'::"text", 'ios'::"text"])))
);


ALTER TABLE "public"."push_devices" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."recurring_expense_matches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "recurring_expense_id" "uuid" NOT NULL,
    "occurrence_month" "date" NOT NULL,
    "transaction_id" "uuid" NOT NULL,
    "matched_by" "uuid",
    "matched_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."recurring_expense_matches" OWNER TO "postgres";


COMMENT ON TABLE "public"."recurring_expense_matches" IS 'Manual link from a planned recurring-expense occurrence to the real transaction that fulfilled it, so the forecast and the actual expense are not both shown as outstanding.';



COMMENT ON COLUMN "public"."recurring_expense_matches"."occurrence_month" IS 'First day of the calendar month this occurrence belongs to (e.g. 2026-03-01), not the transaction date itself.';



CREATE TABLE IF NOT EXISTS "public"."recurring_expenses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "notes" "text",
    "amount" numeric(14,2) NOT NULL,
    "category_id" "uuid",
    "account_id" "uuid" NOT NULL,
    "recurrence_type" "public"."recurring_expense_recurrence_type" DEFAULT 'monthly'::"public"."recurring_expense_recurrence_type" NOT NULL,
    "recurrence_months" smallint[] DEFAULT '{}'::smallint[] NOT NULL,
    "recurrence_interval_months" integer,
    "start_date" "date" NOT NULL,
    "end_date" "date",
    "is_paused" boolean DEFAULT false NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "recurring_expenses_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "recurring_expenses_end_date_after_start" CHECK ((("end_date" IS NULL) OR ("end_date" >= "start_date"))),
    CONSTRAINT "recurring_expenses_recurrence_months_valid" CHECK (("recurrence_months" <@ ARRAY[(1)::smallint, (2)::smallint, (3)::smallint, (4)::smallint, (5)::smallint, (6)::smallint, (7)::smallint, (8)::smallint, (9)::smallint, (10)::smallint, (11)::smallint, (12)::smallint])),
    CONSTRAINT "recurring_expenses_recurrence_shape" CHECK (((("recurrence_type" = 'monthly'::"public"."recurring_expense_recurrence_type") AND ("recurrence_months" = '{}'::smallint[]) AND ("recurrence_interval_months" IS NULL)) OR (("recurrence_type" = 'specific_months'::"public"."recurring_expense_recurrence_type") AND ("array_length"("recurrence_months", 1) > 0) AND ("recurrence_interval_months" IS NULL)) OR (("recurrence_type" = 'interval'::"public"."recurring_expense_recurrence_type") AND ("recurrence_interval_months" IS NOT NULL) AND ("recurrence_interval_months" > 0) AND ("recurrence_months" = '{}'::smallint[]))))
);


ALTER TABLE "public"."recurring_expenses" OWNER TO "postgres";


COMMENT ON TABLE "public"."recurring_expenses" IS 'Forecast-only recurring/planned expenses shown in the Monthly Budget overview. Never auto-generates real transactions; see recurring_expense_matches for linking an actual transaction to an occurrence once it happens.';



COMMENT ON COLUMN "public"."recurring_expenses"."account_id" IS 'Account the expense is normally expected to be paid from. Informational for forecasting only -- no money is moved automatically.';



COMMENT ON COLUMN "public"."recurring_expenses"."recurrence_months" IS 'Calendar months (1-12) this rule is due in, e.g. {3,6,9,12}. Only set when recurrence_type = specific_months.';



COMMENT ON COLUMN "public"."recurring_expenses"."recurrence_interval_months" IS 'Recurs every N months starting from start_date''s month, e.g. 2 = every other month. Only set when recurrence_type = interval.';



CREATE TABLE IF NOT EXISTS "public"."recurring_run_executions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "recurring_transaction_id" "uuid" NOT NULL,
    "scheduled_for" "date" NOT NULL,
    "status" "public"."recurring_execution_status" DEFAULT 'pending'::"public"."recurring_execution_status" NOT NULL,
    "skip_reason" "text",
    "error_message" "text",
    "transaction_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "finished_at" timestamp with time zone,
    "attempted_at" timestamp with time zone,
    "completed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "recurring_run_executions_status_details_check" CHECK (((("status" = 'skipped'::"public"."recurring_execution_status") AND ("skip_reason" IS NOT NULL)) OR (("status" = 'failed'::"public"."recurring_execution_status") AND ("error_message" IS NOT NULL)) OR (("status" = ANY (ARRAY['pending'::"public"."recurring_execution_status", 'completed'::"public"."recurring_execution_status"])) AND ("skip_reason" IS NULL) AND ("error_message" IS NULL))))
);


ALTER TABLE "public"."recurring_run_executions" OWNER TO "postgres";


COMMENT ON TABLE "public"."recurring_run_executions" IS 'Idempotent audit records for every scheduled recurring-rule occurrence.';



CREATE TABLE IF NOT EXISTS "public"."recurring_transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "account_id" "uuid" NOT NULL,
    "category_id" "uuid",
    "title" "text" NOT NULL,
    "notes" "text",
    "amount" numeric(14,2) NOT NULL,
    "type" "public"."transaction_type" NOT NULL,
    "frequency" "public"."recurring_frequency" NOT NULL,
    "next_run" "date" NOT NULL,
    "last_run" "date",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "pot_id" "uuid",
    "excluded_months" smallint[] DEFAULT '{}'::smallint[] NOT NULL,
    "rule_kind" "public"."recurring_rule_kind" DEFAULT 'transaction'::"public"."recurring_rule_kind" NOT NULL,
    "destination_account_id" "uuid",
    "destination_pot_id" "uuid",
    "expense_kind" "public"."recurring_expense_kind",
    "title_enc" "bytea",
    "notes_enc" "bytea",
    "amount_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    "end_condition" "public"."recurring_end_condition" DEFAULT 'never'::"public"."recurring_end_condition" NOT NULL,
    "end_after_occurrences" integer,
    "end_date" "date",
    "occurrences_count" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "recurring_transactions_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "recurring_transactions_destination_shape_check" CHECK (((("rule_kind" = 'transaction'::"public"."recurring_rule_kind") AND ("destination_account_id" IS NULL) AND ("destination_pot_id" IS NULL)) OR (("rule_kind" = 'transfer'::"public"."recurring_rule_kind") AND ("num_nonnulls"("destination_account_id", "destination_pot_id") = 1)))),
    CONSTRAINT "recurring_transactions_direct_destination_differs_check" CHECK ((("destination_account_id" IS NULL) OR ("destination_account_id" <> "account_id"))),
    CONSTRAINT "recurring_transactions_end_condition_shape" CHECK (((("end_condition" = 'never'::"public"."recurring_end_condition") AND ("end_after_occurrences" IS NULL) AND ("end_date" IS NULL)) OR (("end_condition" = 'count'::"public"."recurring_end_condition") AND ("end_after_occurrences" IS NOT NULL) AND ("end_after_occurrences" > 0) AND ("end_date" IS NULL)) OR (("end_condition" = 'date'::"public"."recurring_end_condition") AND ("end_date" IS NOT NULL) AND ("end_after_occurrences" IS NULL)))),
    CONSTRAINT "recurring_transactions_expense_kind_shape_check" CHECK ((("expense_kind" IS NULL) OR (("rule_kind" = 'transaction'::"public"."recurring_rule_kind") AND ("type" = 'expense'::"public"."transaction_type")))),
    CONSTRAINT "recurring_transactions_occurrences_count_non_negative" CHECK (("occurrences_count" >= 0))
);


ALTER TABLE "public"."recurring_transactions" OWNER TO "postgres";


COMMENT ON TABLE "public"."recurring_transactions" IS 'Templates used to automatically generate recurring transactions.';



COMMENT ON COLUMN "public"."recurring_transactions"."pot_id" IS 'Legacy optional saving-pot association for recurring income/expense rules. New recurring transfers use destination_pot_id.';



COMMENT ON COLUMN "public"."recurring_transactions"."destination_account_id" IS 'Transfer destination account. Required for transfer rules unless destination_pot_id is set.';



COMMENT ON COLUMN "public"."recurring_transactions"."destination_pot_id" IS 'Transfer destination saving pot. Required for transfer rules unless destination_account_id is set.';



COMMENT ON COLUMN "public"."recurring_transactions"."expense_kind" IS 'Explicit recurring expense classification. Null for income and transfers; existing unclassified expenses are other.';



COMMENT ON COLUMN "public"."recurring_transactions"."end_condition" IS 'How this rule stops generating movements: never, after a fixed occurrence count, or on/after a fixed date.';



COMMENT ON COLUMN "public"."recurring_transactions"."end_after_occurrences" IS 'Total number of occurrences this rule should generate before deactivating. Only set when end_condition = ''count''.';



COMMENT ON COLUMN "public"."recurring_transactions"."end_date" IS 'Last date this rule may generate an occurrence for. Only set when end_condition = ''date''. A next_run past this date deactivates the rule instead of generating.';



COMMENT ON COLUMN "public"."recurring_transactions"."occurrences_count" IS 'Number of movements generated by this rule so far. Incremented by execute_due_recurring_movements; never decremented, including on edit.';



CREATE TABLE IF NOT EXISTS "public"."replenishment_allocations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "inbound_leg_id" "uuid" NOT NULL,
    "expense_id" "uuid" NOT NULL,
    "expense_account_id" "uuid" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "replenishment_allocations_amount_check" CHECK (("amount" > (0)::numeric))
);


ALTER TABLE "public"."replenishment_allocations" OWNER TO "postgres";


COMMENT ON TABLE "public"."replenishment_allocations" IS 'Which incoming transfer leg (inbound_leg_id, the income leg) repays how much of which expense part (expense_id on expense_account_id). Annotation only: never changes balances. Written only by save_replenishment_links.';



CREATE TABLE IF NOT EXISTS "public"."saving_pot_accounts" (
    "pot_id" "uuid" NOT NULL,
    "account_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."saving_pot_accounts" OWNER TO "postgres";


COMMENT ON TABLE "public"."saving_pot_accounts" IS 'Explicit accounts used to calculate each saving pot goal. Every account can belong to at most one saving pot.';



CREATE TABLE IF NOT EXISTS "public"."saving_pots" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "target_amount" numeric(14,2),
    "color" "text",
    "icon" "text",
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "target_amount_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    "category_id" "uuid"
);


ALTER TABLE "public"."saving_pots" OWNER TO "postgres";


COMMENT ON TABLE "public"."saving_pots" IS 'Household saving pots for goal-based savings and spending tracking.';



COMMENT ON COLUMN "public"."saving_pots"."category_id" IS 'Expense category for money moved INTO this pot (by default the pot''s own subcategory under Savings & Investments). Takes precedence over the backing account''s category -- see destination_category_for_account.';



CREATE OR REPLACE VIEW "public"."saving_pot_balances" WITH ("security_invoker"='true') AS
 WITH "selected_account_counts" AS (
         SELECT "saving_pot_accounts"."pot_id",
            ("count"(*))::integer AS "selected_account_count"
           FROM "public"."saving_pot_accounts"
          GROUP BY "saving_pot_accounts"."pot_id"
        ), "account_totals" AS (
         SELECT "spa"."pot_id",
            COALESCE("sum"(
                CASE
                    WHEN ("ab"."current_balance" > (0)::numeric) THEN "ab"."current_balance"
                    ELSE (0)::numeric
                END), (0)::numeric) AS "saved",
            COALESCE("sum"(
                CASE
                    WHEN ("ab"."current_balance" < (0)::numeric) THEN "abs"("ab"."current_balance")
                    ELSE (0)::numeric
                END), (0)::numeric) AS "spent",
            COALESCE("sum"("ab"."current_balance"), (0)::numeric) AS "balance"
           FROM ("public"."saving_pot_accounts" "spa"
             JOIN "public"."account_balances" "ab" ON (("ab"."id" = "spa"."account_id")))
          GROUP BY "spa"."pot_id"
        ), "allocation_totals" AS (
         SELECT "ta"."pot_id",
            COALESCE("sum"(
                CASE
                    WHEN ("t"."type" = 'income'::"public"."transaction_type") THEN "ta"."amount"
                    ELSE (0)::numeric
                END), (0)::numeric) AS "saved",
            COALESCE("sum"(
                CASE
                    WHEN ("t"."type" = 'expense'::"public"."transaction_type") THEN "ta"."amount"
                    ELSE (0)::numeric
                END), (0)::numeric) AS "spent",
            COALESCE("sum"(
                CASE
                    WHEN ("t"."type" = 'income'::"public"."transaction_type") THEN "ta"."amount"
                    ELSE (- "ta"."amount")
                END), (0)::numeric) AS "balance"
           FROM ("public"."transaction_allocations" "ta"
             JOIN "public"."transactions" "t" ON (("t"."id" = "ta"."transaction_id")))
          WHERE ("ta"."pot_id" IS NOT NULL)
          GROUP BY "ta"."pot_id"
        ), "reimbursement_totals" AS (
         SELECT "r"."pot_id",
            COALESCE("sum"("r"."amount"), (0)::numeric) AS "saved"
           FROM "public"."transaction_reimbursements" "r"
          WHERE (("r"."source_type" = 'pot'::"text") AND ("r"."pot_id" IS NOT NULL))
          GROUP BY "r"."pot_id"
        )
 SELECT "sp"."id",
    "sp"."household_id",
    "sp"."name",
    "sp"."target_amount",
    "sp"."color",
    "sp"."icon",
    ((COALESCE("acct"."saved", (0)::numeric) + COALESCE("alloc"."saved", (0)::numeric)) + COALESCE("reimb"."saved", (0)::numeric)) AS "saved",
    (COALESCE("acct"."spent", (0)::numeric) + COALESCE("alloc"."spent", (0)::numeric)) AS "spent",
    ((COALESCE("acct"."balance", (0)::numeric) + COALESCE("alloc"."balance", (0)::numeric)) + COALESCE("reimb"."saved", (0)::numeric)) AS "balance",
    COALESCE("sac"."selected_account_count", 0) AS "selected_account_count"
   FROM (((("public"."saving_pots" "sp"
     LEFT JOIN "selected_account_counts" "sac" ON (("sac"."pot_id" = "sp"."id")))
     LEFT JOIN "account_totals" "acct" ON (("acct"."pot_id" = "sp"."id")))
     LEFT JOIN "allocation_totals" "alloc" ON (("alloc"."pot_id" = "sp"."id")))
     LEFT JOIN "reimbursement_totals" "reimb" ON (("reimb"."pot_id" = "sp"."id")));


ALTER VIEW "public"."saving_pot_balances" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."transaction_candidates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "capture_id" "text" NOT NULL,
    "source" "text" DEFAULT 'android_notification'::"text" NOT NULL,
    "parser_id" "text" NOT NULL,
    "parser_version" integer NOT NULL,
    "package_name" "text" NOT NULL,
    "account_ref" "text" DEFAULT ''::"text" NOT NULL,
    "account_id" "uuid",
    "kind" "text",
    "generic_title" boolean DEFAULT false NOT NULL,
    "type" "public"."transaction_type" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "currency" "text" NOT NULL,
    "title" "text" NOT NULL,
    "occurred_on" "date" NOT NULL,
    "posted_at" timestamp with time zone NOT NULL,
    "category_id" "uuid",
    "category_cleared" boolean DEFAULT false NOT NULL,
    "tag_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "import_batch_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "transaction_candidates_account_ref" CHECK ((("account_ref" = ''::"text") OR ("account_ref" ~ '^[0-9]{4}$'::"text"))),
    CONSTRAINT "transaction_candidates_amount" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "transaction_candidates_capture_id_length" CHECK ((("char_length"("capture_id") >= 1) AND ("char_length"("capture_id") <= 512))),
    CONSTRAINT "transaction_candidates_currency" CHECK (("currency" ~ '^[A-Z]{3}$'::"text")),
    CONSTRAINT "transaction_candidates_kind" CHECK ((("kind" IS NULL) OR ("kind" = 'withdrawal'::"text"))),
    CONSTRAINT "transaction_candidates_package_length" CHECK ((("char_length"("package_name") >= 1) AND ("char_length"("package_name") <= 255))),
    CONSTRAINT "transaction_candidates_parser_version" CHECK (("parser_version" > 0)),
    CONSTRAINT "transaction_candidates_source" CHECK (("source" = 'android_notification'::"text")),
    CONSTRAINT "transaction_candidates_status" CHECK (("status" = ANY (ARRAY['pending'::"text", 'dismissed'::"text", 'imported'::"text"]))),
    CONSTRAINT "transaction_candidates_title_length" CHECK ((("char_length"("btrim"("title")) >= 1) AND ("char_length"("btrim"("title")) <= 255))),
    CONSTRAINT "transaction_candidates_type" CHECK (("type" = ANY (ARRAY['income'::"public"."transaction_type", 'expense'::"public"."transaction_type"])))
);


ALTER TABLE "public"."transaction_candidates" OWNER TO "postgres";


COMMENT ON TABLE "public"."transaction_candidates" IS 'Automatic tracking: parsed bank-notification movements waiting for review (never raw notification text). Visible to the member who captured them, and to every member once mapped to a shared account. Confirmed through import_statement_batch; purged after 30 days.';



CREATE TABLE IF NOT EXISTS "public"."transaction_import_batches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "account_id" "uuid" NOT NULL,
    "created_by" "uuid" NOT NULL,
    "source_file_name" "text" NOT NULL,
    "source_file_hash" "text",
    "status" "text" DEFAULT 'preview'::"text" NOT NULL,
    "total_rows" integer DEFAULT 0 NOT NULL,
    "imported_rows" integer DEFAULT 0 NOT NULL,
    "skipped_rows" integer DEFAULT 0 NOT NULL,
    "mapping" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "completed_at" timestamp with time zone,
    "rolled_back_at" timestamp with time zone,
    CONSTRAINT "import_batch_status_dates" CHECK (((("status" <> 'completed'::"text") OR ("completed_at" IS NOT NULL)) AND (("status" <> 'rolled_back'::"text") OR ("rolled_back_at" IS NOT NULL)))),
    CONSTRAINT "transaction_import_batches_imported_rows_check" CHECK (("imported_rows" >= 0)),
    CONSTRAINT "transaction_import_batches_mapping_check" CHECK (("jsonb_typeof"("mapping") = 'object'::"text")),
    CONSTRAINT "transaction_import_batches_skipped_rows_check" CHECK (("skipped_rows" >= 0)),
    CONSTRAINT "transaction_import_batches_source_file_name_check" CHECK ((("length"(TRIM(BOTH FROM "source_file_name")) >= 1) AND ("length"(TRIM(BOTH FROM "source_file_name")) <= 255))),
    CONSTRAINT "transaction_import_batches_status_check" CHECK (("status" = ANY (ARRAY['preview'::"text", 'completed'::"text", 'rolled_back'::"text", 'failed'::"text"]))),
    CONSTRAINT "transaction_import_batches_total_rows_check" CHECK (("total_rows" >= 0))
);


ALTER TABLE "public"."transaction_import_batches" OWNER TO "postgres";


COMMENT ON TABLE "public"."transaction_import_batches" IS 'Household-scoped provenance and lifecycle metadata for transaction CSV imports. Rolled-back batches are retained as an audit record.';



CREATE TABLE IF NOT EXISTS "public"."transaction_intelligence_cache" (
    "household_id" "uuid" NOT NULL,
    "cache_key" "text" NOT NULL,
    "response" "jsonb" NOT NULL,
    "model" "text" NOT NULL,
    "prompt_version" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    CONSTRAINT "transaction_intelligence_cache_cache_key_check" CHECK (("cache_key" ~ '^[0-9a-f]{64}$'::"text")),
    CONSTRAINT "transaction_intelligence_cache_prompt_version_check" CHECK (("prompt_version" > 0)),
    CONSTRAINT "transaction_intelligence_cache_response_check" CHECK (("jsonb_typeof"("response") = 'array'::"text"))
);


ALTER TABLE "public"."transaction_intelligence_cache" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."transaction_rules" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "match_type" "text" NOT NULL,
    "pattern" "text" NOT NULL,
    "normalized_pattern" "text" NOT NULL,
    "transaction_type" "public"."transaction_type",
    "account_id" "uuid",
    "category_id" "uuid",
    "merchant_name" "text",
    "priority" integer DEFAULT 100 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "pattern_enc" "bytea",
    "normalized_pattern_enc" "bytea",
    "merchant_name_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    CONSTRAINT "transaction_rules_match_type_check" CHECK (("match_type" = ANY (ARRAY['exact'::"text", 'contains'::"text", 'prefix'::"text"]))),
    CONSTRAINT "transaction_rules_name_check" CHECK ((("length"("btrim"("name")) >= 1) AND ("length"("btrim"("name")) <= 120))),
    CONSTRAINT "transaction_rules_normalized_pattern_check" CHECK ((("length"("btrim"("normalized_pattern")) >= 1) AND ("length"("btrim"("normalized_pattern")) <= 240))),
    CONSTRAINT "transaction_rules_pattern_check" CHECK ((("length"("btrim"("pattern")) >= 1) AND ("length"("btrim"("pattern")) <= 240))),
    CONSTRAINT "transaction_rules_priority_check" CHECK ((("priority" >= 0) AND ("priority" <= 10000)))
);


ALTER TABLE "public"."transaction_rules" OWNER TO "postgres";


COMMENT ON TABLE "public"."transaction_rules" IS 'Household rules that classify and normalize transactions.';



CREATE TABLE IF NOT EXISTS "public"."transaction_splits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "transaction_id" "uuid" NOT NULL,
    "category_id" "uuid",
    "amount" numeric(14,2) NOT NULL,
    "notes" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "amount_enc" "bytea",
    "notes_enc" "bytea",
    "enc_version" smallint DEFAULT 0 NOT NULL,
    CONSTRAINT "transaction_splits_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "transaction_splits_sort_order_check" CHECK (("sort_order" >= 0))
);


ALTER TABLE "public"."transaction_splits" OWNER TO "postgres";


COMMENT ON TABLE "public"."transaction_splits" IS 'Category allocations whose total is validated against the parent transaction by the application.';



CREATE TABLE IF NOT EXISTS "public"."transaction_suggestions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "transaction_id" "uuid",
    "kind" "text" NOT NULL,
    "suggestion_key" "text" NOT NULL,
    "payload" "jsonb" NOT NULL,
    "confidence" "text" NOT NULL,
    "origin" "text" NOT NULL,
    "model" "text",
    "prompt_version" integer,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_by" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "decided_by" "uuid",
    "decided_at" timestamp with time zone,
    "candidate_id" "uuid",
    CONSTRAINT "transaction_suggestions_ai_check" CHECK ((("origin" = 'ai'::"text") = (("model" IS NOT NULL) AND ("prompt_version" IS NOT NULL)))),
    CONSTRAINT "transaction_suggestions_confidence_check" CHECK (("confidence" = ANY (ARRAY['high'::"text", 'possible'::"text", 'unrelated'::"text"]))),
    CONSTRAINT "transaction_suggestions_decision_check" CHECK ((("status" = ANY (ARRAY['pending'::"text", 'superseded'::"text"])) = ("decided_at" IS NULL))),
    CONSTRAINT "transaction_suggestions_kind_check" CHECK (("kind" = ANY (ARRAY['replenishment'::"text", 'routing'::"text", 'category'::"text", 'merchant'::"text", 'description'::"text", 'transfer_pair'::"text", 'type'::"text"]))),
    CONSTRAINT "transaction_suggestions_origin_check" CHECK (("origin" = ANY (ARRAY['rule'::"text", 'history'::"text", 'deterministic'::"text", 'ai'::"text"]))),
    CONSTRAINT "transaction_suggestions_payload_check" CHECK (("jsonb_typeof"("payload") = 'object'::"text")),
    CONSTRAINT "transaction_suggestions_source_xor_check" CHECK ((("transaction_id" IS NULL) <> ("candidate_id" IS NULL))),
    CONSTRAINT "transaction_suggestions_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'rejected'::"text", 'superseded'::"text"]))),
    CONSTRAINT "transaction_suggestions_suggestion_key_check" CHECK (("btrim"("suggestion_key") <> ''::"text"))
);


ALTER TABLE "public"."transaction_suggestions" OWNER TO "postgres";


COMMENT ON TABLE "public"."transaction_suggestions" IS 'Suggestions about a transaction (replenishment, category, merchant, description, transfer pairing, type) with origin, confidence and the user''s decision. Never changes money; accepted replenishment suggestions are saved as links by save_replenishment_links.';



CREATE TABLE IF NOT EXISTS "public"."transaction_tag_assignments" (
    "household_id" "uuid" NOT NULL,
    "transaction_id" "uuid" NOT NULL,
    "tag_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."transaction_tag_assignments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."transaction_tags" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "color" "text",
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "transaction_tags_name_check" CHECK ((("length"("btrim"("name")) >= 1) AND ("length"("btrim"("name")) <= 60)))
);


ALTER TABLE "public"."transaction_tags" OWNER TO "postgres";


COMMENT ON TABLE "public"."transaction_tags" IS 'Reusable household transaction labels.';



CREATE TABLE IF NOT EXISTS "public"."transfer_routings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "household_id" "uuid" NOT NULL,
    "inbound_leg_id" "uuid" NOT NULL,
    "outbound_leg_id" "uuid" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "transfer_routings_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "transfer_routings_distinct" CHECK (("inbound_leg_id" <> "outbound_leg_id"))
);


ALTER TABLE "public"."transfer_routings" OWNER TO "postgres";


COMMENT ON TABLE "public"."transfer_routings" IS 'Money that arrived in an intermediary account via inbound_leg_id (an income transfer leg) and left it again via outbound_leg_id (an expense transfer leg on the same account). Annotation only. Written only by save_replenishment_links.';



CREATE TABLE IF NOT EXISTS "public"."user_ai_credentials" (
    "user_id" "uuid" NOT NULL,
    "vault_secret_id" "uuid"
);


ALTER TABLE "public"."user_ai_credentials" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_ai_settings" (
    "user_id" "uuid" NOT NULL,
    "ai_enabled" boolean DEFAULT false NOT NULL,
    "mode" "text" DEFAULT 'shared'::"text" NOT NULL,
    "key_last4" "text",
    "key_status" "text" DEFAULT 'none'::"text" NOT NULL,
    "consent_at" timestamp with time zone,
    "consent_version" integer DEFAULT 0 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_ai_settings_key_status_check" CHECK (("key_status" = ANY (ARRAY['none'::"text", 'valid'::"text", 'invalid'::"text", 'revoked'::"text"]))),
    CONSTRAINT "user_ai_settings_mode_check" CHECK (("mode" = ANY (ARRAY['shared'::"text", 'byok'::"text"])))
);


ALTER TABLE "public"."user_ai_settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_keypairs" (
    "user_id" "uuid" NOT NULL,
    "public_key" "bytea" NOT NULL,
    "wrapped_private_key" "bytea" NOT NULL,
    "wrap_salt" "bytea" NOT NULL,
    "wrap_kdf_params" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."user_keypairs" OWNER TO "postgres";


COMMENT ON TABLE "public"."user_keypairs" IS 'X25519 (or equivalent) keypair per user for E2E encryption. wrapped_private_key is ciphertext the server cannot open — see docs/e2e-encryption-plan.md §2.1.';



COMMENT ON COLUMN "public"."user_keypairs"."wrap_kdf_params" IS 'Argon2id (or chosen KDF) parameters used to derive the wrapping key from the vault passphrase, stored so params can be tuned later without breaking old wraps.';



CREATE TABLE IF NOT EXISTS "public"."web_push_subscriptions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "endpoint" "text" NOT NULL,
    "p256dh" "text" NOT NULL,
    "auth" "text" NOT NULL,
    "expiration_time" bigint,
    "user_agent" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."web_push_subscriptions" OWNER TO "postgres";


ALTER TABLE ONLY "public"."account_reconciliations"
    ADD CONSTRAINT "account_reconciliation_unique_statement" UNIQUE ("account_id", "statement_date");



ALTER TABLE ONLY "public"."account_reconciliations"
    ADD CONSTRAINT "account_reconciliations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."account_valuations"
    ADD CONSTRAINT "account_valuations_one_per_day" UNIQUE ("account_id", "as_of");



ALTER TABLE ONLY "public"."account_valuations"
    ADD CONSTRAINT "account_valuations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."ai_provider_circuit"
    ADD CONSTRAINT "ai_provider_circuit_pkey" PRIMARY KEY ("provider");



ALTER TABLE ONLY "public"."ai_usage_daily"
    ADD CONSTRAINT "ai_usage_daily_pkey" PRIMARY KEY ("user_id", "day");



ALTER TABLE ONLY "public"."app_feedback"
    ADD CONSTRAINT "app_feedback_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."app_feedback"
    ADD CONSTRAINT "app_feedback_user_id_idempotency_key_key" UNIQUE ("user_id", "idempotency_key");



ALTER TABLE ONLY "public"."app_notifications"
    ADD CONSTRAINT "app_notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."app_notifications"
    ADD CONSTRAINT "app_notifications_source_key_key" UNIQUE ("source_key");



ALTER TABLE ONLY "public"."app_releases"
    ADD CONSTRAINT "app_releases_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."app_releases"
    ADD CONSTRAINT "app_releases_version_build_number_platform_key" UNIQUE ("version", "build_number", "platform");



ALTER TABLE ONLY "public"."attachments"
    ADD CONSTRAINT "attachments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."budget_configs"
    ADD CONSTRAINT "budget_configs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."budget_rule_allocations"
    ADD CONSTRAINT "budget_rule_allocations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."budget_rule_allocations"
    ADD CONSTRAINT "budget_rule_allocations_rule_id_destination_account_id_key" UNIQUE ("rule_id", "destination_account_id");



ALTER TABLE ONLY "public"."budget_rules"
    ADD CONSTRAINT "budget_rules_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_unique_name" UNIQUE ("household_id", "type", "name");



ALTER TABLE ONLY "public"."category_budgets"
    ADD CONSTRAINT "category_budgets_category_id_effective_month_key" UNIQUE ("category_id", "effective_month");



ALTER TABLE ONLY "public"."category_budgets"
    ADD CONSTRAINT "category_budgets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."dashboard_network_configs"
    ADD CONSTRAINT "dashboard_network_configs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."dashboard_network_configs"
    ADD CONSTRAINT "dashboard_network_configs_profile_id_key" UNIQUE ("profile_id");



ALTER TABLE ONLY "public"."feedback_attachments"
    ADD CONSTRAINT "feedback_attachments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feedback_attachments"
    ADD CONSTRAINT "feedback_attachments_storage_path_key" UNIQUE ("storage_path");



ALTER TABLE ONLY "public"."feedback_email_attempts"
    ADD CONSTRAINT "feedback_email_attempts_outbox_id_attempt_number_key" UNIQUE ("outbox_id", "attempt_number");



ALTER TABLE ONLY "public"."feedback_email_attempts"
    ADD CONSTRAINT "feedback_email_attempts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feedback_email_outbox"
    ADD CONSTRAINT "feedback_email_outbox_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feedback_email_outbox"
    ADD CONSTRAINT "feedback_email_outbox_source_key_key" UNIQUE ("source_key");



ALTER TABLE ONLY "public"."feedback_events"
    ADD CONSTRAINT "feedback_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feedback_messages"
    ADD CONSTRAINT "feedback_messages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feedback_rate_limit_events"
    ADD CONSTRAINT "feedback_rate_limit_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feedback_rpc_requests"
    ADD CONSTRAINT "feedback_rpc_requests_pkey" PRIMARY KEY ("actor_id", "operation", "idempotency_key");



ALTER TABLE ONLY "public"."household_encryption_status"
    ADD CONSTRAINT "household_encryption_status_pkey" PRIMARY KEY ("household_id");



ALTER TABLE ONLY "public"."household_invitations"
    ADD CONSTRAINT "household_invitations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."household_invitations"
    ADD CONSTRAINT "household_invitations_token_key" UNIQUE ("token");



ALTER TABLE ONLY "public"."household_key_wraps"
    ADD CONSTRAINT "household_key_wraps_pkey" PRIMARY KEY ("household_id", "member_user_id");



ALTER TABLE ONLY "public"."household_members"
    ADD CONSTRAINT "household_members_pkey" PRIMARY KEY ("household_id", "user_id");



ALTER TABLE ONLY "public"."households"
    ADD CONSTRAINT "households_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."income_sources"
    ADD CONSTRAINT "income_sources_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invitation_email_logs"
    ADD CONSTRAINT "invitation_email_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."merchant_aliases"
    ADD CONSTRAINT "merchant_aliases_household_id_normalized_alias_key" UNIQUE ("household_id", "normalized_alias");



ALTER TABLE ONLY "public"."merchant_aliases"
    ADD CONSTRAINT "merchant_aliases_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."monthly_budget_batches"
    ADD CONSTRAINT "monthly_budget_batches_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."monthly_budget_periods"
    ADD CONSTRAINT "monthly_budget_periods_household_id_month_key" UNIQUE ("household_id", "month");



ALTER TABLE ONLY "public"."monthly_budget_periods"
    ADD CONSTRAINT "monthly_budget_periods_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."monthly_budget_runs"
    ADD CONSTRAINT "monthly_budget_runs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."monthly_income_inputs"
    ADD CONSTRAINT "monthly_income_inputs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notes"
    ADD CONSTRAINT "notes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notification_account_mappings"
    ADD CONSTRAINT "notification_account_mappings_key" UNIQUE ("household_id", "profile_id", "package_name", "account_ref");



ALTER TABLE ONLY "public"."notification_account_mappings"
    ADD CONSTRAINT "notification_account_mappings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."planned_item_destinations"
    ADD CONSTRAINT "planned_item_destinations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."planned_item_destinations"
    ADD CONSTRAINT "planned_item_destinations_planned_item_id_destination_accou_key" UNIQUE ("planned_item_id", "destination_account_id");



ALTER TABLE ONLY "public"."planned_item_matches"
    ADD CONSTRAINT "planned_item_matches_occurrence_id_key" UNIQUE ("occurrence_id");



ALTER TABLE ONLY "public"."planned_item_matches"
    ADD CONSTRAINT "planned_item_matches_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."planned_item_matches"
    ADD CONSTRAINT "planned_item_matches_transaction_id_key" UNIQUE ("transaction_id");



ALTER TABLE ONLY "public"."planned_item_occurrence_destinations"
    ADD CONSTRAINT "planned_item_occurrence_destinations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."planned_item_occurrences"
    ADD CONSTRAINT "planned_item_occurrences_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."planned_item_occurrences"
    ADD CONSTRAINT "planned_item_occurrences_planned_item_id_month_key" UNIQUE ("planned_item_id", "month");



ALTER TABLE ONLY "public"."planned_items"
    ADD CONSTRAINT "planned_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."platform_admins"
    ADD CONSTRAINT "platform_admins_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_email_key" UNIQUE ("email");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."push_devices"
    ADD CONSTRAINT "push_devices_expo_push_token_key" UNIQUE ("expo_push_token");



ALTER TABLE ONLY "public"."push_devices"
    ADD CONSTRAINT "push_devices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."recurring_expense_matches"
    ADD CONSTRAINT "recurring_expense_matches_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."recurring_expense_matches"
    ADD CONSTRAINT "recurring_expense_matches_recurring_expense_id_occurrence_m_key" UNIQUE ("recurring_expense_id", "occurrence_month");



ALTER TABLE ONLY "public"."recurring_expense_matches"
    ADD CONSTRAINT "recurring_expense_matches_transaction_id_key" UNIQUE ("transaction_id");



ALTER TABLE ONLY "public"."recurring_expenses"
    ADD CONSTRAINT "recurring_expenses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."recurring_run_executions"
    ADD CONSTRAINT "recurring_run_executions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."recurring_run_executions"
    ADD CONSTRAINT "recurring_run_executions_rule_schedule_unique" UNIQUE ("recurring_transaction_id", "scheduled_for");



ALTER TABLE ONLY "public"."recurring_transactions"
    ADD CONSTRAINT "recurring_transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."replenishment_allocations"
    ADD CONSTRAINT "replenishment_allocations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."replenishment_allocations"
    ADD CONSTRAINT "replenishment_allocations_unique" UNIQUE ("inbound_leg_id", "expense_id", "expense_account_id");



ALTER TABLE ONLY "public"."saving_pot_accounts"
    ADD CONSTRAINT "saving_pot_accounts_account_unique" UNIQUE ("account_id");



ALTER TABLE ONLY "public"."saving_pot_accounts"
    ADD CONSTRAINT "saving_pot_accounts_pkey" PRIMARY KEY ("pot_id", "account_id");



ALTER TABLE ONLY "public"."saving_pots"
    ADD CONSTRAINT "saving_pots_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transaction_allocations"
    ADD CONSTRAINT "transaction_allocations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transaction_candidates"
    ADD CONSTRAINT "transaction_candidates_capture_unique" UNIQUE ("household_id", "created_by", "capture_id");



ALTER TABLE ONLY "public"."transaction_candidates"
    ADD CONSTRAINT "transaction_candidates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transaction_import_batch_source_row_unique" UNIQUE ("import_batch_id", "import_source_row");



ALTER TABLE ONLY "public"."transaction_import_batches"
    ADD CONSTRAINT "transaction_import_batches_id_household_unique" UNIQUE ("id", "household_id");



ALTER TABLE ONLY "public"."transaction_import_batches"
    ADD CONSTRAINT "transaction_import_batches_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transaction_intelligence_cache"
    ADD CONSTRAINT "transaction_intelligence_cache_pkey" PRIMARY KEY ("household_id", "cache_key");



ALTER TABLE ONLY "public"."transaction_reimbursements"
    ADD CONSTRAINT "transaction_reimbursements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transaction_rules"
    ADD CONSTRAINT "transaction_rules_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transaction_splits"
    ADD CONSTRAINT "transaction_splits_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transaction_suggestions"
    ADD CONSTRAINT "transaction_suggestions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transaction_suggestions"
    ADD CONSTRAINT "transaction_suggestions_unique" UNIQUE ("transaction_id", "kind", "suggestion_key");



ALTER TABLE ONLY "public"."transaction_tag_assignments"
    ADD CONSTRAINT "transaction_tag_assignments_pkey" PRIMARY KEY ("transaction_id", "tag_id");



ALTER TABLE ONLY "public"."transaction_tags"
    ADD CONSTRAINT "transaction_tags_household_id_name_key" UNIQUE ("household_id", "name");



ALTER TABLE ONLY "public"."transaction_tags"
    ADD CONSTRAINT "transaction_tags_id_household_id_key" UNIQUE ("id", "household_id");



ALTER TABLE ONLY "public"."transaction_tags"
    ADD CONSTRAINT "transaction_tags_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transfer_routings"
    ADD CONSTRAINT "transfer_routings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transfer_routings"
    ADD CONSTRAINT "transfer_routings_unique" UNIQUE ("inbound_leg_id", "outbound_leg_id");



ALTER TABLE ONLY "public"."user_ai_credentials"
    ADD CONSTRAINT "user_ai_credentials_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."user_ai_settings"
    ADD CONSTRAINT "user_ai_settings_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."user_keypairs"
    ADD CONSTRAINT "user_keypairs_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."web_push_subscriptions"
    ADD CONSTRAINT "web_push_subscriptions_endpoint_key" UNIQUE ("endpoint");



ALTER TABLE ONLY "public"."web_push_subscriptions"
    ADD CONSTRAINT "web_push_subscriptions_pkey" PRIMARY KEY ("id");



CREATE UNIQUE INDEX "accounts_id_household_unique" ON "public"."accounts" USING "btree" ("id", "household_id");



CREATE UNIQUE INDEX "categories_id_household_unique" ON "public"."categories" USING "btree" ("id", "household_id");



CREATE INDEX "idx_account_valuations_household" ON "public"."account_valuations" USING "btree" ("household_id");



CREATE INDEX "idx_accounts_archived" ON "public"."accounts" USING "btree" ("is_archived");



CREATE INDEX "idx_accounts_category_id" ON "public"."accounts" USING "btree" ("category_id") WHERE ("category_id" IS NOT NULL);



CREATE INDEX "idx_accounts_enc_pending" ON "public"."accounts" USING "btree" ("household_id") WHERE ("enc_version" = 0);



CREATE INDEX "idx_accounts_household" ON "public"."accounts" USING "btree" ("household_id");



CREATE INDEX "idx_accounts_owner" ON "public"."accounts" USING "btree" ("owner_profile_id");



CREATE INDEX "idx_app_feedback_admin_queue" ON "public"."app_feedback" USING "btree" ("status", "priority", "created_at") WHERE ("status" <> ALL (ARRAY['resolved'::"text", 'rejected'::"text", 'withdrawn'::"text"]));



CREATE INDEX "idx_app_feedback_assignee" ON "public"."app_feedback" USING "btree" ("assigned_to", "status") WHERE ("assigned_to" IS NOT NULL);



CREATE INDEX "idx_app_feedback_author_created" ON "public"."app_feedback" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "idx_app_notifications_pending_push" ON "public"."app_notifications" USING "btree" ("created_at") WHERE ("push_dispatch_status" = 'pending'::"text");



CREATE INDEX "idx_app_notifications_recipient_created" ON "public"."app_notifications" USING "btree" ("recipient_id", "created_at" DESC);



CREATE INDEX "idx_app_notifications_recipient_read" ON "public"."app_notifications" USING "btree" ("recipient_id", "read_at" DESC) WHERE ("read_at" IS NOT NULL);



CREATE INDEX "idx_app_notifications_recipient_unread" ON "public"."app_notifications" USING "btree" ("recipient_id", "created_at" DESC) WHERE ("read_at" IS NULL);



CREATE INDEX "idx_attachments_transaction" ON "public"."attachments" USING "btree" ("transaction_id");



CREATE INDEX "idx_attachments_uploaded_by" ON "public"."attachments" USING "btree" ("uploaded_by");



CREATE INDEX "idx_audit_created_at" ON "public"."audit_logs" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_audit_household" ON "public"."audit_logs" USING "btree" ("household_id");



CREATE INDEX "idx_audit_profile" ON "public"."audit_logs" USING "btree" ("profile_id");



CREATE INDEX "idx_audit_record" ON "public"."audit_logs" USING "btree" ("record_id");



CREATE INDEX "idx_audit_table" ON "public"."audit_logs" USING "btree" ("table_name");



CREATE UNIQUE INDEX "idx_budget_configs_active_household" ON "public"."budget_configs" USING "btree" ("household_id") WHERE "is_active";



CREATE INDEX "idx_budget_rule_allocations_category" ON "public"."budget_rule_allocations" USING "btree" ("category_id");



CREATE INDEX "idx_budget_rule_allocations_destination" ON "public"."budget_rule_allocations" USING "btree" ("destination_account_id");



CREATE INDEX "idx_budget_rule_allocations_enc_pending" ON "public"."budget_rule_allocations" USING "btree" ("id") WHERE ("enc_version" = 0);



CREATE INDEX "idx_budget_rule_allocations_rule" ON "public"."budget_rule_allocations" USING "btree" ("rule_id");



CREATE INDEX "idx_budget_rules_active_config" ON "public"."budget_rules" USING "btree" ("budget_config_id", "priority", "created_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_budget_rules_config" ON "public"."budget_rules" USING "btree" ("budget_config_id");



CREATE INDEX "idx_budget_rules_enc_pending" ON "public"."budget_rules" USING "btree" ("id") WHERE ("enc_version" = 0);



CREATE INDEX "idx_budget_rules_source" ON "public"."budget_rules" USING "btree" ("source_account_id");



CREATE INDEX "idx_categories_household_type_archived" ON "public"."categories" USING "btree" ("household_id", "type", "is_archived", "sort_order");



CREATE INDEX "idx_category_budgets_household_category_month" ON "public"."category_budgets" USING "btree" ("household_id", "category_id", "effective_month" DESC);



CREATE INDEX "idx_feedback_attachments_feedback" ON "public"."feedback_attachments" USING "btree" ("feedback_id", "created_at");



CREATE INDEX "idx_feedback_email_attempts_outbox" ON "public"."feedback_email_attempts" USING "btree" ("outbox_id", "attempted_at" DESC);



CREATE INDEX "idx_feedback_email_outbox_ready" ON "public"."feedback_email_outbox" USING "btree" ("available_at", "created_at") WHERE ("status" = ANY (ARRAY['pending'::"text", 'retry'::"text"]));



CREATE INDEX "idx_feedback_email_outbox_stale_lock" ON "public"."feedback_email_outbox" USING "btree" ("locked_at") WHERE ("status" = 'processing'::"text");



CREATE INDEX "idx_feedback_events_feedback_created" ON "public"."feedback_events" USING "btree" ("feedback_id", "created_at");



CREATE INDEX "idx_feedback_messages_feedback_created" ON "public"."feedback_messages" USING "btree" ("feedback_id", "created_at");



CREATE INDEX "idx_feedback_rate_limit_lookup" ON "public"."feedback_rate_limit_events" USING "btree" ("actor_id", "action", "created_at" DESC);



CREATE INDEX "idx_feedback_rpc_requests_created" ON "public"."feedback_rpc_requests" USING "btree" ("created_at");



CREATE INDEX "idx_households_deleted_at" ON "public"."households" USING "btree" ("deleted_at");



CREATE INDEX "idx_import_batches_account" ON "public"."transaction_import_batches" USING "btree" ("account_id", "created_at" DESC);



CREATE INDEX "idx_import_batches_household_created" ON "public"."transaction_import_batches" USING "btree" ("household_id", "created_at" DESC);



CREATE INDEX "idx_income_sources_account" ON "public"."income_sources" USING "btree" ("destination_account_id");



CREATE INDEX "idx_income_sources_category" ON "public"."income_sources" USING "btree" ("category_id");



CREATE INDEX "idx_income_sources_household" ON "public"."income_sources" USING "btree" ("household_id") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_income_sources_owner" ON "public"."income_sources" USING "btree" ("owner_member_id");



CREATE INDEX "idx_invitation_email_logs_household_id" ON "public"."invitation_email_logs" USING "btree" ("household_id");



CREATE INDEX "idx_invitation_email_logs_requested_by" ON "public"."invitation_email_logs" USING "btree" ("requested_by");



CREATE INDEX "idx_invitation_email_logs_status" ON "public"."invitation_email_logs" USING "btree" ("status");



CREATE INDEX "idx_merchant_aliases_household" ON "public"."merchant_aliases" USING "btree" ("household_id", "normalized_alias");



CREATE INDEX "idx_monthly_budget_batches_household_month" ON "public"."monthly_budget_batches" USING "btree" ("household_id", "month", "created_at" DESC);



CREATE UNIQUE INDEX "idx_monthly_budget_batches_one_active" ON "public"."monthly_budget_batches" USING "btree" ("household_id", "month") WHERE ("status" = 'active'::"text");



CREATE INDEX "idx_monthly_budget_periods_household_month" ON "public"."monthly_budget_periods" USING "btree" ("household_id", "month");



CREATE INDEX "idx_monthly_budget_runs_config" ON "public"."monthly_budget_runs" USING "btree" ("budget_config_id");



CREATE UNIQUE INDEX "idx_monthly_budget_runs_household_month" ON "public"."monthly_budget_runs" USING "btree" ("household_id", "month");



CREATE INDEX "idx_monthly_income_inputs_available_month" ON "public"."monthly_income_inputs" USING "btree" ("available_month");



CREATE INDEX "idx_monthly_income_inputs_enc_pending" ON "public"."monthly_income_inputs" USING "btree" ("id") WHERE ("enc_version" = 0);



CREATE INDEX "idx_monthly_income_inputs_member" ON "public"."monthly_income_inputs" USING "btree" ("member_id");



CREATE INDEX "idx_monthly_income_inputs_run" ON "public"."monthly_income_inputs" USING "btree" ("monthly_budget_run_id");



CREATE UNIQUE INDEX "idx_monthly_income_inputs_run_member" ON "public"."monthly_income_inputs" USING "btree" ("monthly_budget_run_id", "member_id") WHERE ("income_source_id" IS NULL);



CREATE UNIQUE INDEX "idx_monthly_income_inputs_run_source" ON "public"."monthly_income_inputs" USING "btree" ("monthly_budget_run_id", "income_source_id") WHERE ("income_source_id" IS NOT NULL);



CREATE INDEX "idx_monthly_income_inputs_source" ON "public"."monthly_income_inputs" USING "btree" ("income_source_id");



CREATE INDEX "idx_notes_household" ON "public"."notes" USING "btree" ("household_id");



CREATE INDEX "idx_notes_owner_household_updated" ON "public"."notes" USING "btree" ("owner_profile_id", "household_id", "updated_at" DESC);



CREATE INDEX "idx_notification_account_mappings_account" ON "public"."notification_account_mappings" USING "btree" ("account_id", "household_id");



CREATE INDEX "idx_planned_item_destinations_item" ON "public"."planned_item_destinations" USING "btree" ("planned_item_id");



CREATE INDEX "idx_planned_item_occurrence_destinations_occurrence" ON "public"."planned_item_occurrence_destinations" USING "btree" ("occurrence_id");



CREATE INDEX "idx_planned_item_occurrences_household_month" ON "public"."planned_item_occurrences" USING "btree" ("household_id", "month");



CREATE INDEX "idx_planned_items_household_active" ON "public"."planned_items" USING "btree" ("household_id", "is_active");



CREATE INDEX "idx_profiles_default_household_id" ON "public"."profiles" USING "btree" ("default_household_id");



CREATE INDEX "idx_push_devices_user" ON "public"."push_devices" USING "btree" ("user_id");



CREATE INDEX "idx_reconciliations_household_account_date" ON "public"."account_reconciliations" USING "btree" ("household_id", "account_id", "statement_date" DESC);



CREATE INDEX "idx_recurring_account" ON "public"."recurring_transactions" USING "btree" ("account_id");



CREATE INDEX "idx_recurring_active" ON "public"."recurring_transactions" USING "btree" ("is_active");



CREATE INDEX "idx_recurring_category" ON "public"."recurring_transactions" USING "btree" ("category_id");



CREATE INDEX "idx_recurring_destination_account" ON "public"."recurring_transactions" USING "btree" ("destination_account_id") WHERE ("destination_account_id" IS NOT NULL);



CREATE INDEX "idx_recurring_destination_pot" ON "public"."recurring_transactions" USING "btree" ("destination_pot_id") WHERE ("destination_pot_id" IS NOT NULL);



CREATE INDEX "idx_recurring_expense_matches_expense" ON "public"."recurring_expense_matches" USING "btree" ("recurring_expense_id");



CREATE INDEX "idx_recurring_expense_matches_transaction" ON "public"."recurring_expense_matches" USING "btree" ("transaction_id");



CREATE INDEX "idx_recurring_expenses_account" ON "public"."recurring_expenses" USING "btree" ("account_id");



CREATE INDEX "idx_recurring_expenses_category" ON "public"."recurring_expenses" USING "btree" ("category_id");



CREATE INDEX "idx_recurring_expenses_household" ON "public"."recurring_expenses" USING "btree" ("household_id") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_recurring_household" ON "public"."recurring_transactions" USING "btree" ("household_id");



CREATE INDEX "idx_recurring_next_run" ON "public"."recurring_transactions" USING "btree" ("next_run");



CREATE INDEX "idx_recurring_pot" ON "public"."recurring_transactions" USING "btree" ("pot_id");



CREATE INDEX "idx_recurring_run_executions_household_scheduled" ON "public"."recurring_run_executions" USING "btree" ("household_id", "scheduled_for" DESC);



CREATE INDEX "idx_recurring_run_executions_pending" ON "public"."recurring_run_executions" USING "btree" ("status") WHERE ("status" = ANY (ARRAY['pending'::"public"."recurring_execution_status", 'failed'::"public"."recurring_execution_status"]));



CREATE INDEX "idx_recurring_run_executions_rule_scheduled" ON "public"."recurring_run_executions" USING "btree" ("recurring_transaction_id", "scheduled_for" DESC);



CREATE INDEX "idx_recurring_transactions_enc_pending" ON "public"."recurring_transactions" USING "btree" ("household_id") WHERE ("enc_version" = 0);



CREATE INDEX "idx_saving_pot_accounts_account" ON "public"."saving_pot_accounts" USING "btree" ("account_id");



CREATE INDEX "idx_saving_pot_accounts_pot" ON "public"."saving_pot_accounts" USING "btree" ("pot_id");



CREATE INDEX "idx_saving_pots_category_id" ON "public"."saving_pots" USING "btree" ("category_id") WHERE ("category_id" IS NOT NULL);



CREATE INDEX "idx_saving_pots_enc_pending" ON "public"."saving_pots" USING "btree" ("household_id") WHERE ("enc_version" = 0);



CREATE INDEX "idx_saving_pots_household" ON "public"."saving_pots" USING "btree" ("household_id");



CREATE INDEX "idx_transaction_allocations_account" ON "public"."transaction_allocations" USING "btree" ("account_id");



CREATE INDEX "idx_transaction_allocations_pot" ON "public"."transaction_allocations" USING "btree" ("pot_id");



CREATE INDEX "idx_transaction_allocations_transaction" ON "public"."transaction_allocations" USING "btree" ("transaction_id", "sort_order");



CREATE UNIQUE INDEX "idx_transaction_allocations_unique_account" ON "public"."transaction_allocations" USING "btree" ("transaction_id", "account_id") WHERE ("account_id" IS NOT NULL);



CREATE UNIQUE INDEX "idx_transaction_allocations_unique_pot" ON "public"."transaction_allocations" USING "btree" ("transaction_id", "pot_id") WHERE ("pot_id" IS NOT NULL);



CREATE INDEX "idx_transaction_candidates_account" ON "public"."transaction_candidates" USING "btree" ("account_id", "household_id") WHERE ("account_id" IS NOT NULL);



CREATE INDEX "idx_transaction_candidates_review" ON "public"."transaction_candidates" USING "btree" ("household_id", "status", "posted_at" DESC);



CREATE INDEX "idx_transaction_reimbursements_account" ON "public"."transaction_reimbursements" USING "btree" ("account_id") WHERE ("account_id" IS NOT NULL);



CREATE INDEX "idx_transaction_reimbursements_household" ON "public"."transaction_reimbursements" USING "btree" ("household_id");



CREATE INDEX "idx_transaction_reimbursements_pot" ON "public"."transaction_reimbursements" USING "btree" ("pot_id") WHERE ("pot_id" IS NOT NULL);



CREATE INDEX "idx_transaction_reimbursements_transaction" ON "public"."transaction_reimbursements" USING "btree" ("transaction_id");



CREATE INDEX "idx_transaction_rules_household_active" ON "public"."transaction_rules" USING "btree" ("household_id", "is_active", "priority", "created_at");



CREATE INDEX "idx_transaction_splits_transaction" ON "public"."transaction_splits" USING "btree" ("transaction_id", "sort_order");



CREATE UNIQUE INDEX "idx_transaction_splits_unique_order" ON "public"."transaction_splits" USING "btree" ("transaction_id", "sort_order");



CREATE INDEX "idx_transaction_tag_assignments_household" ON "public"."transaction_tag_assignments" USING "btree" ("household_id", "tag_id");



CREATE INDEX "idx_transaction_tags_household" ON "public"."transaction_tags" USING "btree" ("household_id", "name");



CREATE INDEX "idx_transactions_account" ON "public"."transactions" USING "btree" ("account_id");



CREATE INDEX "idx_transactions_account_ledger_order" ON "public"."transactions" USING "btree" ("account_id", "transaction_date", "created_at", "id");



CREATE INDEX "idx_transactions_category" ON "public"."transactions" USING "btree" ("category_id");



CREATE INDEX "idx_transactions_created_by" ON "public"."transactions" USING "btree" ("created_by");



CREATE INDEX "idx_transactions_date" ON "public"."transactions" USING "btree" ("transaction_date" DESC);



CREATE INDEX "idx_transactions_enc_pending" ON "public"."transactions" USING "btree" ("household_id") WHERE ("enc_version" = 0);



CREATE INDEX "idx_transactions_generated_rule" ON "public"."transactions" USING "btree" ("generated_by_rule_id");



CREATE INDEX "idx_transactions_household" ON "public"."transactions" USING "btree" ("household_id");



CREATE INDEX "idx_transactions_import_batch" ON "public"."transactions" USING "btree" ("import_batch_id") WHERE ("import_batch_id" IS NOT NULL);



CREATE INDEX "idx_transactions_import_fingerprint" ON "public"."transactions" USING "btree" ("household_id", "account_id", "import_fingerprint") WHERE ("import_fingerprint" IS NOT NULL);



CREATE INDEX "idx_transactions_monthly_budget_batch_id" ON "public"."transactions" USING "btree" ("monthly_budget_batch_id") WHERE ("monthly_budget_batch_id" IS NOT NULL);



CREATE INDEX "idx_transactions_monthly_budget_run" ON "public"."transactions" USING "btree" ("monthly_budget_run_id");



CREATE UNIQUE INDEX "idx_transactions_one_plain_expense_per_occurrence" ON "public"."transactions" USING "btree" ("planned_item_occurrence_id") WHERE (("planned_item_occurrence_destination_id" IS NULL) AND ("planned_item_transaction_role" = 'plain_expense'::"public"."planned_item_transaction_role") AND ("planned_item_occurrence_id" IS NOT NULL));



CREATE UNIQUE INDEX "idx_transactions_one_role_per_occurrence_destination" ON "public"."transactions" USING "btree" ("planned_item_occurrence_destination_id", "planned_item_transaction_role") WHERE ("planned_item_occurrence_destination_id" IS NOT NULL);



CREATE INDEX "idx_transactions_original_account" ON "public"."transactions" USING "btree" ("original_account_id") WHERE ("original_account_id" IS NOT NULL);



CREATE INDEX "idx_transactions_planned_item_occurrence" ON "public"."transactions" USING "btree" ("planned_item_occurrence_id");



CREATE INDEX "idx_transactions_planned_item_occurrence_destination" ON "public"."transactions" USING "btree" ("planned_item_occurrence_destination_id");



CREATE INDEX "idx_transactions_pot" ON "public"."transactions" USING "btree" ("pot_id");



CREATE INDEX "idx_transactions_recurring_execution" ON "public"."transactions" USING "btree" ("recurring_execution_id") WHERE ("recurring_execution_id" IS NOT NULL);



CREATE UNIQUE INDEX "idx_transactions_reimbursement" ON "public"."transactions" USING "btree" ("reimbursement_id") WHERE ("reimbursement_id" IS NOT NULL);



CREATE INDEX "idx_transactions_transfer" ON "public"."transactions" USING "btree" ("transfer_group_id");



CREATE INDEX "idx_transactions_type" ON "public"."transactions" USING "btree" ("type");



CREATE INDEX "idx_web_push_subscriptions_user" ON "public"."web_push_subscriptions" USING "btree" ("user_id");



CREATE INDEX "replenishment_allocations_expense_idx" ON "public"."replenishment_allocations" USING "btree" ("expense_id");



CREATE INDEX "replenishment_allocations_household_idx" ON "public"."replenishment_allocations" USING "btree" ("household_id");



CREATE UNIQUE INDEX "saving_pots_id_household_unique" ON "public"."saving_pots" USING "btree" ("id", "household_id");



CREATE UNIQUE INDEX "transaction_candidates_id_household_unique" ON "public"."transaction_candidates" USING "btree" ("id", "household_id");



CREATE INDEX "transaction_intelligence_cache_expiry_idx" ON "public"."transaction_intelligence_cache" USING "btree" ("expires_at");



CREATE UNIQUE INDEX "transaction_reimbursements_id_household_unique" ON "public"."transaction_reimbursements" USING "btree" ("id", "household_id");



CREATE UNIQUE INDEX "transaction_suggestions_candidate_unique" ON "public"."transaction_suggestions" USING "btree" ("candidate_id", "kind", "suggestion_key") WHERE ("candidate_id" IS NOT NULL);



CREATE INDEX "transaction_suggestions_household_idx" ON "public"."transaction_suggestions" USING "btree" ("household_id", "kind", "status");



CREATE UNIQUE INDEX "transactions_id_household_unique" ON "public"."transactions" USING "btree" ("id", "household_id");



CREATE INDEX "transfer_routings_household_idx" ON "public"."transfer_routings" USING "btree" ("household_id");



CREATE INDEX "transfer_routings_outbound_idx" ON "public"."transfer_routings" USING "btree" ("outbound_leg_id");



CREATE UNIQUE INDEX "uq_transaction_tags_household_name_ci" ON "public"."transaction_tags" USING "btree" ("household_id", "lower"("btrim"("name")));



CREATE OR REPLACE TRIGGER "audit_accounts" AFTER INSERT OR DELETE OR UPDATE ON "public"."accounts" FOR EACH ROW EXECUTE FUNCTION "public"."audit_trigger"();



CREATE OR REPLACE TRIGGER "audit_attachments" AFTER INSERT OR DELETE OR UPDATE ON "public"."attachments" FOR EACH ROW EXECUTE FUNCTION "public"."audit_trigger"();



CREATE OR REPLACE TRIGGER "audit_budget_rules" AFTER INSERT OR DELETE OR UPDATE ON "public"."budget_rules" FOR EACH ROW EXECUTE FUNCTION "public"."audit_trigger"();



CREATE OR REPLACE TRIGGER "audit_categories" AFTER INSERT OR DELETE OR UPDATE ON "public"."categories" FOR EACH ROW EXECUTE FUNCTION "public"."audit_trigger"();



CREATE OR REPLACE TRIGGER "audit_recurring_transactions" AFTER INSERT OR DELETE OR UPDATE ON "public"."recurring_transactions" FOR EACH ROW EXECUTE FUNCTION "public"."audit_trigger"();



CREATE OR REPLACE TRIGGER "audit_saving_pots" AFTER INSERT OR DELETE OR UPDATE ON "public"."saving_pots" FOR EACH ROW EXECUTE FUNCTION "public"."audit_trigger"();



CREATE OR REPLACE TRIGGER "audit_transactions" AFTER INSERT OR DELETE OR UPDATE ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "public"."audit_trigger"();



CREATE OR REPLACE TRIGGER "bump_planned_item_version_on_destination_change" AFTER INSERT OR DELETE OR UPDATE ON "public"."planned_item_destinations" FOR EACH ROW EXECUTE FUNCTION "public"."bump_planned_item_version_from_destination"();



CREATE OR REPLACE TRIGGER "bump_planned_items_definition_version" BEFORE UPDATE ON "public"."planned_items" FOR EACH ROW EXECUTE FUNCTION "public"."bump_planned_item_definition_version"();



CREATE OR REPLACE TRIGGER "categorize_monthly_budget_wage_on_insert" BEFORE INSERT ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "public"."categorize_monthly_budget_wage"();



CREATE CONSTRAINT TRIGGER "check_planned_item_destinations_deferred" AFTER INSERT OR DELETE OR UPDATE ON "public"."planned_item_destinations" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."check_planned_item_destinations_deferred"();



CREATE CONSTRAINT TRIGGER "check_planned_item_occurrence_destinations_deferred" AFTER INSERT OR DELETE OR UPDATE ON "public"."planned_item_occurrence_destinations" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."check_planned_item_occurrence_destinations_deferred"();



CREATE OR REPLACE TRIGGER "dispatch_app_notification_push" AFTER INSERT ON "public"."app_notifications" FOR EACH ROW EXECUTE FUNCTION "public"."dispatch_app_notification_push"();



CREATE OR REPLACE TRIGGER "drop_reimbursements_when_not_expense" AFTER UPDATE OF "type", "transfer_group_id" ON "public"."transactions" FOR EACH ROW WHEN ((("old"."type" = 'expense'::"public"."transaction_type") AND ("old"."transfer_group_id" IS NULL) AND (("new"."type" <> 'expense'::"public"."transaction_type") OR ("new"."transfer_group_id" IS NOT NULL)))) EXECUTE FUNCTION "public"."drop_reimbursements_when_not_expense"();



CREATE CONSTRAINT TRIGGER "enforce_saving_pot_account_integrity" AFTER INSERT OR DELETE OR UPDATE ON "public"."saving_pot_accounts" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."enforce_saving_pot_account_integrity"();



CREATE CONSTRAINT TRIGGER "enforce_transaction_allocations_integrity" AFTER INSERT OR DELETE OR UPDATE ON "public"."transaction_allocations" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."enforce_transaction_allocations_integrity"();



CREATE OR REPLACE TRIGGER "enforce_transaction_reimbursements_target" BEFORE INSERT OR UPDATE ON "public"."transaction_reimbursements" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_reimbursement_target"();



CREATE OR REPLACE TRIGGER "guard_reimbursement_income_change" BEFORE DELETE OR UPDATE ON "public"."transactions" FOR EACH ROW WHEN (("old"."reimbursement_id" IS NOT NULL)) EXECUTE FUNCTION "public"."guard_reimbursement_income_transaction"();



CREATE OR REPLACE TRIGGER "guard_reimbursement_income_insert" BEFORE INSERT ON "public"."transactions" FOR EACH ROW WHEN (("new"."reimbursement_id" IS NOT NULL)) EXECUTE FUNCTION "public"."guard_reimbursement_income_transaction"();



CREATE OR REPLACE TRIGGER "guard_replenishment_links" BEFORE INSERT OR DELETE OR UPDATE ON "public"."transaction_allocations" FOR EACH ROW EXECUTE FUNCTION "public"."guard_replenishment_links"();



CREATE OR REPLACE TRIGGER "guard_replenishment_links" BEFORE INSERT OR DELETE OR UPDATE ON "public"."transaction_reimbursements" FOR EACH ROW EXECUTE FUNCTION "public"."guard_replenishment_links"();



CREATE OR REPLACE TRIGGER "guard_replenishment_links" BEFORE UPDATE ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "public"."guard_replenishment_links"();



CREATE OR REPLACE TRIGGER "maybe_close_monthly_budget_period_on_occurrence_status" AFTER UPDATE ON "public"."planned_item_occurrences" FOR EACH ROW WHEN ((("old"."status" = 'planned'::"public"."planned_item_occurrence_status") AND ("new"."status" <> 'planned'::"public"."planned_item_occurrence_status"))) EXECUTE FUNCTION "public"."maybe_close_monthly_budget_period"();



CREATE OR REPLACE TRIGGER "notes_before_write" BEFORE INSERT OR UPDATE ON "public"."notes" FOR EACH ROW EXECUTE FUNCTION "public"."notes_before_write"();



CREATE OR REPLACE TRIGGER "reassign_transactions_before_category_delete" BEFORE DELETE ON "public"."categories" FOR EACH ROW EXECUTE FUNCTION "public"."reassign_transactions_before_category_delete"();



CREATE OR REPLACE TRIGGER "route_monthly_budget_batch_after_update" AFTER UPDATE OF "transfer_count" ON "public"."monthly_budget_batches" FOR EACH ROW EXECUTE FUNCTION "public"."trigger_route_monthly_budget_batch"();



CREATE OR REPLACE TRIGGER "seed_categories_on_household_insert" AFTER INSERT ON "public"."households" FOR EACH ROW EXECUTE FUNCTION "public"."seed_categories_on_household_insert"();



CREATE OR REPLACE TRIGGER "set_account_valuations_updated_at" BEFORE UPDATE ON "public"."account_valuations" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_accounts_updated_at" BEFORE UPDATE ON "public"."accounts" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_app_feedback_updated_at" BEFORE UPDATE ON "public"."app_feedback" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_app_releases_updated_at" BEFORE UPDATE ON "public"."app_releases" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_budget_configs_updated_at" BEFORE UPDATE ON "public"."budget_configs" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_budget_rule_allocations_updated_at" BEFORE UPDATE ON "public"."budget_rule_allocations" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_budget_rules_updated_at" BEFORE UPDATE ON "public"."budget_rules" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_categories_updated_at" BEFORE UPDATE ON "public"."categories" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_dashboard_network_configs_updated_at" BEFORE UPDATE ON "public"."dashboard_network_configs" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_default_account_category" BEFORE INSERT ON "public"."accounts" FOR EACH ROW EXECUTE FUNCTION "public"."set_default_account_category"();



CREATE OR REPLACE TRIGGER "set_default_saving_pot_category" AFTER INSERT ON "public"."saving_pots" FOR EACH ROW EXECUTE FUNCTION "public"."set_default_saving_pot_category"();



CREATE OR REPLACE TRIGGER "set_feedback_email_outbox_updated_at" BEFORE UPDATE ON "public"."feedback_email_outbox" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_feedback_messages_updated_at" BEFORE UPDATE ON "public"."feedback_messages" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_households_updated_at" BEFORE UPDATE ON "public"."households" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_income_sources_updated_at" BEFORE UPDATE ON "public"."income_sources" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_merchant_aliases_updated_at" BEFORE UPDATE ON "public"."merchant_aliases" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_monthly_budget_periods_updated_at" BEFORE UPDATE ON "public"."monthly_budget_periods" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_monthly_budget_runs_updated_at" BEFORE UPDATE ON "public"."monthly_budget_runs" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_monthly_income_inputs_updated_at" BEFORE UPDATE ON "public"."monthly_income_inputs" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_notification_account_mappings_updated_at" BEFORE UPDATE ON "public"."notification_account_mappings" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_planned_item_destinations_updated_at" BEFORE UPDATE ON "public"."planned_item_destinations" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_planned_item_occurrence_destinations_updated_at" BEFORE UPDATE ON "public"."planned_item_occurrence_destinations" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_planned_item_occurrences_updated_at" BEFORE UPDATE ON "public"."planned_item_occurrences" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_planned_items_updated_at" BEFORE UPDATE ON "public"."planned_items" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_platform_admins_updated_at" BEFORE UPDATE ON "public"."platform_admins" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_profiles_updated_at" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_push_devices_updated_at" BEFORE UPDATE ON "public"."push_devices" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_recurring_expenses_updated_at" BEFORE UPDATE ON "public"."recurring_expenses" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_recurring_run_executions_updated_at" BEFORE UPDATE ON "public"."recurring_run_executions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_recurring_transactions_updated_at" BEFORE UPDATE ON "public"."recurring_transactions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_saving_pots_updated_at" BEFORE UPDATE ON "public"."saving_pots" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_transaction_allocations_updated_at" BEFORE UPDATE ON "public"."transaction_allocations" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_transaction_candidates_updated_at" BEFORE UPDATE ON "public"."transaction_candidates" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_transaction_reimbursements_updated_at" BEFORE UPDATE ON "public"."transaction_reimbursements" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_transaction_rules_updated_at" BEFORE UPDATE ON "public"."transaction_rules" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_transaction_splits_updated_at" BEFORE UPDATE ON "public"."transaction_splits" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_transaction_tags_updated_at" BEFORE UPDATE ON "public"."transaction_tags" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_transactions_updated_at" BEFORE UPDATE ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_updated_at_household_encryption_status" BEFORE UPDATE ON "public"."household_encryption_status" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_updated_at_user_keypairs" BEFORE UPDATE ON "public"."user_keypairs" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "set_web_push_subscriptions_updated_at" BEFORE UPDATE ON "public"."web_push_subscriptions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();



CREATE OR REPLACE TRIGGER "suggest_transfer_routings_after_write" AFTER INSERT OR UPDATE OF "account_id", "amount", "household_id", "reimbursement_id", "transaction_date", "transfer_group_id" ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "public"."trigger_suggest_transfer_routings"();



CREATE OR REPLACE TRIGGER "sync_reimbursement_income_transaction" AFTER INSERT OR UPDATE ON "public"."transaction_reimbursements" FOR EACH ROW EXECUTE FUNCTION "public"."sync_reimbursement_income_transaction"();



CREATE OR REPLACE TRIGGER "transaction_candidates_guard_update" BEFORE UPDATE ON "public"."transaction_candidates" FOR EACH ROW EXECUTE FUNCTION "public"."transaction_candidates_guard_update"();



CREATE OR REPLACE TRIGGER "transaction_suggestions_guard_write" BEFORE INSERT OR DELETE OR UPDATE ON "public"."transaction_suggestions" FOR EACH ROW EXECUTE FUNCTION "public"."guard_transaction_suggestion_write"();



CREATE OR REPLACE TRIGGER "validate_account_category" BEFORE INSERT OR UPDATE OF "category_id", "household_id" ON "public"."accounts" FOR EACH ROW EXECUTE FUNCTION "public"."validate_destination_category"();



CREATE OR REPLACE TRIGGER "validate_planned_item_destination" BEFORE INSERT OR UPDATE ON "public"."planned_item_destinations" FOR EACH ROW EXECUTE FUNCTION "public"."validate_planned_item_destination"();



CREATE OR REPLACE TRIGGER "validate_recurring_run_execution_household" BEFORE INSERT OR UPDATE OF "household_id", "recurring_transaction_id" ON "public"."recurring_run_executions" FOR EACH ROW EXECUTE FUNCTION "public"."validate_recurring_run_execution_household"();



CREATE OR REPLACE TRIGGER "validate_recurring_transaction_destinations" BEFORE INSERT OR UPDATE OF "household_id", "account_id", "category_id", "pot_id", "destination_account_id", "destination_pot_id" ON "public"."recurring_transactions" FOR EACH ROW EXECUTE FUNCTION "public"."validate_recurring_transaction_destinations"();



CREATE OR REPLACE TRIGGER "validate_saving_pot_category" BEFORE INSERT OR UPDATE OF "category_id", "household_id" ON "public"."saving_pots" FOR EACH ROW EXECUTE FUNCTION "public"."validate_destination_category"();



CREATE OR REPLACE TRIGGER "validate_transaction_recurring_execution_household" BEFORE INSERT OR UPDATE OF "household_id", "recurring_execution_id" ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "public"."validate_transaction_recurring_execution_household"();



ALTER TABLE ONLY "public"."account_reconciliations"
    ADD CONSTRAINT "account_reconciliations_account_household_fkey" FOREIGN KEY ("account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."account_reconciliations"
    ADD CONSTRAINT "account_reconciliations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."account_reconciliations"
    ADD CONSTRAINT "account_reconciliations_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."account_valuations"
    ADD CONSTRAINT "account_valuations_account_household_fkey" FOREIGN KEY ("account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."account_valuations"
    ADD CONSTRAINT "account_valuations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."account_valuations"
    ADD CONSTRAINT "account_valuations_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_owner_profile_id_fkey" FOREIGN KEY ("owner_profile_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."ai_usage_daily"
    ADD CONSTRAINT "ai_usage_daily_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."app_feedback"
    ADD CONSTRAINT "app_feedback_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "public"."platform_admins"("user_id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."app_feedback"
    ADD CONSTRAINT "app_feedback_resolved_in_release_id_fkey" FOREIGN KEY ("resolved_in_release_id") REFERENCES "public"."app_releases"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."app_feedback"
    ADD CONSTRAINT "app_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."app_notifications"
    ADD CONSTRAINT "app_notifications_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."app_notifications"
    ADD CONSTRAINT "app_notifications_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."app_releases"
    ADD CONSTRAINT "app_releases_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."attachments"
    ADD CONSTRAINT "attachments_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."attachments"
    ADD CONSTRAINT "attachments_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."budget_configs"
    ADD CONSTRAINT "budget_configs_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."budget_rule_allocations"
    ADD CONSTRAINT "budget_rule_allocations_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."budget_rule_allocations"
    ADD CONSTRAINT "budget_rule_allocations_destination_account_id_fkey" FOREIGN KEY ("destination_account_id") REFERENCES "public"."accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."budget_rule_allocations"
    ADD CONSTRAINT "budget_rule_allocations_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "public"."budget_rules"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."budget_rules"
    ADD CONSTRAINT "budget_rules_budget_config_id_fkey" FOREIGN KEY ("budget_config_id") REFERENCES "public"."budget_configs"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."budget_rules"
    ADD CONSTRAINT "budget_rules_owner_member_id_fkey" FOREIGN KEY ("owner_member_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."budget_rules"
    ADD CONSTRAINT "budget_rules_source_account_id_fkey" FOREIGN KEY ("source_account_id") REFERENCES "public"."accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."category_budgets"
    ADD CONSTRAINT "category_budgets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."category_budgets"
    ADD CONSTRAINT "category_budgets_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."category_budgets"
    ADD CONSTRAINT "category_budgets_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."dashboard_network_configs"
    ADD CONSTRAINT "dashboard_network_configs_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_attachments"
    ADD CONSTRAINT "feedback_attachments_feedback_id_fkey" FOREIGN KEY ("feedback_id") REFERENCES "public"."app_feedback"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_attachments"
    ADD CONSTRAINT "feedback_attachments_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "public"."feedback_messages"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_attachments"
    ADD CONSTRAINT "feedback_attachments_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_email_attempts"
    ADD CONSTRAINT "feedback_email_attempts_outbox_id_fkey" FOREIGN KEY ("outbox_id") REFERENCES "public"."feedback_email_outbox"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_email_outbox"
    ADD CONSTRAINT "feedback_email_outbox_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_events"
    ADD CONSTRAINT "feedback_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."feedback_events"
    ADD CONSTRAINT "feedback_events_feedback_id_fkey" FOREIGN KEY ("feedback_id") REFERENCES "public"."app_feedback"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_messages"
    ADD CONSTRAINT "feedback_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_messages"
    ADD CONSTRAINT "feedback_messages_feedback_id_fkey" FOREIGN KEY ("feedback_id") REFERENCES "public"."app_feedback"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_rate_limit_events"
    ADD CONSTRAINT "feedback_rate_limit_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_rpc_requests"
    ADD CONSTRAINT "feedback_rpc_requests_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."household_encryption_status"
    ADD CONSTRAINT "household_encryption_status_enabled_by_fkey" FOREIGN KEY ("enabled_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."household_encryption_status"
    ADD CONSTRAINT "household_encryption_status_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."household_invitations"
    ADD CONSTRAINT "household_invitations_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."household_key_wraps"
    ADD CONSTRAINT "household_key_wraps_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."household_key_wraps"
    ADD CONSTRAINT "household_key_wraps_member_user_id_fkey" FOREIGN KEY ("member_user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."household_key_wraps"
    ADD CONSTRAINT "household_key_wraps_wrapped_by_user_id_fkey" FOREIGN KEY ("wrapped_by_user_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."household_members"
    ADD CONSTRAINT "household_members_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."household_members"
    ADD CONSTRAINT "household_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."households"
    ADD CONSTRAINT "households_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."income_sources"
    ADD CONSTRAINT "income_sources_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."income_sources"
    ADD CONSTRAINT "income_sources_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."income_sources"
    ADD CONSTRAINT "income_sources_destination_account_id_fkey" FOREIGN KEY ("destination_account_id") REFERENCES "public"."accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."income_sources"
    ADD CONSTRAINT "income_sources_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."income_sources"
    ADD CONSTRAINT "income_sources_owner_member_id_fkey" FOREIGN KEY ("owner_member_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."invitation_email_logs"
    ADD CONSTRAINT "invitation_email_logs_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invitation_email_logs"
    ADD CONSTRAINT "invitation_email_logs_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."merchant_aliases"
    ADD CONSTRAINT "merchant_aliases_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."merchant_aliases"
    ADD CONSTRAINT "merchant_aliases_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."monthly_budget_batches"
    ADD CONSTRAINT "monthly_budget_batches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."monthly_budget_batches"
    ADD CONSTRAINT "monthly_budget_batches_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."monthly_budget_batches"
    ADD CONSTRAINT "monthly_budget_batches_undone_by_fkey" FOREIGN KEY ("undone_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."monthly_budget_periods"
    ADD CONSTRAINT "monthly_budget_periods_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."monthly_budget_periods"
    ADD CONSTRAINT "monthly_budget_periods_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."monthly_budget_runs"
    ADD CONSTRAINT "monthly_budget_runs_budget_config_id_fkey" FOREIGN KEY ("budget_config_id") REFERENCES "public"."budget_configs"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."monthly_budget_runs"
    ADD CONSTRAINT "monthly_budget_runs_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."monthly_income_inputs"
    ADD CONSTRAINT "monthly_income_inputs_cash_account_id_fkey" FOREIGN KEY ("cash_account_id") REFERENCES "public"."accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."monthly_income_inputs"
    ADD CONSTRAINT "monthly_income_inputs_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."monthly_income_inputs"
    ADD CONSTRAINT "monthly_income_inputs_income_source_id_fkey" FOREIGN KEY ("income_source_id") REFERENCES "public"."income_sources"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."monthly_income_inputs"
    ADD CONSTRAINT "monthly_income_inputs_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."monthly_income_inputs"
    ADD CONSTRAINT "monthly_income_inputs_monthly_budget_run_id_fkey" FOREIGN KEY ("monthly_budget_run_id") REFERENCES "public"."monthly_budget_runs"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notes"
    ADD CONSTRAINT "notes_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notes"
    ADD CONSTRAINT "notes_owner_profile_id_fkey" FOREIGN KEY ("owner_profile_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notification_account_mappings"
    ADD CONSTRAINT "notification_account_mappings_account_household_fkey" FOREIGN KEY ("account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notification_account_mappings"
    ADD CONSTRAINT "notification_account_mappings_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notification_account_mappings"
    ADD CONSTRAINT "notification_account_mappings_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."planned_item_destinations"
    ADD CONSTRAINT "planned_item_destinations_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."planned_item_destinations"
    ADD CONSTRAINT "planned_item_destinations_destination_account_id_fkey" FOREIGN KEY ("destination_account_id") REFERENCES "public"."accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."planned_item_destinations"
    ADD CONSTRAINT "planned_item_destinations_planned_item_id_fkey" FOREIGN KEY ("planned_item_id") REFERENCES "public"."planned_items"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."planned_item_matches"
    ADD CONSTRAINT "planned_item_matches_matched_by_fkey" FOREIGN KEY ("matched_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."planned_item_matches"
    ADD CONSTRAINT "planned_item_matches_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "public"."planned_item_occurrences"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."planned_item_matches"
    ADD CONSTRAINT "planned_item_matches_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."planned_item_occurrence_destinations"
    ADD CONSTRAINT "planned_item_occurrence_destin_planned_item_destination_id_fkey" FOREIGN KEY ("planned_item_destination_id") REFERENCES "public"."planned_item_destinations"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."planned_item_occurrence_destinations"
    ADD CONSTRAINT "planned_item_occurrence_destination_destination_account_id_fkey" FOREIGN KEY ("destination_account_id") REFERENCES "public"."accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."planned_item_occurrence_destinations"
    ADD CONSTRAINT "planned_item_occurrence_destinations_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."planned_item_occurrence_destinations"
    ADD CONSTRAINT "planned_item_occurrence_destinations_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "public"."planned_item_occurrences"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."planned_item_occurrences"
    ADD CONSTRAINT "planned_item_occurrences_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."planned_item_occurrences"
    ADD CONSTRAINT "planned_item_occurrences_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."planned_item_occurrences"
    ADD CONSTRAINT "planned_item_occurrences_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."planned_item_occurrences"
    ADD CONSTRAINT "planned_item_occurrences_planned_item_id_fkey" FOREIGN KEY ("planned_item_id") REFERENCES "public"."planned_items"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."planned_item_occurrences"
    ADD CONSTRAINT "planned_item_occurrences_source_account_id_fkey" FOREIGN KEY ("source_account_id") REFERENCES "public"."accounts"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."planned_items"
    ADD CONSTRAINT "planned_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."planned_items"
    ADD CONSTRAINT "planned_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."planned_items"
    ADD CONSTRAINT "planned_items_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."planned_items"
    ADD CONSTRAINT "planned_items_owner_member_id_fkey" FOREIGN KEY ("owner_member_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."planned_items"
    ADD CONSTRAINT "planned_items_source_account_id_fkey" FOREIGN KEY ("source_account_id") REFERENCES "public"."accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."platform_admins"
    ADD CONSTRAINT "platform_admins_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."platform_admins"
    ADD CONSTRAINT "platform_admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_default_household_id_fkey" FOREIGN KEY ("default_household_id") REFERENCES "public"."households"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."push_devices"
    ADD CONSTRAINT "push_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recurring_expense_matches"
    ADD CONSTRAINT "recurring_expense_matches_matched_by_fkey" FOREIGN KEY ("matched_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."recurring_expense_matches"
    ADD CONSTRAINT "recurring_expense_matches_recurring_expense_id_fkey" FOREIGN KEY ("recurring_expense_id") REFERENCES "public"."recurring_expenses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recurring_expense_matches"
    ADD CONSTRAINT "recurring_expense_matches_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recurring_expenses"
    ADD CONSTRAINT "recurring_expenses_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."recurring_expenses"
    ADD CONSTRAINT "recurring_expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."recurring_expenses"
    ADD CONSTRAINT "recurring_expenses_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."recurring_expenses"
    ADD CONSTRAINT "recurring_expenses_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recurring_run_executions"
    ADD CONSTRAINT "recurring_run_executions_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recurring_run_executions"
    ADD CONSTRAINT "recurring_run_executions_recurring_transaction_id_fkey" FOREIGN KEY ("recurring_transaction_id") REFERENCES "public"."recurring_transactions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recurring_transactions"
    ADD CONSTRAINT "recurring_transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recurring_transactions"
    ADD CONSTRAINT "recurring_transactions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."recurring_transactions"
    ADD CONSTRAINT "recurring_transactions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."recurring_transactions"
    ADD CONSTRAINT "recurring_transactions_destination_account_id_fkey" FOREIGN KEY ("destination_account_id") REFERENCES "public"."accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."recurring_transactions"
    ADD CONSTRAINT "recurring_transactions_destination_pot_id_fkey" FOREIGN KEY ("destination_pot_id") REFERENCES "public"."saving_pots"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."recurring_transactions"
    ADD CONSTRAINT "recurring_transactions_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recurring_transactions"
    ADD CONSTRAINT "recurring_transactions_pot_id_fkey" FOREIGN KEY ("pot_id") REFERENCES "public"."saving_pots"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."replenishment_allocations"
    ADD CONSTRAINT "replenishment_allocations_account_fkey" FOREIGN KEY ("expense_account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."replenishment_allocations"
    ADD CONSTRAINT "replenishment_allocations_expense_fkey" FOREIGN KEY ("expense_id", "household_id") REFERENCES "public"."transactions"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."replenishment_allocations"
    ADD CONSTRAINT "replenishment_allocations_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."replenishment_allocations"
    ADD CONSTRAINT "replenishment_allocations_leg_fkey" FOREIGN KEY ("inbound_leg_id", "household_id") REFERENCES "public"."transactions"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."saving_pot_accounts"
    ADD CONSTRAINT "saving_pot_accounts_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."saving_pot_accounts"
    ADD CONSTRAINT "saving_pot_accounts_pot_id_fkey" FOREIGN KEY ("pot_id") REFERENCES "public"."saving_pots"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."saving_pots"
    ADD CONSTRAINT "saving_pots_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."saving_pots"
    ADD CONSTRAINT "saving_pots_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."saving_pots"
    ADD CONSTRAINT "saving_pots_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_allocations"
    ADD CONSTRAINT "transaction_allocations_account_id_household_id_fkey" FOREIGN KEY ("account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_allocations"
    ADD CONSTRAINT "transaction_allocations_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_allocations"
    ADD CONSTRAINT "transaction_allocations_original_account_household_fk" FOREIGN KEY ("original_account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_allocations"
    ADD CONSTRAINT "transaction_allocations_original_pot_household_fk" FOREIGN KEY ("original_pot_id", "household_id") REFERENCES "public"."saving_pots"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_allocations"
    ADD CONSTRAINT "transaction_allocations_pot_id_household_id_fkey" FOREIGN KEY ("pot_id", "household_id") REFERENCES "public"."saving_pots"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_allocations"
    ADD CONSTRAINT "transaction_allocations_transaction_id_household_id_fkey" FOREIGN KEY ("transaction_id", "household_id") REFERENCES "public"."transactions"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_candidates"
    ADD CONSTRAINT "transaction_candidates_account_household_fkey" FOREIGN KEY ("account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE SET NULL ("account_id");



ALTER TABLE ONLY "public"."transaction_candidates"
    ADD CONSTRAINT "transaction_candidates_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transaction_candidates"
    ADD CONSTRAINT "transaction_candidates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_candidates"
    ADD CONSTRAINT "transaction_candidates_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_candidates"
    ADD CONSTRAINT "transaction_candidates_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "public"."transaction_import_batches"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transaction_import_batches"
    ADD CONSTRAINT "transaction_import_batches_account_household_fkey" FOREIGN KEY ("account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_import_batches"
    ADD CONSTRAINT "transaction_import_batches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_import_batches"
    ADD CONSTRAINT "transaction_import_batches_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_intelligence_cache"
    ADD CONSTRAINT "transaction_intelligence_cache_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_reimbursements"
    ADD CONSTRAINT "transaction_reimbursements_account_household_fk" FOREIGN KEY ("account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_reimbursements"
    ADD CONSTRAINT "transaction_reimbursements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_reimbursements"
    ADD CONSTRAINT "transaction_reimbursements_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_reimbursements"
    ADD CONSTRAINT "transaction_reimbursements_pot_household_fk" FOREIGN KEY ("pot_id", "household_id") REFERENCES "public"."saving_pots"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_reimbursements"
    ADD CONSTRAINT "transaction_reimbursements_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_rules"
    ADD CONSTRAINT "transaction_rules_account_id_household_id_fkey" FOREIGN KEY ("account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_rules"
    ADD CONSTRAINT "transaction_rules_category_id_household_id_fkey" FOREIGN KEY ("category_id", "household_id") REFERENCES "public"."categories"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_rules"
    ADD CONSTRAINT "transaction_rules_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_rules"
    ADD CONSTRAINT "transaction_rules_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_splits"
    ADD CONSTRAINT "transaction_splits_category_id_household_id_fkey" FOREIGN KEY ("category_id", "household_id") REFERENCES "public"."categories"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_splits"
    ADD CONSTRAINT "transaction_splits_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_splits"
    ADD CONSTRAINT "transaction_splits_transaction_id_household_id_fkey" FOREIGN KEY ("transaction_id", "household_id") REFERENCES "public"."transactions"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_suggestions"
    ADD CONSTRAINT "transaction_suggestions_candidate_fkey" FOREIGN KEY ("candidate_id", "household_id") REFERENCES "public"."transaction_candidates"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_suggestions"
    ADD CONSTRAINT "transaction_suggestions_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_suggestions"
    ADD CONSTRAINT "transaction_suggestions_transaction_fkey" FOREIGN KEY ("transaction_id", "household_id") REFERENCES "public"."transactions"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_tag_assignments"
    ADD CONSTRAINT "transaction_tag_assignments_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_tag_assignments"
    ADD CONSTRAINT "transaction_tag_assignments_tag_id_household_id_fkey" FOREIGN KEY ("tag_id", "household_id") REFERENCES "public"."transaction_tags"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_tag_assignments"
    ADD CONSTRAINT "transaction_tag_assignments_transaction_id_household_id_fkey" FOREIGN KEY ("transaction_id", "household_id") REFERENCES "public"."transactions"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_tags"
    ADD CONSTRAINT "transaction_tags_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transaction_tags"
    ADD CONSTRAINT "transaction_tags_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_generated_by_rule_id_fkey" FOREIGN KEY ("generated_by_rule_id") REFERENCES "public"."budget_rules"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_import_batch_household_fkey" FOREIGN KEY ("import_batch_id", "household_id") REFERENCES "public"."transaction_import_batches"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_monthly_budget_batch_id_fkey" FOREIGN KEY ("monthly_budget_batch_id") REFERENCES "public"."monthly_budget_batches"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_monthly_budget_run_id_fkey" FOREIGN KEY ("monthly_budget_run_id") REFERENCES "public"."monthly_budget_runs"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_original_account_household_fk" FOREIGN KEY ("original_account_id", "household_id") REFERENCES "public"."accounts"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_original_pot_household_fk" FOREIGN KEY ("original_pot_id", "household_id") REFERENCES "public"."saving_pots"("id", "household_id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_planned_item_occurrence_destination_id_fkey" FOREIGN KEY ("planned_item_occurrence_destination_id") REFERENCES "public"."planned_item_occurrence_destinations"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_planned_item_occurrence_id_fkey" FOREIGN KEY ("planned_item_occurrence_id") REFERENCES "public"."planned_item_occurrences"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_pot_id_fkey" FOREIGN KEY ("pot_id") REFERENCES "public"."saving_pots"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_recurring_execution_id_fkey" FOREIGN KEY ("recurring_execution_id") REFERENCES "public"."recurring_run_executions"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_reimbursement_household_fk" FOREIGN KEY ("reimbursement_id", "household_id") REFERENCES "public"."transaction_reimbursements"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transfer_routings"
    ADD CONSTRAINT "transfer_routings_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transfer_routings"
    ADD CONSTRAINT "transfer_routings_inbound_fkey" FOREIGN KEY ("inbound_leg_id", "household_id") REFERENCES "public"."transactions"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transfer_routings"
    ADD CONSTRAINT "transfer_routings_outbound_fkey" FOREIGN KEY ("outbound_leg_id", "household_id") REFERENCES "public"."transactions"("id", "household_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_ai_credentials"
    ADD CONSTRAINT "user_ai_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_ai_settings"
    ADD CONSTRAINT "user_ai_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_keypairs"
    ADD CONSTRAINT "user_keypairs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."web_push_subscriptions"
    ADD CONSTRAINT "web_push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



CREATE POLICY "Admins can insert invitation email logs" ON "public"."invitation_email_logs" FOR INSERT WITH CHECK (("public"."is_household_admin"("household_id", "auth"."uid"()) AND ("requested_by" = "auth"."uid"())));



CREATE POLICY "Admins can manage budget configs" ON "public"."budget_configs" USING ("public"."is_household_admin"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_admin"("household_id", "auth"."uid"()));



CREATE POLICY "Admins can manage budget rule allocations" ON "public"."budget_rule_allocations" USING ((EXISTS ( SELECT 1
   FROM ("public"."budget_rules" "br"
     JOIN "public"."budget_configs" "bc" ON (("bc"."id" = "br"."budget_config_id")))
  WHERE (("br"."id" = "budget_rule_allocations"."rule_id") AND "public"."is_household_admin"("bc"."household_id", "auth"."uid"()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM ("public"."budget_rules" "br"
     JOIN "public"."budget_configs" "bc" ON (("bc"."id" = "br"."budget_config_id")))
  WHERE (("br"."id" = "budget_rule_allocations"."rule_id") AND "public"."is_household_admin"("bc"."household_id", "auth"."uid"())))));



CREATE POLICY "Admins can manage budget rules" ON "public"."budget_rules" USING ((EXISTS ( SELECT 1
   FROM "public"."budget_configs" "bc"
  WHERE (("bc"."id" = "budget_rules"."budget_config_id") AND "public"."is_household_admin"("bc"."household_id", "auth"."uid"()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."budget_configs" "bc"
  WHERE (("bc"."id" = "budget_rules"."budget_config_id") AND "public"."is_household_admin"("bc"."household_id", "auth"."uid"())))));



CREATE POLICY "Admins can manage household members" ON "public"."household_members" USING ("public"."is_household_admin"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_admin"("household_id", "auth"."uid"()));



CREATE POLICY "Admins can manage invitations" ON "public"."household_invitations" USING ("public"."is_household_admin"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_admin"("household_id", "auth"."uid"()));



CREATE POLICY "Admins can manage monthly budget periods" ON "public"."monthly_budget_periods" USING ("public"."is_household_admin"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_admin"("household_id", "auth"."uid"()));



CREATE POLICY "Admins can manage monthly budget runs" ON "public"."monthly_budget_runs" USING ("public"."is_household_admin"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_admin"("household_id", "auth"."uid"()));



CREATE POLICY "Admins can manage monthly income inputs" ON "public"."monthly_income_inputs" USING ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget_runs" "mbr"
  WHERE (("mbr"."id" = "monthly_income_inputs"."monthly_budget_run_id") AND "public"."is_household_admin"("mbr"."household_id", "auth"."uid"()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget_runs" "mbr"
  WHERE (("mbr"."id" = "monthly_income_inputs"."monthly_budget_run_id") AND "public"."is_household_admin"("mbr"."household_id", "auth"."uid"())))));



CREATE POLICY "Admins can manage planned item destinations" ON "public"."planned_item_destinations" USING ((EXISTS ( SELECT 1
   FROM "public"."planned_items" "pi"
  WHERE (("pi"."id" = "planned_item_destinations"."planned_item_id") AND "public"."is_household_admin"("pi"."household_id", "auth"."uid"()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."planned_items" "pi"
  WHERE (("pi"."id" = "planned_item_destinations"."planned_item_id") AND "public"."is_household_admin"("pi"."household_id", "auth"."uid"())))));



CREATE POLICY "Admins can manage planned item matches" ON "public"."planned_item_matches" USING ((EXISTS ( SELECT 1
   FROM "public"."planned_item_occurrences" "o"
  WHERE (("o"."id" = "planned_item_matches"."occurrence_id") AND "public"."is_household_admin"("o"."household_id", "auth"."uid"()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."planned_item_occurrences" "o"
  WHERE (("o"."id" = "planned_item_matches"."occurrence_id") AND "public"."is_household_admin"("o"."household_id", "auth"."uid"())))));



CREATE POLICY "Admins can manage planned item occurrence destinations" ON "public"."planned_item_occurrence_destinations" USING ((EXISTS ( SELECT 1
   FROM "public"."planned_item_occurrences" "o"
  WHERE (("o"."id" = "planned_item_occurrence_destinations"."occurrence_id") AND "public"."is_household_admin"("o"."household_id", "auth"."uid"()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."planned_item_occurrences" "o"
  WHERE (("o"."id" = "planned_item_occurrence_destinations"."occurrence_id") AND "public"."is_household_admin"("o"."household_id", "auth"."uid"())))));



CREATE POLICY "Admins can manage planned item occurrences" ON "public"."planned_item_occurrences" USING ("public"."is_household_admin"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_admin"("household_id", "auth"."uid"()));



CREATE POLICY "Admins can manage planned items" ON "public"."planned_items" USING ("public"."is_household_admin"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_admin"("household_id", "auth"."uid"()));



CREATE POLICY "Admins can update invitation email logs" ON "public"."invitation_email_logs" FOR UPDATE USING ("public"."is_household_admin"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_admin"("household_id", "auth"."uid"()));



CREATE POLICY "Admins can view invitation email logs" ON "public"."invitation_email_logs" FOR SELECT USING ("public"."is_household_admin"("household_id", "auth"."uid"()));



CREATE POLICY "Authenticated users can view published releases" ON "public"."app_releases" FOR SELECT TO "authenticated" USING (("is_active" OR "public"."is_platform_admin"()));



CREATE POLICY "Authors and admins can view feedback" ON "public"."app_feedback" FOR SELECT TO "authenticated" USING ((("user_id" = "auth"."uid"()) OR "public"."is_platform_admin"()));



CREATE POLICY "Authors and admins can view feedback attachments" ON "public"."feedback_attachments" FOR SELECT TO "authenticated" USING (("public"."is_platform_admin"() OR (EXISTS ( SELECT 1
   FROM "public"."app_feedback" "f"
  WHERE (("f"."id" = "feedback_attachments"."feedback_id") AND ("f"."user_id" = "auth"."uid"()))))));



CREATE POLICY "Authors can create their own notes" ON "public"."notes" FOR INSERT TO "authenticated" WITH CHECK ((("owner_profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Authors can delete their own notes" ON "public"."notes" FOR DELETE TO "authenticated" USING ((("owner_profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Authors can update their own notes" ON "public"."notes" FOR UPDATE TO "authenticated" USING ((("owner_profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")))) WITH CHECK ((("owner_profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Authors can view their own notes" ON "public"."notes" FOR SELECT TO "authenticated" USING ((("owner_profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Capturers can delete their own transaction candidates" ON "public"."transaction_candidates" FOR DELETE TO "authenticated" USING ((("created_by" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Household members can add account valuations" ON "public"."account_valuations" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Household members can delete account valuations" ON "public"."account_valuations" FOR DELETE TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Household members can update account valuations" ON "public"."account_valuations" FOR UPDATE TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Household members can view account valuations" ON "public"."account_valuations" FOR SELECT TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Members can create account reconciliations" ON "public"."account_reconciliations" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND ("created_by" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."accounts" "a"
  WHERE (("a"."id" = "account_reconciliations"."account_id") AND ("a"."household_id" = "account_reconciliations"."household_id"))))));



CREATE POLICY "Members can create transaction import batches" ON "public"."transaction_import_batches" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND ("created_by" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."accounts" "a"
  WHERE (("a"."id" = "transaction_import_batches"."account_id") AND ("a"."household_id" = "transaction_import_batches"."household_id"))))));



CREATE POLICY "Members can delete account reconciliations" ON "public"."account_reconciliations" FOR DELETE TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Members can manage accounts" ON "public"."accounts" USING ("public"."is_household_member"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can manage attachments" ON "public"."attachments" USING ((EXISTS ( SELECT 1
   FROM "public"."transactions" "t"
  WHERE (("t"."id" = "attachments"."transaction_id") AND "public"."is_household_member"("t"."household_id", "auth"."uid"()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."transactions" "t"
  WHERE (("t"."id" = "attachments"."transaction_id") AND "public"."is_household_member"("t"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can manage categories" ON "public"."categories" USING ("public"."is_household_member"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can manage category budgets" ON "public"."category_budgets" USING ("public"."is_household_member"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can manage income sources" ON "public"."income_sources" USING ("public"."is_household_member"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can manage merchant aliases" ON "public"."merchant_aliases" TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Members can manage recurring expense matches" ON "public"."recurring_expense_matches" USING ((EXISTS ( SELECT 1
   FROM "public"."recurring_expenses" "re"
  WHERE (("re"."id" = "recurring_expense_matches"."recurring_expense_id") AND "public"."is_household_member"("re"."household_id", "auth"."uid"()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."recurring_expenses" "re"
  WHERE (("re"."id" = "recurring_expense_matches"."recurring_expense_id") AND "public"."is_household_member"("re"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can manage recurring expenses" ON "public"."recurring_expenses" USING ("public"."is_household_member"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can manage recurring transactions" ON "public"."recurring_transactions" USING ("public"."is_household_member"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can manage reimbursements" ON "public"."transaction_reimbursements" USING ("public"."is_household_member"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can manage saving pot accounts" ON "public"."saving_pot_accounts" USING ((EXISTS ( SELECT 1
   FROM ("public"."saving_pots" "sp"
     JOIN "public"."accounts" "a" ON (("a"."id" = "saving_pot_accounts"."account_id")))
  WHERE (("sp"."id" = "saving_pot_accounts"."pot_id") AND ("sp"."household_id" = "a"."household_id") AND "public"."is_household_member"("sp"."household_id", "auth"."uid"()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM ("public"."saving_pots" "sp"
     JOIN "public"."accounts" "a" ON (("a"."id" = "saving_pot_accounts"."account_id")))
  WHERE (("sp"."id" = "saving_pot_accounts"."pot_id") AND ("sp"."household_id" = "a"."household_id") AND "public"."is_household_member"("sp"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can manage saving pots" ON "public"."saving_pots" USING ("public"."is_household_member"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can manage transaction allocations" ON "public"."transaction_allocations" TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."transactions" "t"
  WHERE (("t"."id" = "transaction_allocations"."transaction_id") AND ("t"."household_id" = "transaction_allocations"."household_id"))))));



CREATE POLICY "Members can manage transaction rules" ON "public"."transaction_rules" TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND (("account_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."accounts" "a"
  WHERE (("a"."id" = "transaction_rules"."account_id") AND ("a"."household_id" = "transaction_rules"."household_id"))))) AND (("category_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."categories" "c"
  WHERE (("c"."id" = "transaction_rules"."category_id") AND ("c"."household_id" = "transaction_rules"."household_id")))))));



CREATE POLICY "Members can manage transaction splits" ON "public"."transaction_splits" TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."transactions" "t"
  WHERE (("t"."id" = "transaction_splits"."transaction_id") AND ("t"."household_id" = "transaction_splits"."household_id")))) AND (("category_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."categories" "c"
  WHERE (("c"."id" = "transaction_splits"."category_id") AND ("c"."household_id" = "transaction_splits"."household_id")))))));



CREATE POLICY "Members can manage transaction tag assignments" ON "public"."transaction_tag_assignments" TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."transactions" "t"
  WHERE (("t"."id" = "transaction_tag_assignments"."transaction_id") AND ("t"."household_id" = "transaction_tag_assignments"."household_id"))))));



CREATE POLICY "Members can manage transaction tags" ON "public"."transaction_tags" TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Members can manage transactions" ON "public"."transactions" USING ("public"."is_household_member"("household_id", "auth"."uid"())) WITH CHECK ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can review the transaction candidates they may act on" ON "public"."transaction_candidates" FOR UPDATE TO "authenticated" USING ("public"."can_act_on_transaction_candidate"("household_id", "created_by", "account_id")) WITH CHECK (("public"."can_act_on_transaction_candidate"("household_id", "created_by", "account_id") AND "public"."is_usable_capture_account"("household_id", "account_id")));



CREATE POLICY "Members can update transaction import batches" ON "public"."transaction_import_batches" FOR UPDATE TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."accounts" "a"
  WHERE (("a"."id" = "transaction_import_batches"."account_id") AND ("a"."household_id" = "transaction_import_batches"."household_id"))))));



CREATE POLICY "Members can upload their own transaction candidates" ON "public"."transaction_candidates" FOR INSERT TO "authenticated" WITH CHECK ((("created_by" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_usable_capture_account"("household_id", "account_id")));



CREATE POLICY "Members can view account reconciliations" ON "public"."account_reconciliations" FOR SELECT TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Members can view accounts" ON "public"."accounts" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view active budget rules" ON "public"."budget_rules" FOR SELECT USING ((("deleted_at" IS NULL) AND (EXISTS ( SELECT 1
   FROM "public"."budget_configs" "bc"
  WHERE (("bc"."id" = "budget_rules"."budget_config_id") AND "public"."is_household_member"("bc"."household_id", "auth"."uid"()))))));



CREATE POLICY "Members can view attachments" ON "public"."attachments" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."transactions" "t"
  WHERE (("t"."id" = "attachments"."transaction_id") AND "public"."is_household_member"("t"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can view audit logs" ON "public"."audit_logs" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view budget configs" ON "public"."budget_configs" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view budget rule allocations" ON "public"."budget_rule_allocations" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM ("public"."budget_rules" "br"
     JOIN "public"."budget_configs" "bc" ON (("bc"."id" = "br"."budget_config_id")))
  WHERE (("br"."id" = "budget_rule_allocations"."rule_id") AND ("br"."deleted_at" IS NULL) AND "public"."is_household_member"("bc"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can view categories" ON "public"."categories" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view category budgets" ON "public"."category_budgets" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view household" ON "public"."households" FOR SELECT USING ("public"."is_household_member"("id", "auth"."uid"()));



CREATE POLICY "Members can view household members" ON "public"."household_members" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view household profiles" ON "public"."profiles" FOR SELECT USING ((("auth"."uid"() = "id") OR (EXISTS ( SELECT 1
   FROM ("public"."household_members" "hm_viewer"
     JOIN "public"."household_members" "hm_target" ON ((("hm_target"."household_id" = "hm_viewer"."household_id") AND ("hm_target"."status" = 'accepted'::"public"."household_member_status"))))
  WHERE (("hm_viewer"."user_id" = "auth"."uid"()) AND ("hm_viewer"."status" = 'accepted'::"public"."household_member_status") AND ("hm_target"."user_id" = "profiles"."id"))))));



CREATE POLICY "Members can view income sources" ON "public"."income_sources" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view invitations" ON "public"."household_invitations" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view monthly budget batches" ON "public"."monthly_budget_batches" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view monthly budget periods" ON "public"."monthly_budget_periods" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view monthly budget runs" ON "public"."monthly_budget_runs" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view monthly income inputs" ON "public"."monthly_income_inputs" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."monthly_budget_runs" "mbr"
  WHERE (("mbr"."id" = "monthly_income_inputs"."monthly_budget_run_id") AND "public"."is_household_member"("mbr"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can view planned item destinations" ON "public"."planned_item_destinations" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."planned_items" "pi"
  WHERE (("pi"."id" = "planned_item_destinations"."planned_item_id") AND "public"."is_household_member"("pi"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can view planned item matches" ON "public"."planned_item_matches" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."planned_item_occurrences" "o"
  WHERE (("o"."id" = "planned_item_matches"."occurrence_id") AND "public"."is_household_member"("o"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can view planned item occurrence destinations" ON "public"."planned_item_occurrence_destinations" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."planned_item_occurrences" "o"
  WHERE (("o"."id" = "planned_item_occurrence_destinations"."occurrence_id") AND "public"."is_household_member"("o"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can view planned item occurrences" ON "public"."planned_item_occurrences" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view planned items" ON "public"."planned_items" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view recurring expense matches" ON "public"."recurring_expense_matches" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."recurring_expenses" "re"
  WHERE (("re"."id" = "recurring_expense_matches"."recurring_expense_id") AND "public"."is_household_member"("re"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can view recurring expenses" ON "public"."recurring_expenses" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view recurring run executions" ON "public"."recurring_run_executions" FOR SELECT TO "authenticated" USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view recurring transactions" ON "public"."recurring_transactions" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view reimbursements" ON "public"."transaction_reimbursements" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view replenishment allocations" ON "public"."replenishment_allocations" FOR SELECT USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Members can view saving pot accounts" ON "public"."saving_pot_accounts" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM ("public"."saving_pots" "sp"
     JOIN "public"."accounts" "a" ON (("a"."id" = "saving_pot_accounts"."account_id")))
  WHERE (("sp"."id" = "saving_pot_accounts"."pot_id") AND ("sp"."household_id" = "a"."household_id") AND "public"."is_household_member"("sp"."household_id", "auth"."uid"())))));



CREATE POLICY "Members can view saving pots" ON "public"."saving_pots" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view the transaction candidates they may act on" ON "public"."transaction_candidates" FOR SELECT TO "authenticated" USING ("public"."can_act_on_transaction_candidate"("household_id", "created_by", "account_id"));



CREATE POLICY "Members can view transaction import batches" ON "public"."transaction_import_batches" FOR SELECT TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Members can view transactions" ON "public"."transactions" FOR SELECT USING ("public"."is_household_member"("household_id", "auth"."uid"()));



CREATE POLICY "Members can view transfer routings" ON "public"."transfer_routings" FOR SELECT USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Members create deterministic suggestions" ON "public"."transaction_suggestions" FOR INSERT WITH CHECK (("public"."can_view_transaction_suggestion"("household_id", "candidate_id") AND ("created_by" = ( SELECT "auth"."uid"() AS "uid")) AND ("origin" = ANY (ARRAY['rule'::"text", 'history'::"text", 'deterministic'::"text"])) AND ("status" = 'pending'::"text") AND ("decided_by" IS NULL) AND ("decided_at" IS NULL) AND ("model" IS NULL) AND ("prompt_version" IS NULL)));



CREATE POLICY "Members decide suggestions" ON "public"."transaction_suggestions" FOR UPDATE USING (("public"."can_view_transaction_suggestion"("household_id", "candidate_id") AND ("status" = 'pending'::"text"))) WITH CHECK (("public"."can_view_transaction_suggestion"("household_id", "candidate_id") AND ("status" = ANY (ARRAY['accepted'::"text", 'rejected'::"text"])) AND ("decided_by" = ( SELECT "auth"."uid"() AS "uid")) AND ("decided_at" IS NOT NULL)));



CREATE POLICY "Members view transaction suggestions" ON "public"."transaction_suggestions" FOR SELECT USING ("public"."can_view_transaction_suggestion"("household_id", "candidate_id"));



CREATE POLICY "Owners can create notification account mappings to their or sha" ON "public"."notification_account_mappings" FOR INSERT TO "authenticated" WITH CHECK ((("profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."accounts" "a"
  WHERE (("a"."id" = "notification_account_mappings"."account_id") AND ("a"."household_id" = "notification_account_mappings"."household_id") AND (NOT "a"."is_archived") AND (("a"."owner_profile_id" IS NULL) OR ("a"."owner_profile_id" = ( SELECT "auth"."uid"() AS "uid"))))))));



CREATE POLICY "Owners can delete their notification account mappings" ON "public"."notification_account_mappings" FOR DELETE TO "authenticated" USING ((("profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Owners can update household" ON "public"."households" FOR UPDATE USING ("public"."is_household_owner"("id", "auth"."uid"()));



CREATE POLICY "Owners can update notification account mappings to their or sha" ON "public"."notification_account_mappings" FOR UPDATE TO "authenticated" USING ((("profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")))) WITH CHECK ((("profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."accounts" "a"
  WHERE (("a"."id" = "notification_account_mappings"."account_id") AND ("a"."household_id" = "notification_account_mappings"."household_id") AND (NOT "a"."is_archived") AND (("a"."owner_profile_id" IS NULL) OR ("a"."owner_profile_id" = ( SELECT "auth"."uid"() AS "uid"))))))));



CREATE POLICY "Owners can view their notification account mappings" ON "public"."notification_account_mappings" FOR SELECT TO "authenticated" USING ((("profile_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Participants can view feedback events" ON "public"."feedback_events" FOR SELECT TO "authenticated" USING (("public"."is_platform_admin"() OR ("visible_to_author" AND (EXISTS ( SELECT 1
   FROM "public"."app_feedback" "f"
  WHERE (("f"."id" = "feedback_events"."feedback_id") AND ("f"."user_id" = "auth"."uid"())))))));



CREATE POLICY "Participants can view feedback messages" ON "public"."feedback_messages" FOR SELECT TO "authenticated" USING (("public"."is_platform_admin"() OR (("message_type" = 'reply'::"text") AND (EXISTS ( SELECT 1
   FROM "public"."app_feedback" "f"
  WHERE (("f"."id" = "feedback_messages"."feedback_id") AND ("f"."user_id" = "auth"."uid"())))))));



CREATE POLICY "Platform admins can view admin directory" ON "public"."platform_admins" FOR SELECT TO "authenticated" USING ("public"."is_platform_admin"());



CREATE POLICY "Profiles can insert their own profile" ON "public"."profiles" FOR INSERT WITH CHECK (("auth"."uid"() = "id"));



CREATE POLICY "Profiles can manage their own dashboard network config" ON "public"."dashboard_network_configs" USING (("auth"."uid"() = "profile_id")) WITH CHECK (("auth"."uid"() = "profile_id"));



CREATE POLICY "Profiles can update their own profile" ON "public"."profiles" FOR UPDATE USING (("auth"."uid"() = "id"));



CREATE POLICY "Profiles can view their own dashboard network config" ON "public"."dashboard_network_configs" FOR SELECT USING (("auth"."uid"() = "profile_id"));



CREATE POLICY "Profiles can view their own profile" ON "public"."profiles" FOR SELECT USING (("auth"."uid"() = "id"));



CREATE POLICY "Users can create their own notifications" ON "public"."app_notifications" FOR INSERT TO "authenticated" WITH CHECK (("recipient_id" = "auth"."uid"()));



CREATE POLICY "Users can delete their own notifications" ON "public"."app_notifications" FOR DELETE TO "authenticated" USING (("recipient_id" = "auth"."uid"()));



CREATE POLICY "Users can mark their notifications read" ON "public"."app_notifications" FOR UPDATE TO "authenticated" USING (("recipient_id" = "auth"."uid"())) WITH CHECK (("recipient_id" = "auth"."uid"()));



CREATE POLICY "Users can view their notifications" ON "public"."app_notifications" FOR SELECT TO "authenticated" USING (("recipient_id" = "auth"."uid"()));



CREATE POLICY "Users manage their AI settings" ON "public"."user_ai_settings" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users manage their own push devices" ON "public"."push_devices" TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "Users manage their own web push subscriptions" ON "public"."web_push_subscriptions" TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "Users view their AI usage" ON "public"."ai_usage_daily" FOR SELECT USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."account_reconciliations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."account_valuations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."accounts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."ai_provider_circuit" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."ai_usage_daily" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."app_feedback" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."app_notifications" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."app_releases" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."attachments" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."budget_configs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."budget_rule_allocations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."budget_rules" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."categories" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."category_budgets" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."dashboard_network_configs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feedback_attachments" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feedback_email_attempts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feedback_email_outbox" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feedback_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feedback_messages" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feedback_rate_limit_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feedback_rpc_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."household_encryption_status" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "household_encryption_status_select_member" ON "public"."household_encryption_status" FOR SELECT TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "household_encryption_status_write_admin" ON "public"."household_encryption_status" TO "authenticated" USING ("public"."is_household_admin"("household_id", ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_household_admin"("household_id", ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."household_invitations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."household_key_wraps" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "household_key_wraps_delete_admin" ON "public"."household_key_wraps" FOR DELETE TO "authenticated" USING ("public"."is_household_admin"("household_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "household_key_wraps_insert_member" ON "public"."household_key_wraps" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_household_member"("household_id", "member_user_id")));



CREATE POLICY "household_key_wraps_select_member" ON "public"."household_key_wraps" FOR SELECT TO "authenticated" USING ("public"."is_household_member"("household_id", ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."household_members" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."households" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."income_sources" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."invitation_email_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."merchant_aliases" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."monthly_budget_batches" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."monthly_budget_periods" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."monthly_budget_runs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."monthly_income_inputs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."notes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."notification_account_mappings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."planned_item_destinations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."planned_item_matches" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."planned_item_occurrence_destinations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."planned_item_occurrences" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."planned_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."platform_admins" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."push_devices" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."recurring_expense_matches" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."recurring_expenses" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."recurring_run_executions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."recurring_transactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."replenishment_allocations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."saving_pot_accounts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."saving_pots" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transaction_allocations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transaction_candidates" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transaction_import_batches" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transaction_intelligence_cache" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transaction_reimbursements" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transaction_rules" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transaction_splits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transaction_suggestions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transaction_tag_assignments" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transaction_tags" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transfer_routings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_ai_credentials" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_ai_settings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_keypairs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_keypairs_insert_own" ON "public"."user_keypairs" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "user_keypairs_select_own" ON "public"."user_keypairs" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "user_keypairs_update_own" ON "public"."user_keypairs" FOR UPDATE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."web_push_subscriptions" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."app_feedback";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."app_notifications";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."feedback_attachments";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."feedback_events";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."feedback_messages";









GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON TYPE "public"."account_type" TO "authenticated";



GRANT ALL ON TYPE "public"."budget_rule_allocation_mode" TO "authenticated";



GRANT ALL ON TYPE "public"."category_type" TO "authenticated";



GRANT ALL ON TYPE "public"."currency_code" TO "authenticated";



GRANT ALL ON TYPE "public"."excess_cash_distribution_method" TO "authenticated";



GRANT ALL ON TYPE "public"."household_income_mode" TO "authenticated";



GRANT ALL ON TYPE "public"."household_member_status" TO "authenticated";



GRANT ALL ON TYPE "public"."household_role" TO "anon";
GRANT ALL ON TYPE "public"."household_role" TO "authenticated";



GRANT ALL ON TYPE "public"."monthly_budget_run_status" TO "authenticated";



GRANT ALL ON TYPE "public"."monthly_budget_section" TO "authenticated";



GRANT ALL ON TYPE "public"."recurring_execution_status" TO "authenticated";



GRANT ALL ON TYPE "public"."recurring_expense_kind" TO "authenticated";



GRANT ALL ON TYPE "public"."recurring_frequency" TO "authenticated";



GRANT ALL ON TYPE "public"."recurring_rule_kind" TO "authenticated";



GRANT ALL ON TYPE "public"."remaining_cash_strategy" TO "authenticated";



GRANT ALL ON TYPE "public"."transaction_type" TO "authenticated";











































































































































































REVOKE ALL ON FUNCTION "public"."accept_household_invitation"("p_token" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."accept_household_invitation"("p_token" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."accept_household_invitation"("p_token" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."accept_household_invitation"("p_token" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."account_running_balance"("p_account_id" "uuid", "p_transaction_date" timestamp with time zone, "p_created_at" timestamp with time zone, "p_transaction_id" "uuid", "p_allocation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."account_running_balance"("p_account_id" "uuid", "p_transaction_date" timestamp with time zone, "p_created_at" timestamp with time zone, "p_transaction_id" "uuid", "p_allocation_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."account_running_balance"("p_account_id" "uuid", "p_transaction_date" timestamp with time zone, "p_created_at" timestamp with time zone, "p_transaction_id" "uuid", "p_allocation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."account_running_balance"("p_account_id" "uuid", "p_transaction_date" timestamp with time zone, "p_created_at" timestamp with time zone, "p_transaction_id" "uuid", "p_allocation_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."feedback_messages" TO "anon";
GRANT ALL ON TABLE "public"."feedback_messages" TO "authenticated";
GRANT ALL ON TABLE "public"."feedback_messages" TO "service_role";



REVOKE ALL ON FUNCTION "public"."add_feedback_message"("p_feedback_id" "uuid", "p_body" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."add_feedback_message"("p_feedback_id" "uuid", "p_body" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."add_feedback_message"("p_feedback_id" "uuid", "p_body" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_feedback_message"("p_feedback_id" "uuid", "p_body" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."add_feedback_reply"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_body" "text", "p_internal" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."add_feedback_reply"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_body" "text", "p_internal" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."add_feedback_reply"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_body" "text", "p_internal" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_feedback_reply"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_body" "text", "p_internal" boolean) TO "service_role";



GRANT ALL ON TABLE "public"."app_feedback" TO "anon";
GRANT ALL ON TABLE "public"."app_feedback" TO "authenticated";
GRANT ALL ON TABLE "public"."app_feedback" TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_assign_feedback"("p_feedback_id" "uuid", "p_admin_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_assign_feedback"("p_feedback_id" "uuid", "p_admin_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."admin_assign_feedback"("p_feedback_id" "uuid", "p_admin_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_assign_feedback"("p_feedback_id" "uuid", "p_admin_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_create_app_release"("p_idempotency_key" "text", "p_version" "text", "p_platform" "text", "p_status" "text", "p_title" "text", "p_release_notes" "text", "p_released_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_create_app_release"("p_idempotency_key" "text", "p_version" "text", "p_platform" "text", "p_status" "text", "p_title" "text", "p_release_notes" "text", "p_released_at" timestamp with time zone) TO "anon";
GRANT ALL ON FUNCTION "public"."admin_create_app_release"("p_idempotency_key" "text", "p_version" "text", "p_platform" "text", "p_status" "text", "p_title" "text", "p_release_notes" "text", "p_released_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_create_app_release"("p_idempotency_key" "text", "p_version" "text", "p_platform" "text", "p_status" "text", "p_title" "text", "p_release_notes" "text", "p_released_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_set_feedback_priority"("p_feedback_id" "uuid", "p_priority" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_set_feedback_priority"("p_feedback_id" "uuid", "p_priority" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."admin_set_feedback_priority"("p_feedback_id" "uuid", "p_priority" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_set_feedback_priority"("p_feedback_id" "uuid", "p_priority" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_status" "text", "p_priority" "text", "p_assigned_admin_id" "uuid", "p_clear_assignment" boolean, "p_resolved_in_release_id" "uuid", "p_clear_release" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_status" "text", "p_priority" "text", "p_assigned_admin_id" "uuid", "p_clear_assignment" boolean, "p_resolved_in_release_id" "uuid", "p_clear_release" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."admin_update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_status" "text", "p_priority" "text", "p_assigned_admin_id" "uuid", "p_clear_assignment" boolean, "p_resolved_in_release_id" "uuid", "p_clear_release" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_status" "text", "p_priority" "text", "p_assigned_admin_id" "uuid", "p_clear_assignment" boolean, "p_resolved_in_release_id" "uuid", "p_clear_release" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_update_app_release"("p_release_id" "uuid", "p_idempotency_key" "text", "p_status" "text", "p_title" "text", "p_release_notes" "text", "p_released_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_update_app_release"("p_release_id" "uuid", "p_idempotency_key" "text", "p_status" "text", "p_title" "text", "p_release_notes" "text", "p_released_at" timestamp with time zone) TO "anon";
GRANT ALL ON FUNCTION "public"."admin_update_app_release"("p_release_id" "uuid", "p_idempotency_key" "text", "p_status" "text", "p_title" "text", "p_release_notes" "text", "p_released_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_update_app_release"("p_release_id" "uuid", "p_idempotency_key" "text", "p_status" "text", "p_title" "text", "p_release_notes" "text", "p_released_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_update_feedback_status"("p_feedback_id" "uuid", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_update_feedback_status"("p_feedback_id" "uuid", "p_status" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."admin_update_feedback_status"("p_feedback_id" "uuid", "p_status" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_update_feedback_status"("p_feedback_id" "uuid", "p_status" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."ai_provider_circuit_open"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."ai_provider_circuit_open"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_default_categories"("p_household_id" "uuid", "p_locale" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_default_categories"("p_household_id" "uuid", "p_locale" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."assert_feedback_idempotency_key"("p_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."assert_feedback_idempotency_key"("p_key" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."assert_feedback_idempotency_key"("p_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."assert_feedback_idempotency_key"("p_key" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."attachment_storage_household_id"("p_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."attachment_storage_household_id"("p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."attachment_storage_household_id"("p_name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."attachment_storage_transaction_id"("p_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."attachment_storage_transaction_id"("p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."attachment_storage_transaction_id"("p_name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."audit_trigger"() TO "anon";
GRANT ALL ON FUNCTION "public"."audit_trigger"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."audit_trigger"() TO "service_role";



GRANT ALL ON TABLE "public"."transactions" TO "anon";
GRANT ALL ON TABLE "public"."transactions" TO "authenticated";
GRANT ALL ON TABLE "public"."transactions" TO "service_role";



REVOKE ALL ON FUNCTION "public"."balance_after_transaction"("public"."transactions") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."balance_after_transaction"("public"."transactions") TO "anon";
GRANT ALL ON FUNCTION "public"."balance_after_transaction"("public"."transactions") TO "authenticated";
GRANT ALL ON FUNCTION "public"."balance_after_transaction"("public"."transactions") TO "service_role";



REVOKE ALL ON FUNCTION "public"."bulk_update_transaction_category"("p_household_id" "uuid", "p_transaction_ids" "uuid"[], "p_category_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bulk_update_transaction_category"("p_household_id" "uuid", "p_transaction_ids" "uuid"[], "p_category_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."bulk_update_transaction_category"("p_household_id" "uuid", "p_transaction_ids" "uuid"[], "p_category_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."bulk_update_transaction_category"("p_household_id" "uuid", "p_transaction_ids" "uuid"[], "p_category_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."bulk_update_transfer_category"("p_household_id" "uuid", "p_transfer_group_ids" "uuid"[], "p_category_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bulk_update_transfer_category"("p_household_id" "uuid", "p_transfer_group_ids" "uuid"[], "p_category_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."bulk_update_transfer_category"("p_household_id" "uuid", "p_transfer_group_ids" "uuid"[], "p_category_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."bulk_update_transfer_category"("p_household_id" "uuid", "p_transfer_group_ids" "uuid"[], "p_category_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."bump_planned_item_definition_version"() TO "anon";
GRANT ALL ON FUNCTION "public"."bump_planned_item_definition_version"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."bump_planned_item_definition_version"() TO "service_role";



GRANT ALL ON FUNCTION "public"."bump_planned_item_version_from_destination"() TO "anon";
GRANT ALL ON FUNCTION "public"."bump_planned_item_version_from_destination"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."bump_planned_item_version_from_destination"() TO "service_role";



GRANT ALL ON FUNCTION "public"."can_act_on_transaction_candidate"("p_household_id" "uuid", "p_created_by" "uuid", "p_account_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."can_act_on_transaction_candidate"("p_household_id" "uuid", "p_created_by" "uuid", "p_account_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_act_on_transaction_candidate"("p_household_id" "uuid", "p_created_by" "uuid", "p_account_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_view_transaction_suggestion"("p_household_id" "uuid", "p_candidate_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_view_transaction_suggestion"("p_household_id" "uuid", "p_candidate_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_view_transaction_suggestion"("p_household_id" "uuid", "p_candidate_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."planned_item_occurrences" TO "anon";
GRANT ALL ON TABLE "public"."planned_item_occurrences" TO "authenticated";
GRANT ALL ON TABLE "public"."planned_item_occurrences" TO "service_role";



REVOKE ALL ON FUNCTION "public"."cancel_planned_item_occurrence"("p_occurrence_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cancel_planned_item_occurrence"("p_occurrence_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."cancel_planned_item_occurrence"("p_occurrence_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."cancel_planned_item_occurrence"("p_occurrence_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."categorize_monthly_budget_wage"() TO "anon";
GRANT ALL ON FUNCTION "public"."categorize_monthly_budget_wage"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."categorize_monthly_budget_wage"() TO "service_role";



GRANT ALL ON FUNCTION "public"."check_planned_item_destinations_deferred"() TO "anon";
GRANT ALL ON FUNCTION "public"."check_planned_item_destinations_deferred"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_planned_item_destinations_deferred"() TO "service_role";



GRANT ALL ON FUNCTION "public"."check_planned_item_occurrence_destinations_deferred"() TO "anon";
GRANT ALL ON FUNCTION "public"."check_planned_item_occurrence_destinations_deferred"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_planned_item_occurrence_destinations_deferred"() TO "service_role";



GRANT ALL ON FUNCTION "public"."check_transaction_allocations_consistency"("p_transaction_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."check_transaction_allocations_consistency"("p_transaction_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_transaction_allocations_consistency"("p_transaction_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."feedback_email_outbox" TO "anon";
GRANT ALL ON TABLE "public"."feedback_email_outbox" TO "authenticated";
GRANT ALL ON TABLE "public"."feedback_email_outbox" TO "service_role";



REVOKE ALL ON FUNCTION "public"."claim_feedback_email_outbox"("p_limit" integer, "p_worker_id" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."claim_feedback_email_outbox"("p_limit" integer, "p_worker_id" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."claim_feedback_email_outbox"("p_limit" integer, "p_worker_id" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."claim_feedback_email_outbox"("p_limit" integer, "p_worker_id" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."complete_onboarding_guide"("p_guide_key" "text", "p_version" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."complete_onboarding_guide"("p_guide_key" "text", "p_version" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."complete_onboarding_guide"("p_guide_key" "text", "p_version" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."complete_onboarding_guide"("p_guide_key" "text", "p_version" integer) TO "service_role";



GRANT ALL ON TABLE "public"."monthly_budget_runs" TO "anon";
GRANT ALL ON TABLE "public"."monthly_budget_runs" TO "authenticated";
GRANT ALL ON TABLE "public"."monthly_budget_runs" TO "service_role";



REVOKE ALL ON FUNCTION "public"."confirm_monthly_budget_run"("p_run_id" "uuid", "p_transfers" "jsonb", "p_preview" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."confirm_monthly_budget_run"("p_run_id" "uuid", "p_transfers" "jsonb", "p_preview" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."confirm_monthly_budget_run"("p_run_id" "uuid", "p_transfers" "jsonb", "p_preview" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."confirm_monthly_budget_run"("p_run_id" "uuid", "p_transfers" "jsonb", "p_preview" "jsonb") TO "service_role";



GRANT ALL ON TABLE "public"."monthly_budget_periods" TO "anon";
GRANT ALL ON TABLE "public"."monthly_budget_periods" TO "authenticated";
GRANT ALL ON TABLE "public"."monthly_budget_periods" TO "service_role";



REVOKE ALL ON FUNCTION "public"."confirm_planned_item_month"("p_household_id" "uuid", "p_month" "date", "p_transfers" "jsonb", "p_confirmed_by" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."confirm_planned_item_month"("p_household_id" "uuid", "p_month" "date", "p_transfers" "jsonb", "p_confirmed_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."confirm_planned_item_month"("p_household_id" "uuid", "p_month" "date", "p_transfers" "jsonb", "p_confirmed_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."confirm_planned_item_month"("p_household_id" "uuid", "p_month" "date", "p_transfers" "jsonb", "p_confirmed_by" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."confirm_planned_item_occurrence"("p_occurrence_id" "uuid", "p_confirmed_by" "uuid", "p_actual_amount" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."confirm_planned_item_occurrence"("p_occurrence_id" "uuid", "p_confirmed_by" "uuid", "p_actual_amount" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."confirm_planned_item_occurrence"("p_occurrence_id" "uuid", "p_confirmed_by" "uuid", "p_actual_amount" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."confirm_planned_item_occurrence"("p_occurrence_id" "uuid", "p_confirmed_by" "uuid", "p_actual_amount" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."consume_feedback_rate_limit"("p_actor_id" "uuid", "p_action" "text", "p_limit" integer, "p_window" interval) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_feedback_rate_limit"("p_actor_id" "uuid", "p_action" "text", "p_limit" integer, "p_window" interval) TO "anon";
GRANT ALL ON FUNCTION "public"."consume_feedback_rate_limit"("p_actor_id" "uuid", "p_action" "text", "p_limit" integer, "p_window" interval) TO "authenticated";
GRANT ALL ON FUNCTION "public"."consume_feedback_rate_limit"("p_actor_id" "uuid", "p_action" "text", "p_limit" integer, "p_window" interval) TO "service_role";



GRANT ALL ON FUNCTION "public"."create_default_accounts"("p_household_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."create_default_accounts"("p_household_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_default_accounts"("p_household_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_default_categories"("p_household_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_default_categories"("p_household_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."households" TO "anon";
GRANT ALL ON TABLE "public"."households" TO "authenticated";
GRANT ALL ON TABLE "public"."households" TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_household"("p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_household"("p_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."create_household"("p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_household"("p_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid", "p_monthly_budget_run_id" "uuid", "p_generated_by_rule_id" "uuid", "p_budget_section" "public"."monthly_budget_section") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid", "p_monthly_budget_run_id" "uuid", "p_generated_by_rule_id" "uuid", "p_budget_section" "public"."monthly_budget_section") TO "anon";
GRANT ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid", "p_monthly_budget_run_id" "uuid", "p_generated_by_rule_id" "uuid", "p_budget_section" "public"."monthly_budget_section") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_transfer"("p_household_id" "uuid", "p_from_account_id" "uuid", "p_to_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_created_by" "uuid", "p_category_id" "uuid", "p_monthly_budget_run_id" "uuid", "p_generated_by_rule_id" "uuid", "p_budget_section" "public"."monthly_budget_section") TO "service_role";



REVOKE ALL ON FUNCTION "public"."decline_household_invitation"("p_token" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."decline_household_invitation"("p_token" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."decline_household_invitation"("p_token" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."decline_household_invitation"("p_token" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."default_account_category_id"("p_household_id" "uuid", "p_type" "public"."account_type") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."default_account_category_id"("p_household_id" "uuid", "p_type" "public"."account_type") TO "service_role";



REVOKE ALL ON FUNCTION "public"."default_category_catalog"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."default_category_catalog"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."default_category_id"("p_household_id" "uuid", "p_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."default_category_id"("p_household_id" "uuid", "p_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_ai_vault_secret"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_ai_vault_secret"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_completed_transfer"("p_transfer_group_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_completed_transfer"("p_transfer_group_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_completed_transfer"("p_transfer_group_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_completed_transfer"("p_transfer_group_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid", "p_idempotency_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid", "p_idempotency_key" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid", "p_idempotency_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_feedback_attachment"("p_attachment_id" "uuid", "p_idempotency_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_household"("p_household_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_household"("p_household_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_household"("p_household_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_household"("p_household_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_monthly_budget_run_transactions"("p_run_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_monthly_budget_run_transactions"("p_run_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_monthly_budget_run_transactions"("p_run_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_monthly_budget_run_transactions"("p_run_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."destination_category_for_account"("p_account_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."destination_category_for_account"("p_account_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."destination_category_for_account"("p_account_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."dispatch_app_notification_push"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."dispatch_app_notification_push"() TO "anon";
GRANT ALL ON FUNCTION "public"."dispatch_app_notification_push"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."dispatch_app_notification_push"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."dispatch_feedback_retention_cleanup"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."dispatch_feedback_retention_cleanup"() TO "anon";
GRANT ALL ON FUNCTION "public"."dispatch_feedback_retention_cleanup"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."dispatch_feedback_retention_cleanup"() TO "service_role";



GRANT ALL ON FUNCTION "public"."drop_reimbursements_when_not_expense"() TO "anon";
GRANT ALL ON FUNCTION "public"."drop_reimbursements_when_not_expense"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."drop_reimbursements_when_not_expense"() TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_reimbursement_target"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_reimbursement_target"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_reimbursement_target"() TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_saving_pot_account_integrity"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_saving_pot_account_integrity"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_saving_pot_account_integrity"() TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_transaction_allocations_integrity"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_transaction_allocations_integrity"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_transaction_allocations_integrity"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."enqueue_pending_notification_pushes"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enqueue_pending_notification_pushes"("p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."enqueue_pending_notification_pushes"("p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."enqueue_pending_notification_pushes"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."ensure_saving_pot_category"("p_pot_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."ensure_saving_pot_category"("p_pot_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."execute_due_recurring_movements"("p_as_of_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."execute_due_recurring_movements"("p_as_of_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."execute_due_recurring_movements"("p_as_of_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."execute_due_recurring_movements"("p_as_of_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."feedback_storage_author_id"("p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."feedback_storage_author_id"("p_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."feedback_storage_author_id"("p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."feedback_storage_author_id"("p_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."feedback_storage_feedback_id"("p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."feedback_storage_feedback_id"("p_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."feedback_storage_feedback_id"("p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."feedback_storage_feedback_id"("p_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_ai_vault_secret"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_ai_vault_secret"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_household_invitation_details"("p_token" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_household_invitation_details"("p_token" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_household_invitation_details"("p_token" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_household_invitation_details"("p_token" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_reimbursement_income_transaction"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_reimbursement_income_transaction"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_reimbursement_income_transaction"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_replenishment_links"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_replenishment_links"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_replenishment_links"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_transaction_suggestion_write"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_transaction_suggestion_write"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_transaction_suggestion_write"() TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."import_statement_batch"("p_batch_id" "uuid", "p_rows" "jsonb", "p_investment_account_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."import_statement_batch"("p_batch_id" "uuid", "p_rows" "jsonb", "p_investment_account_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."import_statement_batch"("p_batch_id" "uuid", "p_rows" "jsonb", "p_investment_account_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."increment_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_input_tokens" integer, "p_output_tokens" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."increment_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_input_tokens" integer, "p_output_tokens" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_household_admin"("p_household_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_household_admin"("p_household_id" "uuid", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_household_admin"("p_household_id" "uuid", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_household_admin"("p_household_id" "uuid", "p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_household_member"("p_household_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_household_member"("p_household_id" "uuid", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_household_member"("p_household_id" "uuid", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_household_member"("p_household_id" "uuid", "p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_household_owner"("p_household_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_household_owner"("p_household_id" "uuid", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_household_owner"("p_household_id" "uuid", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_household_owner"("p_household_id" "uuid", "p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_platform_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_platform_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_platform_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_platform_admin"() TO "service_role";



GRANT ALL ON FUNCTION "public"."is_usable_capture_account"("p_household_id" "uuid", "p_account_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_usable_capture_account"("p_household_id" "uuid", "p_account_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_usable_capture_account"("p_household_id" "uuid", "p_account_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."leave_household"("p_household_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."leave_household"("p_household_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."leave_household"("p_household_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."leave_household"("p_household_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_account_ledger"("p_household_id" "uuid", "p_account_id" "uuid", "p_limit" integer, "p_offset" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_account_ledger"("p_household_id" "uuid", "p_account_id" "uuid", "p_limit" integer, "p_offset" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."list_account_ledger"("p_household_id" "uuid", "p_account_id" "uuid", "p_limit" integer, "p_offset" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_account_ledger"("p_household_id" "uuid", "p_account_id" "uuid", "p_limit" integer, "p_offset" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_feedback_retention_objects"("p_withdrawn_days" integer, "p_closed_days" integer, "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_feedback_retention_objects"("p_withdrawn_days" integer, "p_closed_days" integer, "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."list_feedback_retention_objects"("p_withdrawn_days" integer, "p_closed_days" integer, "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_feedback_retention_objects"("p_withdrawn_days" integer, "p_closed_days" integer, "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_my_household_invitations"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_my_household_invitations"() TO "anon";
GRANT ALL ON FUNCTION "public"."list_my_household_invitations"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_my_household_invitations"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_sort" "text", "p_limit" integer, "p_offset" integer, "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_sort" "text", "p_limit" integer, "p_offset" integer, "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."list_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_sort" "text", "p_limit" integer, "p_offset" integer, "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_sort" "text", "p_limit" integer, "p_offset" integer, "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_transaction_tag_transactions"("p_household_id" "uuid", "p_tag_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_transaction_tag_transactions"("p_household_id" "uuid", "p_tag_id" "uuid", "p_from" "date", "p_to" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."list_transaction_tag_transactions"("p_household_id" "uuid", "p_tag_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_transaction_tag_transactions"("p_household_id" "uuid", "p_tag_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."match_planned_item_occurrence"("p_occurrence_id" "uuid", "p_transaction_id" "uuid", "p_matched_by" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."match_planned_item_occurrence"("p_occurrence_id" "uuid", "p_transaction_id" "uuid", "p_matched_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."match_planned_item_occurrence"("p_occurrence_id" "uuid", "p_transaction_id" "uuid", "p_matched_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."match_planned_item_occurrence"("p_occurrence_id" "uuid", "p_transaction_id" "uuid", "p_matched_by" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."materialize_planned_item_occurrences"("p_household_id" "uuid", "p_month" "date", "p_resolved" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."materialize_planned_item_occurrences"("p_household_id" "uuid", "p_month" "date", "p_resolved" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."materialize_planned_item_occurrences"("p_household_id" "uuid", "p_month" "date", "p_resolved" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."materialize_planned_item_occurrences"("p_household_id" "uuid", "p_month" "date", "p_resolved" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."maybe_close_monthly_budget_period"() TO "anon";
GRANT ALL ON FUNCTION "public"."maybe_close_monthly_budget_period"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."maybe_close_monthly_budget_period"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."merge_category_into"("p_from" "uuid", "p_to" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."merge_category_into"("p_from" "uuid", "p_to" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."next_recurring_occurrence"("p_date" "date", "p_frequency" "public"."recurring_frequency", "p_excluded_months" smallint[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."next_recurring_occurrence"("p_date" "date", "p_frequency" "public"."recurring_frequency", "p_excluded_months" smallint[]) TO "anon";
GRANT ALL ON FUNCTION "public"."next_recurring_occurrence"("p_date" "date", "p_frequency" "public"."recurring_frequency", "p_excluded_months" smallint[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."next_recurring_occurrence"("p_date" "date", "p_frequency" "public"."recurring_frequency", "p_excluded_months" smallint[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."notes_before_write"() TO "anon";
GRANT ALL ON FUNCTION "public"."notes_before_write"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notes_before_write"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_feedback_recipient"("p_recipient_id" "uuid", "p_type" "text", "p_title" "text", "p_body" "text", "p_data" "jsonb", "p_source_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_feedback_recipient"("p_recipient_id" "uuid", "p_type" "text", "p_title" "text", "p_body" "text", "p_data" "jsonb", "p_source_key" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."notify_feedback_recipient"("p_recipient_id" "uuid", "p_type" "text", "p_title" "text", "p_body" "text", "p_data" "jsonb", "p_source_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_feedback_recipient"("p_recipient_id" "uuid", "p_type" "text", "p_title" "text", "p_body" "text", "p_data" "jsonb", "p_source_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."pair_as_transfer"("p_transaction_id" "uuid", "p_counterpart_id" "uuid", "p_counterpart_account_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."pair_as_transfer"("p_transaction_id" "uuid", "p_counterpart_id" "uuid", "p_counterpart_account_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."pair_as_transfer"("p_transaction_id" "uuid", "p_counterpart_id" "uuid", "p_counterpart_account_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."purge_feedback_retention"("p_withdrawn_days" integer, "p_closed_days" integer, "p_delivery_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purge_feedback_retention"("p_withdrawn_days" integer, "p_closed_days" integer, "p_delivery_days" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."purge_feedback_retention"("p_withdrawn_days" integer, "p_closed_days" integer, "p_delivery_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."purge_feedback_retention"("p_withdrawn_days" integer, "p_closed_days" integer, "p_delivery_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."purge_read_notifications_older_than"("p_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purge_read_notifications_older_than"("p_days" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."purge_read_notifications_older_than"("p_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."purge_read_notifications_older_than"("p_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."purge_soft_deleted_budget_rules"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purge_soft_deleted_budget_rules"() TO "anon";
GRANT ALL ON FUNCTION "public"."purge_soft_deleted_budget_rules"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."purge_soft_deleted_budget_rules"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."purge_transaction_candidates_older_than"("p_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purge_transaction_candidates_older_than"("p_days" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."purge_transaction_candidates_older_than"("p_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."purge_transaction_candidates_older_than"("p_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."purge_transaction_intelligence_cache"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purge_transaction_intelligence_cache"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."queue_feedback_email"("p_recipient_id" "uuid", "p_template" "text", "p_payload" "jsonb", "p_source_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."queue_feedback_email"("p_recipient_id" "uuid", "p_template" "text", "p_payload" "jsonb", "p_source_key" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."queue_feedback_email"("p_recipient_id" "uuid", "p_template" "text", "p_payload" "jsonb", "p_source_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."queue_feedback_email"("p_recipient_id" "uuid", "p_template" "text", "p_payload" "jsonb", "p_source_key" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."reassign_transactions_before_category_delete"() TO "anon";
GRANT ALL ON FUNCTION "public"."reassign_transactions_before_category_delete"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."reassign_transactions_before_category_delete"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_ai_provider_outcome"("p_success" boolean, "p_retryable_failure" boolean, "p_failure_threshold" integer, "p_cooldown_seconds" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_ai_provider_outcome"("p_success" boolean, "p_retryable_failure" boolean, "p_failure_threshold" integer, "p_cooldown_seconds" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_reserved_tokens" integer, "p_input_tokens" integer, "p_output_tokens" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_reserved_tokens" integer, "p_input_tokens" integer, "p_output_tokens" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_feedback_email_attempt"("p_outbox_id" "uuid", "p_attempt_number" integer, "p_worker_id" "text", "p_succeeded" boolean, "p_provider_message_id" "text", "p_error_code" "text", "p_error_message" "text", "p_provider_response" "jsonb", "p_retry_after" interval) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_feedback_email_attempt"("p_outbox_id" "uuid", "p_attempt_number" integer, "p_worker_id" "text", "p_succeeded" boolean, "p_provider_message_id" "text", "p_error_code" "text", "p_error_message" "text", "p_provider_response" "jsonb", "p_retry_after" interval) TO "anon";
GRANT ALL ON FUNCTION "public"."record_feedback_email_attempt"("p_outbox_id" "uuid", "p_attempt_number" integer, "p_worker_id" "text", "p_succeeded" boolean, "p_provider_message_id" "text", "p_error_code" "text", "p_error_message" "text", "p_provider_response" "jsonb", "p_retry_after" interval) TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_feedback_email_attempt"("p_outbox_id" "uuid", "p_attempt_number" integer, "p_worker_id" "text", "p_succeeded" boolean, "p_provider_message_id" "text", "p_error_code" "text", "p_error_message" "text", "p_provider_response" "jsonb", "p_retry_after" interval) TO "service_role";



GRANT ALL ON TABLE "public"."feedback_attachments" TO "anon";
GRANT ALL ON TABLE "public"."feedback_attachments" TO "authenticated";
GRANT ALL ON TABLE "public"."feedback_attachments" TO "service_role";



REVOKE ALL ON FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_storage_path" "text", "p_file_name" "text", "p_mime_type" "text", "p_file_size" bigint, "p_message_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_storage_path" "text", "p_file_name" "text", "p_mime_type" "text", "p_file_size" bigint, "p_message_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_storage_path" "text", "p_file_name" "text", "p_mime_type" "text", "p_file_size" bigint, "p_message_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_storage_path" "text", "p_file_name" "text", "p_mime_type" "text", "p_file_size" bigint, "p_message_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_storage_path" "text", "p_original_filename" "text", "p_mime_type" "text", "p_size_bytes" bigint, "p_width" integer, "p_height" integer, "p_message_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_storage_path" "text", "p_original_filename" "text", "p_mime_type" "text", "p_size_bytes" bigint, "p_width" integer, "p_height" integer, "p_message_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_storage_path" "text", "p_original_filename" "text", "p_mime_type" "text", "p_size_bytes" bigint, "p_width" integer, "p_height" integer, "p_message_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."register_feedback_attachment"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_storage_path" "text", "p_original_filename" "text", "p_mime_type" "text", "p_size_bytes" bigint, "p_width" integer, "p_height" integer, "p_message_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."remove_household_member"("p_household_id" "uuid", "p_user_id_to_remove" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."remove_household_member"("p_household_id" "uuid", "p_user_id_to_remove" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."remove_household_member"("p_household_id" "uuid", "p_user_id_to_remove" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_household_member"("p_household_id" "uuid", "p_user_id_to_remove" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."replenishable_units"("p_household_id" "uuid", "p_transaction_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."replenishable_units"("p_household_id" "uuid", "p_transaction_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."replenishable_units"("p_household_id" "uuid", "p_transaction_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."reserve_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_max_requests" integer, "p_max_tokens" integer, "p_reserved_tokens" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reserve_ai_usage"("p_user_id" "uuid", "p_day" "date", "p_max_requests" integer, "p_max_tokens" integer, "p_reserved_tokens" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."reset_planned_item_occurrence_to_template"("p_occurrence_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reset_planned_item_occurrence_to_template"("p_occurrence_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."reset_planned_item_occurrence_to_template"("p_occurrence_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reset_planned_item_occurrence_to_template"("p_occurrence_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."restore_budget_rule"("p_rule_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."restore_budget_rule"("p_rule_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."restore_budget_rule"("p_rule_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."restore_default_categories"("p_household_id" "uuid", "p_locale" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."restore_default_categories"("p_household_id" "uuid", "p_locale" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."restore_default_categories"("p_household_id" "uuid", "p_locale" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."revert_monthly_budget_month"("p_household_id" "uuid", "p_month" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."revert_monthly_budget_month"("p_household_id" "uuid", "p_month" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."revert_monthly_budget_month"("p_household_id" "uuid", "p_month" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."revert_monthly_budget_month"("p_household_id" "uuid", "p_month" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."revert_planned_item_occurrence"("p_occurrence_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."revert_planned_item_occurrence"("p_occurrence_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."revert_planned_item_occurrence"("p_occurrence_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."revert_planned_item_occurrence"("p_occurrence_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."rollback_import_batch"("p_batch_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rollback_import_batch"("p_batch_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rollback_import_batch"("p_batch_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."route_monthly_budget_batch"("p_batch_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."route_monthly_budget_batch"("p_batch_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."route_monthly_budget_batch"("p_batch_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."save_monthly_budget_configuration"("p_household_id" "uuid", "p_config_id" "uuid", "p_name" "text", "p_income_mode" "public"."household_income_mode", "p_remaining_cash_strategy" "public"."remaining_cash_strategy", "p_fixed_remaining_cash_amount" numeric, "p_excess_cash_distribution_method" "public"."excess_cash_distribution_method", "p_rules" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."save_monthly_budget_configuration"("p_household_id" "uuid", "p_config_id" "uuid", "p_name" "text", "p_income_mode" "public"."household_income_mode", "p_remaining_cash_strategy" "public"."remaining_cash_strategy", "p_fixed_remaining_cash_amount" numeric, "p_excess_cash_distribution_method" "public"."excess_cash_distribution_method", "p_rules" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_monthly_budget_configuration"("p_household_id" "uuid", "p_config_id" "uuid", "p_name" "text", "p_income_mode" "public"."household_income_mode", "p_remaining_cash_strategy" "public"."remaining_cash_strategy", "p_fixed_remaining_cash_amount" numeric, "p_excess_cash_distribution_method" "public"."excess_cash_distribution_method", "p_rules" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_replenishment_links"("p_inbound_leg_id" "uuid", "p_allocations" "jsonb", "p_routings" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_replenishment_links"("p_inbound_leg_id" "uuid", "p_allocations" "jsonb", "p_routings" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_replenishment_links"("p_inbound_leg_id" "uuid", "p_allocations" "jsonb", "p_routings" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_transaction_allocations"("p_transaction_id" "uuid", "p_allocations" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_transaction_allocations"("p_transaction_id" "uuid", "p_allocations" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."save_transaction_allocations"("p_transaction_id" "uuid", "p_allocations" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_transaction_allocations"("p_transaction_id" "uuid", "p_allocations" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_transaction_funding"("p_transaction_id" "uuid", "p_effective_allocations" "jsonb", "p_reimbursements" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_transaction_funding"("p_transaction_id" "uuid", "p_effective_allocations" "jsonb", "p_reimbursements" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_transaction_funding"("p_transaction_id" "uuid", "p_effective_allocations" "jsonb", "p_reimbursements" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."seed_categories_on_household_insert"() TO "anon";
GRANT ALL ON FUNCTION "public"."seed_categories_on_household_insert"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."seed_categories_on_household_insert"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_ai_vault_secret"("p_key" "text", "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_ai_vault_secret"("p_key" "text", "p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_default_account_category"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_default_account_category"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_default_household"("p_household_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_default_household"("p_household_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."set_default_household"("p_household_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_default_household"("p_household_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_default_saving_pot_category"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_default_saving_pot_category"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_saving_pot_accounts"("p_pot_id" "uuid", "p_account_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_saving_pot_accounts"("p_pot_id" "uuid", "p_account_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."set_saving_pot_accounts"("p_pot_id" "uuid", "p_account_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_saving_pot_accounts"("p_pot_id" "uuid", "p_account_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."set_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_transaction_tags"("p_transaction_id" "uuid", "p_tag_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."skip_planned_item_occurrence"("p_occurrence_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."skip_planned_item_occurrence"("p_occurrence_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."skip_planned_item_occurrence"("p_occurrence_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."skip_planned_item_occurrence"("p_occurrence_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."store_ai_transaction_suggestions"("p_rows" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."store_ai_transaction_suggestions"("p_rows" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."submit_app_feedback"("p_category" "text", "p_title" "text", "p_description" "text", "p_app_context" "jsonb", "p_idempotency_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."submit_app_feedback"("p_category" "text", "p_title" "text", "p_description" "text", "p_app_context" "jsonb", "p_idempotency_key" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."submit_app_feedback"("p_category" "text", "p_title" "text", "p_description" "text", "p_app_context" "jsonb", "p_idempotency_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."submit_app_feedback"("p_category" "text", "p_title" "text", "p_description" "text", "p_app_context" "jsonb", "p_idempotency_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."submit_app_feedback"("p_idempotency_key" "text", "p_category" "text", "p_title" "text", "p_description" "text", "p_app_version" "text", "p_platform" "text", "p_context" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."submit_app_feedback"("p_idempotency_key" "text", "p_category" "text", "p_title" "text", "p_description" "text", "p_app_version" "text", "p_platform" "text", "p_context" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."submit_app_feedback"("p_idempotency_key" "text", "p_category" "text", "p_title" "text", "p_description" "text", "p_app_version" "text", "p_platform" "text", "p_context" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."submit_app_feedback"("p_idempotency_key" "text", "p_category" "text", "p_title" "text", "p_description" "text", "p_app_version" "text", "p_platform" "text", "p_context" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."suggest_transfer_routings"("p_inbound_leg_id" "uuid", "p_window_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."suggest_transfer_routings"("p_inbound_leg_id" "uuid", "p_window_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."suggest_transfer_routings"("p_inbound_leg_id" "uuid", "p_window_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."suggest_transfer_routings_internal"("p_inbound_leg_id" "uuid", "p_window_days" integer, "p_actor_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."suggest_transfer_routings_internal"("p_inbound_leg_id" "uuid", "p_window_days" integer, "p_actor_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."summarize_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."summarize_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."summarize_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."summarize_transaction_movements"("p_household_id" "uuid", "p_kind" "text", "p_account_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_category_id" "uuid", "p_uncategorized" boolean, "p_created_by" "uuid", "p_from" "date", "p_to" "date", "p_exclude_transfers" boolean, "p_search" "text", "p_min_amount" numeric, "p_max_amount" numeric, "p_account_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."summarize_transaction_tags"("p_household_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."summarize_transaction_tags"("p_household_id" "uuid", "p_from" "date", "p_to" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."summarize_transaction_tags"("p_household_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."summarize_transaction_tags"("p_household_id" "uuid", "p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."sync_reimbursement_income_transaction"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_reimbursement_income_transaction"() TO "anon";
GRANT ALL ON FUNCTION "public"."sync_reimbursement_income_transaction"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."sync_reimbursement_income_transaction"() TO "service_role";



GRANT ALL ON FUNCTION "public"."transaction_candidates_guard_update"() TO "anon";
GRANT ALL ON FUNCTION "public"."transaction_candidates_guard_update"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."transaction_candidates_guard_update"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."transfer_household_ownership"("p_household_id" "uuid", "p_new_owner_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."transfer_household_ownership"("p_household_id" "uuid", "p_new_owner_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."transfer_household_ownership"("p_household_id" "uuid", "p_new_owner_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."transfer_household_ownership"("p_household_id" "uuid", "p_new_owner_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."transfer_pair_problem"("p_transaction_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."transfer_pair_problem"("p_transaction_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."transfer_pair_problem"("p_transaction_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."trigger_route_monthly_budget_batch"() TO "anon";
GRANT ALL ON FUNCTION "public"."trigger_route_monthly_budget_batch"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."trigger_route_monthly_budget_batch"() TO "service_role";



GRANT ALL ON FUNCTION "public"."trigger_suggest_transfer_routings"() TO "anon";
GRANT ALL ON FUNCTION "public"."trigger_suggest_transfer_routings"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."trigger_suggest_transfer_routings"() TO "service_role";



GRANT ALL ON TABLE "public"."monthly_budget_batches" TO "anon";
GRANT ALL ON TABLE "public"."monthly_budget_batches" TO "authenticated";
GRANT ALL ON TABLE "public"."monthly_budget_batches" TO "service_role";



REVOKE ALL ON FUNCTION "public"."undo_monthly_budget_batch"("p_batch_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."undo_monthly_budget_batch"("p_batch_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."undo_monthly_budget_batch"("p_batch_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."undo_monthly_budget_batch"("p_batch_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."unlink_planned_item_occurrence_transaction"("p_occurrence_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."unlink_planned_item_occurrence_transaction"("p_occurrence_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."unlink_planned_item_occurrence_transaction"("p_occurrence_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unlink_planned_item_occurrence_transaction"("p_occurrence_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."unmatch_planned_item_occurrence"("p_occurrence_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."unmatch_planned_item_occurrence"("p_occurrence_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."unmatch_planned_item_occurrence"("p_occurrence_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unmatch_planned_item_occurrence"("p_occurrence_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."unpair_transfer"("p_transfer_group_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."unpair_transfer"("p_transfer_group_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unpair_transfer"("p_transfer_group_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_title" "text", "p_description" "text", "p_category" "text", "p_app_version" "text", "p_platform" "text", "p_context" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_title" "text", "p_description" "text", "p_category" "text", "p_app_version" "text", "p_platform" "text", "p_context" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_title" "text", "p_description" "text", "p_category" "text", "p_app_version" "text", "p_platform" "text", "p_context" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_title" "text", "p_description" "text", "p_category" "text", "p_app_version" "text", "p_platform" "text", "p_context" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_completed_transfer"("p_transfer_group_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_category_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_completed_transfer"("p_transfer_group_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_category_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."update_completed_transfer"("p_transfer_group_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_category_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_completed_transfer"("p_transfer_group_id" "uuid", "p_source_account_id" "uuid", "p_destination_account_id" "uuid", "p_amount" numeric, "p_title" "text", "p_notes" "text", "p_transaction_date" timestamp with time zone, "p_category_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_planned_item_with_destinations"("p_item_id" "uuid", "p_item" "jsonb", "p_destinations" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_planned_item_with_destinations"("p_item_id" "uuid", "p_item" "jsonb", "p_destinations" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_planned_item_with_destinations"("p_item_id" "uuid", "p_item" "jsonb", "p_destinations" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."validate_destination_category"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."validate_destination_category"() TO "service_role";



GRANT ALL ON FUNCTION "public"."validate_planned_item_destination"() TO "anon";
GRANT ALL ON FUNCTION "public"."validate_planned_item_destination"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."validate_planned_item_destination"() TO "service_role";



GRANT ALL ON FUNCTION "public"."validate_recurring_run_execution_household"() TO "anon";
GRANT ALL ON FUNCTION "public"."validate_recurring_run_execution_household"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."validate_recurring_run_execution_household"() TO "service_role";



GRANT ALL ON FUNCTION "public"."validate_recurring_transaction_destinations"() TO "anon";
GRANT ALL ON FUNCTION "public"."validate_recurring_transaction_destinations"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."validate_recurring_transaction_destinations"() TO "service_role";



GRANT ALL ON FUNCTION "public"."validate_transaction_recurring_execution_household"() TO "anon";
GRANT ALL ON FUNCTION "public"."validate_transaction_recurring_execution_household"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."validate_transaction_recurring_execution_household"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."withdraw_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."withdraw_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."withdraw_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."withdraw_app_feedback"("p_feedback_id" "uuid", "p_idempotency_key" "text", "p_reason" "text") TO "service_role";
























GRANT ALL ON TABLE "public"."accounts" TO "anon";
GRANT ALL ON TABLE "public"."accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."accounts" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_allocations" TO "anon";
GRANT ALL ON TABLE "public"."transaction_allocations" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_allocations" TO "service_role";



GRANT ALL ON TABLE "public"."account_balances" TO "anon";
GRANT ALL ON TABLE "public"."account_balances" TO "authenticated";
GRANT ALL ON TABLE "public"."account_balances" TO "service_role";



GRANT ALL ON TABLE "public"."account_reconciliations" TO "anon";
GRANT ALL ON TABLE "public"."account_reconciliations" TO "authenticated";
GRANT ALL ON TABLE "public"."account_reconciliations" TO "service_role";



GRANT ALL ON TABLE "public"."account_valuations" TO "anon";
GRANT ALL ON TABLE "public"."account_valuations" TO "authenticated";
GRANT ALL ON TABLE "public"."account_valuations" TO "service_role";



GRANT ALL ON TABLE "public"."ai_provider_circuit" TO "service_role";



GRANT ALL ON TABLE "public"."ai_usage_daily" TO "authenticated";
GRANT ALL ON TABLE "public"."ai_usage_daily" TO "service_role";



GRANT ALL ON TABLE "public"."app_notifications" TO "anon";
GRANT ALL ON TABLE "public"."app_notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."app_notifications" TO "service_role";



GRANT UPDATE("read_at") ON TABLE "public"."app_notifications" TO "authenticated";



GRANT UPDATE("deleted_at") ON TABLE "public"."app_notifications" TO "authenticated";



GRANT ALL ON TABLE "public"."app_releases" TO "anon";
GRANT ALL ON TABLE "public"."app_releases" TO "authenticated";
GRANT ALL ON TABLE "public"."app_releases" TO "service_role";



GRANT ALL ON TABLE "public"."attachments" TO "anon";
GRANT ALL ON TABLE "public"."attachments" TO "authenticated";
GRANT ALL ON TABLE "public"."attachments" TO "service_role";



GRANT ALL ON TABLE "public"."audit_logs" TO "anon";
GRANT ALL ON TABLE "public"."audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_logs" TO "service_role";



GRANT ALL ON TABLE "public"."budget_configs" TO "anon";
GRANT ALL ON TABLE "public"."budget_configs" TO "authenticated";
GRANT ALL ON TABLE "public"."budget_configs" TO "service_role";



GRANT ALL ON TABLE "public"."budget_rule_allocations" TO "anon";
GRANT ALL ON TABLE "public"."budget_rule_allocations" TO "authenticated";
GRANT ALL ON TABLE "public"."budget_rule_allocations" TO "service_role";



GRANT ALL ON TABLE "public"."budget_rules" TO "anon";
GRANT ALL ON TABLE "public"."budget_rules" TO "authenticated";
GRANT ALL ON TABLE "public"."budget_rules" TO "service_role";



GRANT ALL ON TABLE "public"."categories" TO "anon";
GRANT ALL ON TABLE "public"."categories" TO "authenticated";
GRANT ALL ON TABLE "public"."categories" TO "service_role";



GRANT ALL ON TABLE "public"."category_budgets" TO "anon";
GRANT ALL ON TABLE "public"."category_budgets" TO "authenticated";
GRANT ALL ON TABLE "public"."category_budgets" TO "service_role";



GRANT ALL ON TABLE "public"."dashboard_network_configs" TO "anon";
GRANT ALL ON TABLE "public"."dashboard_network_configs" TO "authenticated";
GRANT ALL ON TABLE "public"."dashboard_network_configs" TO "service_role";



GRANT ALL ON TABLE "public"."feedback_email_attempts" TO "anon";
GRANT ALL ON TABLE "public"."feedback_email_attempts" TO "authenticated";
GRANT ALL ON TABLE "public"."feedback_email_attempts" TO "service_role";



GRANT ALL ON SEQUENCE "public"."feedback_email_attempts_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."feedback_email_attempts_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."feedback_email_attempts_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."feedback_events" TO "anon";
GRANT ALL ON TABLE "public"."feedback_events" TO "authenticated";
GRANT ALL ON TABLE "public"."feedback_events" TO "service_role";



GRANT ALL ON TABLE "public"."feedback_rate_limit_events" TO "anon";
GRANT ALL ON TABLE "public"."feedback_rate_limit_events" TO "authenticated";
GRANT ALL ON TABLE "public"."feedback_rate_limit_events" TO "service_role";



GRANT ALL ON SEQUENCE "public"."feedback_rate_limit_events_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."feedback_rate_limit_events_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."feedback_rate_limit_events_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."feedback_rpc_requests" TO "anon";
GRANT ALL ON TABLE "public"."feedback_rpc_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."feedback_rpc_requests" TO "service_role";



GRANT ALL ON TABLE "public"."household_encryption_status" TO "anon";
GRANT ALL ON TABLE "public"."household_encryption_status" TO "authenticated";
GRANT ALL ON TABLE "public"."household_encryption_status" TO "service_role";



GRANT ALL ON TABLE "public"."household_invitations" TO "anon";
GRANT ALL ON TABLE "public"."household_invitations" TO "authenticated";
GRANT ALL ON TABLE "public"."household_invitations" TO "service_role";



GRANT ALL ON TABLE "public"."household_key_wraps" TO "anon";
GRANT ALL ON TABLE "public"."household_key_wraps" TO "authenticated";
GRANT ALL ON TABLE "public"."household_key_wraps" TO "service_role";



GRANT ALL ON TABLE "public"."household_members" TO "anon";
GRANT ALL ON TABLE "public"."household_members" TO "authenticated";
GRANT ALL ON TABLE "public"."household_members" TO "service_role";



GRANT ALL ON TABLE "public"."income_sources" TO "anon";
GRANT ALL ON TABLE "public"."income_sources" TO "authenticated";
GRANT ALL ON TABLE "public"."income_sources" TO "service_role";



GRANT ALL ON TABLE "public"."invitation_email_logs" TO "anon";
GRANT ALL ON TABLE "public"."invitation_email_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."invitation_email_logs" TO "service_role";



GRANT ALL ON TABLE "public"."merchant_aliases" TO "anon";
GRANT ALL ON TABLE "public"."merchant_aliases" TO "authenticated";
GRANT ALL ON TABLE "public"."merchant_aliases" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_reimbursements" TO "anon";
GRANT ALL ON TABLE "public"."transaction_reimbursements" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_reimbursements" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_effective_amounts" TO "anon";
GRANT ALL ON TABLE "public"."transaction_effective_amounts" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_effective_amounts" TO "service_role";



GRANT ALL ON TABLE "public"."monthly_category_spending" TO "anon";
GRANT ALL ON TABLE "public"."monthly_category_spending" TO "authenticated";
GRANT ALL ON TABLE "public"."monthly_category_spending" TO "service_role";



GRANT ALL ON TABLE "public"."monthly_income_inputs" TO "anon";
GRANT ALL ON TABLE "public"."monthly_income_inputs" TO "authenticated";
GRANT ALL ON TABLE "public"."monthly_income_inputs" TO "service_role";



GRANT ALL ON TABLE "public"."monthly_summary" TO "anon";
GRANT ALL ON TABLE "public"."monthly_summary" TO "authenticated";
GRANT ALL ON TABLE "public"."monthly_summary" TO "service_role";



GRANT ALL ON TABLE "public"."notes" TO "authenticated";
GRANT ALL ON TABLE "public"."notes" TO "service_role";



GRANT ALL ON TABLE "public"."notification_account_mappings" TO "anon";
GRANT ALL ON TABLE "public"."notification_account_mappings" TO "authenticated";
GRANT ALL ON TABLE "public"."notification_account_mappings" TO "service_role";



GRANT ALL ON TABLE "public"."planned_item_destinations" TO "anon";
GRANT ALL ON TABLE "public"."planned_item_destinations" TO "authenticated";
GRANT ALL ON TABLE "public"."planned_item_destinations" TO "service_role";



GRANT ALL ON TABLE "public"."planned_item_matches" TO "anon";
GRANT ALL ON TABLE "public"."planned_item_matches" TO "authenticated";
GRANT ALL ON TABLE "public"."planned_item_matches" TO "service_role";



GRANT ALL ON TABLE "public"."planned_item_occurrence_destinations" TO "anon";
GRANT ALL ON TABLE "public"."planned_item_occurrence_destinations" TO "authenticated";
GRANT ALL ON TABLE "public"."planned_item_occurrence_destinations" TO "service_role";



GRANT ALL ON TABLE "public"."planned_items" TO "anon";
GRANT ALL ON TABLE "public"."planned_items" TO "authenticated";
GRANT ALL ON TABLE "public"."planned_items" TO "service_role";



GRANT ALL ON TABLE "public"."platform_admins" TO "anon";
GRANT ALL ON TABLE "public"."platform_admins" TO "authenticated";
GRANT ALL ON TABLE "public"."platform_admins" TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON TABLE "public"."push_devices" TO "anon";
GRANT ALL ON TABLE "public"."push_devices" TO "authenticated";
GRANT ALL ON TABLE "public"."push_devices" TO "service_role";



GRANT ALL ON TABLE "public"."recurring_expense_matches" TO "anon";
GRANT ALL ON TABLE "public"."recurring_expense_matches" TO "authenticated";
GRANT ALL ON TABLE "public"."recurring_expense_matches" TO "service_role";



GRANT ALL ON TABLE "public"."recurring_expenses" TO "anon";
GRANT ALL ON TABLE "public"."recurring_expenses" TO "authenticated";
GRANT ALL ON TABLE "public"."recurring_expenses" TO "service_role";



GRANT ALL ON TABLE "public"."recurring_run_executions" TO "anon";
GRANT ALL ON TABLE "public"."recurring_run_executions" TO "authenticated";
GRANT ALL ON TABLE "public"."recurring_run_executions" TO "service_role";



GRANT ALL ON TABLE "public"."recurring_transactions" TO "anon";
GRANT ALL ON TABLE "public"."recurring_transactions" TO "authenticated";
GRANT ALL ON TABLE "public"."recurring_transactions" TO "service_role";



GRANT ALL ON TABLE "public"."replenishment_allocations" TO "service_role";
GRANT SELECT ON TABLE "public"."replenishment_allocations" TO "authenticated";



GRANT ALL ON TABLE "public"."saving_pot_accounts" TO "anon";
GRANT ALL ON TABLE "public"."saving_pot_accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."saving_pot_accounts" TO "service_role";



GRANT ALL ON TABLE "public"."saving_pots" TO "anon";
GRANT ALL ON TABLE "public"."saving_pots" TO "authenticated";
GRANT ALL ON TABLE "public"."saving_pots" TO "service_role";



GRANT ALL ON TABLE "public"."saving_pot_balances" TO "anon";
GRANT ALL ON TABLE "public"."saving_pot_balances" TO "authenticated";
GRANT ALL ON TABLE "public"."saving_pot_balances" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_candidates" TO "anon";
GRANT ALL ON TABLE "public"."transaction_candidates" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_candidates" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_import_batches" TO "anon";
GRANT ALL ON TABLE "public"."transaction_import_batches" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_import_batches" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_intelligence_cache" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_rules" TO "anon";
GRANT ALL ON TABLE "public"."transaction_rules" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_rules" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_splits" TO "anon";
GRANT ALL ON TABLE "public"."transaction_splits" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_splits" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."transaction_suggestions" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_suggestions" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_tag_assignments" TO "anon";
GRANT ALL ON TABLE "public"."transaction_tag_assignments" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_tag_assignments" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_tags" TO "anon";
GRANT ALL ON TABLE "public"."transaction_tags" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_tags" TO "service_role";



GRANT ALL ON TABLE "public"."transfer_routings" TO "service_role";
GRANT SELECT ON TABLE "public"."transfer_routings" TO "authenticated";



GRANT ALL ON TABLE "public"."user_ai_credentials" TO "service_role";



GRANT ALL ON TABLE "public"."user_ai_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."user_ai_settings" TO "service_role";



GRANT ALL ON TABLE "public"."user_keypairs" TO "anon";
GRANT ALL ON TABLE "public"."user_keypairs" TO "authenticated";
GRANT ALL ON TABLE "public"."user_keypairs" TO "service_role";



GRANT ALL ON TABLE "public"."web_push_subscriptions" TO "anon";
GRANT ALL ON TABLE "public"."web_push_subscriptions" TO "authenticated";
GRANT ALL ON TABLE "public"."web_push_subscriptions" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































