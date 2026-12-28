# Medi-Mate Web Push deployment setup

This setup is deliberately split between source control and private account configuration. Never commit VAPID private keys, the dispatcher token, a Supabase secret/service-role key, or patient data.

## 1. Generate VAPID keys and a dispatcher token

On a trusted developer computer:

```bash
npx web-push generate-vapid-keys
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Keep the generated private key and dispatcher token private. Do not paste either into GitHub source files, public issues, chat messages, or the frontend.

## 2. Configure GitHub Pages build variable

In the repository settings:

**Settings → Secrets and variables → Actions → Variables → New repository variable**

Create:

- Name: `VITE_MEDIMATE_VAPID_PUBLIC_KEY`
- Value: the VAPID public key only

The public key is designed to be included in the browser build. The VAPID private key is not.

The GitHub Actions deployment workflow injects that variable into Vite at build time. A build without it will show a setup message in Account Settings rather than falsely reporting push as enabled.

## 3. Configure Supabase Edge Function secrets

In the Supabase Dashboard for project `ydoshqpfdcquryungybs`:

**Edge Functions → Secrets → Add new secret**

Set:

- `VAPID_PUBLIC_KEY`: the VAPID public key
- `VAPID_PRIVATE_KEY`: the VAPID private key
- `VAPID_SUBJECT`: `mailto:medimate.lk@gmail.com`
- `PUSH_DISPATCH_TOKEN`: the random 32-byte hex token generated above

The existing `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` Edge Function environment variables are used server-side by the dispatcher. They must never be copied to the browser.

Deploy the Edge Functions after the database migration has been tested and applied:

```bash
supabase functions deploy medimate-device --project-ref ydoshqpfdcquryungybs --no-verify-jwt
supabase functions deploy medimate-push --project-ref ydoshqpfdcquryungybs --no-verify-jwt
```

Both functions validate their own caller: the device endpoint uses the provisioned device token or a signed-in Guardian session; the push dispatcher requires the private `x-medimate-dispatch-token` header.

## 4. Store the dispatcher URL and token in Supabase Vault

Run the following SQL in the Supabase SQL Editor after replacing the placeholder with the same private token configured as `PUSH_DISPATCH_TOKEN`. Do not save the placeholder in a migration or repository file.

```sql
select vault.create_secret(
  'https://ydoshqpfdcquryungybs.supabase.co/functions/v1/medimate-push',
  'medimate_push_function_url'
);

select vault.create_secret(
  '<INSERT THE SAME PRIVATE PUSH_DISPATCH_TOKEN>',
  'medimate_push_dispatch_token'
);
```

The migration enables `pg_net`. Schedule the secure Edge Function invocation once per minute:

```sql
select cron.schedule(
  'medimate-minute-push-dispatch',
  '* * * * *',
  $job$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'medimate_push_function_url'
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-medimate-dispatch-token', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'medimate_push_dispatch_token'
        )
      ),
      body := '{}'::jsonb
    );
  $job$
);
```

The SQL call sends the dispatcher token in a pg_net request header. Supabase documents that pg_net temporarily stores decrypted request headers in its queue while the HTTP request is pending. Keep database access tightly scoped and use this dedicated dispatcher token, never a Supabase service-role/secret key, for the cron call. Rotate the dispatcher token in both Vault and Edge Function secrets together.

## 5. User setup

- Android Chrome and supported desktop browsers: open Medi-Mate, sign in, go to **Account Settings → Phone notifications**, and choose **Enable notifications**.
- iPhone/iPad: in Safari, use **Share → Add to Home Screen**, open Medi-Mate from the Home Screen icon, sign in, then enable notifications in Account Settings. iOS/iPadOS Web Push is available to Home Screen web apps on supported releases, not ordinary Safari tabs.
- The user can disable the subscription on that browser from the same settings card.
- Sound and lock-screen display are controlled by phone/browser notification settings. The push payload intentionally contains only generic text; users must open Medi-Mate to see the notification details.

## 6. Verification

Use a separate staging branch and synthetic accounts first. Check the Supabase `push_delivery_jobs` table and Edge Function logs; then send a test notification only to a developer-owned test subscription. Do not send test reminders to the customer's account or use real medication data as a test.

Web Push cannot overcome device-level notification denial, battery restrictions, offline connectivity, or unsupported browser/OS combinations. A successful server delivery response confirms delivery to the push service, not that a human viewed the alert.
