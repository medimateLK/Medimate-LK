-- Keep private Web Push credentials in Supabase Vault; expose them only to the service-role Edge Function.
CREATE OR REPLACE FUNCTION public.get_medimate_push_config()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
  SELECT jsonb_build_object(
    'vapid_public_key', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'medimate_vapid_public_key'),
    'vapid_private_key', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'medimate_vapid_private_key'),
    'dispatch_token', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'medimate_push_dispatch_token')
  );
$function$;

REVOKE ALL ON FUNCTION public.get_medimate_push_config() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_medimate_push_config() TO service_role;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT jobid FROM cron.job WHERE jobname = 'medimate-minute-push-dispatch'
  LOOP
    PERFORM cron.unschedule(r.jobid);
  END LOOP;
  PERFORM cron.schedule(
    'medimate-minute-push-dispatch',
    '* * * * *',
    $job$
      SELECT net.http_post(
        url := (
          SELECT decrypted_secret
          FROM vault.decrypted_secrets
          WHERE name = 'medimate_push_function_url'
        ),
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-medimate-dispatch-token', (
            SELECT decrypted_secret
            FROM vault.decrypted_secrets
            WHERE name = 'medimate_push_dispatch_token'
          )
        ),
        body := '{}'::jsonb
      );
    $job$
  );
END
$$;
