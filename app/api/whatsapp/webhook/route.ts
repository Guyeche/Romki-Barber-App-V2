import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/server/supabase';
import { isStopMessage, sendText } from '../../../../lib/whatsapp';
import { normalizeIsraeliPhone } from '../../../../lib/phone';

// Meta WhatsApp webhook. Its only job here is opt-out handling: a customer replying
// "הסר" / "stop" to the weekly broadcast is marked opted_out and confirmed.
// Everything else is acknowledged and ignored (Meta aggressively retries non-200s,
// so this route must always answer 200 fast once the request is authentic).

export const dynamic = 'force-dynamic';

// Verification handshake: Meta calls this once when the webhook URL is configured.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const mode = params.get('hub.mode');
  const token = params.get('hub.verify_token');
  const challenge = params.get('hub.challenge');

  if (mode === 'subscribe' && token && token === process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
    return new Response(challenge ?? '', { status: 200 });
  }
  return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
}

export async function POST(request: Request) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ received: true });
  }

  try {
    for (const entry of body?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        for (const message of change?.value?.messages ?? []) {
          if (message?.type !== 'text') continue;
          if (!isStopMessage(message?.text?.body ?? '')) continue;

          const phone = normalizeIsraeliPhone(message?.from ?? '');
          if (!phone) continue;

          const { error } = await supabase
            .from('customers')
            .update({ opted_out: true })
            .eq('phone', phone);

          if (error) {
            console.error('Opt-out update failed for', phone, error);
            continue;
          }

          // Confirmation is free-form text: the customer's own message opened the
          // 24h service window. Best-effort — opt-out already took effect.
          try {
            await sendText(phone, 'הוסרת מרשימת התפוצה. תודה!');
          } catch (e) {
            console.error('Opt-out confirmation failed for', phone, e);
          }
        }
      }
    }
  } catch (e) {
    // Never bubble errors into a non-200: Meta would retry the same payload for days.
    console.error('Webhook processing error:', e);
  }

  return NextResponse.json({ received: true });
}
