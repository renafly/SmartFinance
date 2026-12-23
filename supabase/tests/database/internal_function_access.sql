-- Internal functions stay closed to app users
-- (migration 20261222114317_revoke_internal_function_access.sql). Read-only.

do $$
declare
    v_names constant text[] := array[
        'claim_feedback_email_outbox', 'consume_feedback_rate_limit', 'create_default_accounts',
        'dispatch_feedback_retention_cleanup', 'enqueue_pending_notification_pushes',
        'execute_due_recurring_movements', 'list_feedback_retention_objects', 'notify_feedback_recipient',
        'purge_feedback_retention', 'purge_read_notifications_older_than', 'purge_soft_deleted_budget_rules',
        'purge_transaction_candidates_older_than', 'queue_feedback_email', 'record_feedback_email_attempt'];
    v_service constant text[] := array[
        'claim_feedback_email_outbox', 'execute_due_recurring_movements', 'list_feedback_retention_objects',
        'purge_feedback_retention', 'purge_read_notifications_older_than',
        'purge_transaction_candidates_older_than', 'record_feedback_email_attempt'];
    v_count int;
    v_bad text;
begin
    select count(distinct proname) into v_count from pg_proc
     where pronamespace = 'public'::regnamespace and proname = any(v_names);
    if v_count <> cardinality(v_names) then
        raise exception 'expected % internal functions, found %', cardinality(v_names), v_count;
    end if;

    select string_agg(p.oid::regprocedure || ' by ' || r.role, ', ') into v_bad
      from pg_proc p cross join (values ('anon'), ('authenticated')) r(role)
     where p.pronamespace = 'public'::regnamespace and p.proname = any(v_names)
       and has_function_privilege(r.role, p.oid, 'execute');
    if v_bad is not null then raise exception 'callable by app users: %', v_bad; end if;

    select string_agg(p.oid::regprocedure::text, ', ') into v_bad
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = any(v_service)
       and not has_function_privilege('service_role', p.oid, 'execute');
    if v_bad is not null then raise exception 'service_role lost access: %', v_bad; end if;

    raise notice 'internal_function_access: all checks passed';
end;
$$;
