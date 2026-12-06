-- Forward each new academic notification to the deployed push sender.
-- The webhook credential is stored in Supabase Vault as `ofs_webhook_secret`
-- and is never committed to this repository.

create extension if not exists pg_net;

create or replace function public.notify_push_on_notification_insert()
returns trigger
language plpgsql
security definer
set search_path = public, vault, net
as $$
declare
  webhook_secret text;
begin
  select decrypted_secret
    into webhook_secret
    from vault.decrypted_secrets
   where name = 'ofs_webhook_secret'
   limit 1;

  perform net.http_post(
    url := 'https://rizdsqdabijcdjacknbz.supabase.co/functions/v1/send-push-notification',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-ofs-webhook-secret', webhook_secret
    ),
    body := jsonb_build_object(
      'type', 'INSERT',
      'table', 'notifications',
      'schema', 'public',
      'record', to_jsonb(new),
      'old_record', null
    )
  );

  return new;
end;
$$;

revoke all on function public.notify_push_on_notification_insert() from public;

drop trigger if exists notifications_push_webhook on public.notifications;

create trigger notifications_push_webhook
after insert on public.notifications
for each row
execute function public.notify_push_on_notification_insert();
