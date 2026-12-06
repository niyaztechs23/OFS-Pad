import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const titles: Record<string, string> = {
  assignment: 'New assignment',
  doubt: 'Doubt answered',
  grade: 'Work graded',
  exam: 'Exam reminder',
  announcement: 'New announcement',
};

const hrefs: Record<string, string> = {
  assignment: '/student/assignments',
  doubt: '/student/doubts',
  grade: '/student/assignments',
  exam: '/student/planner',
  announcement: '/student/announcements',
};

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (request.headers.get('x-ofs-webhook-secret') !== Deno.env.get('OFS_WEBHOOK_SECRET')) {
    return new Response('Unauthorized', { status: 401 });
  }

  const payload = await request.json().catch(() => null);
  const record = payload?.record;
  if (!record?.user_id || !record?.message) return Response.json({ delivered: 0 });

  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT')!,
    Deno.env.get('VAPID_PUBLIC_KEY')!,
    Deno.env.get('VAPID_PRIVATE_KEY')!,
  );

  const { data: subscriptions, error } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', record.user_id)
    .limit(25);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const body = JSON.stringify({
    title: titles[record.type] ?? 'OFS-PAD notification',
    body: record.message,
    href: hrefs[record.type] ?? '/student',
    tag: `ofs-pad:${record.id}`,
  });

  let delivered = 0;
  for (const subscription of subscriptions ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        body,
      );
      delivered += 1;
    } catch (sendError) {
      const status = (sendError as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await supabase.from('push_subscriptions').delete().eq('id', subscription.id);
      }
    }
  }

  return Response.json({ delivered });
});
