-- Internal SECURITY DEFINER functions must not be callable through the Data API.
--
-- None of these check the caller. Earlier migrations revoked them from PUBLIC only,
-- but Supabase's default privileges grant EXECUTE to anon and authenticated by name,
-- and those grants stayed. The app never calls these functions: they are used by
-- pg_cron and other definer functions (both as postgres) and by edge functions
-- (service_role), which all keep access.

revoke all on function
  public.claim_feedback_email_outbox(integer, text),
  public.consume_feedback_rate_limit(uuid, text, integer, interval),
  public.create_default_accounts(uuid),
  public.dispatch_feedback_retention_cleanup(),
  public.enqueue_pending_notification_pushes(integer),
  public.execute_due_recurring_movements(date),
  public.list_feedback_retention_objects(integer, integer, integer),
  public.notify_feedback_recipient(uuid, text, text, text, jsonb, text),
  public.purge_feedback_retention(integer, integer, integer),
  public.purge_read_notifications_older_than(integer),
  public.purge_soft_deleted_budget_rules(),
  public.purge_transaction_candidates_older_than(integer),
  public.queue_feedback_email(uuid, text, jsonb, text),
  public.record_feedback_email_attempt(uuid, integer, text, boolean, text, text, text, jsonb, interval)
from public, anon, authenticated;

-- Called with the service role by the edge functions and the feedback email worker.
grant execute on function
  public.claim_feedback_email_outbox(integer, text),
  public.execute_due_recurring_movements(date),
  public.list_feedback_retention_objects(integer, integer, integer),
  public.purge_feedback_retention(integer, integer, integer),
  public.purge_read_notifications_older_than(integer),
  public.purge_transaction_candidates_older_than(integer),
  public.record_feedback_email_attempt(uuid, integer, text, boolean, text, text, text, jsonb, interval)
to service_role;
