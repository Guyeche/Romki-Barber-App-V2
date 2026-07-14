import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '../../../lib/server/supabase';
import { sendTemplate } from '../../../lib/whatsapp';
import { normalizeIsraeliPhone } from '../../../lib/phone';
import { resend } from '../../../lib/resend';

// The weekly WhatsApp broadcast.
// GET  — triggered by Vercel Cron (Saturday evening) or manually with the CRON_SECRET
//        bearer. `?dryRun=1` runs the whole pipeline without calling Meta.
// POST — admin test-send: sends the real template to one number, no run logged.

export const dynamic = 'force-dynamic';

type SendError = { phone: string; error: string };

async function getSetting(key: string): Promise<unknown> {
  const { data } = await supabase.from('app_settings').select('value').eq('key', key).single();
  return data?.value;
}

function settingIsTrue(value: unknown): boolean {
  return value === true || value === 'true';
}

async function recordRun(fields: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.from('broadcast_runs').insert([fields]);
  if (error) console.error('Failed to record broadcast run:', error);
}

async function sendSummaryEmail(subjectSuffix: string, lines: string[]): Promise<void> {
  try {
    await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL!,
      to: process.env.BARBER_ADMIN_EMAIL!,
      subject: `תפוצת וואטסאפ שבועית — ${subjectSuffix}`,
      html: `<div dir="rtl">${lines.map(l => `<p>${l}</p>`).join('')}</div>`,
    });
  } catch (e) {
    // The broadcast itself succeeded/failed on its own terms; email is best-effort.
    console.error('Failed to send broadcast summary email:', e);
  }
}

export async function GET(request: Request) {
  const auth = request.headers.get('authorization');
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const dryRun = new URL(request.url).searchParams.get('dryRun') === '1';

  const enabled = settingIsTrue(await getSetting('broadcast_enabled'));
  if (!enabled) {
    await recordRun({ status: 'skipped', finished_at: new Date().toISOString(), details: { reason: 'disabled' } });
    return NextResponse.json({ status: 'skipped', reason: 'disabled' });
  }

  const templateName = String((await getSetting('broadcast_template_name')) ?? '');
  if (!templateName) {
    await recordRun({ status: 'failed', finished_at: new Date().toISOString(), details: { reason: 'no-template-name' } });
    return NextResponse.json({ status: 'failed', reason: 'no-template-name' }, { status: 500 });
  }

  // Double-send guard: only runs that actually sent messages block a new run.
  // Dry runs and skipped/failed runs never do (a dry run must not eat the real send).
  const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();
  const { data: recentRuns } = await supabase
    .from('broadcast_runs')
    .select('id')
    .in('status', ['success', 'partial'])
    .gte('started_at', twelveHoursAgo)
    .limit(1);

  if (recentRuns && recentRuns.length > 0) {
    await recordRun({ status: 'skipped', finished_at: new Date().toISOString(), details: { reason: 'recent-run' } });
    return NextResponse.json({ status: 'skipped', reason: 'recent-run' });
  }

  const { data: customers, error: customersError } = await supabase
    .from('customers')
    .select('id, phone')
    .eq('opted_out', false)
    .order('id', { ascending: true });

  if (customersError) {
    await recordRun({ status: 'failed', finished_at: new Date().toISOString(), details: { reason: customersError.message } });
    return NextResponse.json({ error: customersError.message }, { status: 500 });
  }

  const recipients = customers ?? [];

  if (dryRun) {
    await recordRun({
      status: 'skipped',
      finished_at: new Date().toISOString(),
      total: recipients.length,
      details: { dryRun: true },
    });
    return NextResponse.json({ status: 'dry-run', total: recipients.length, template: templateName });
  }

  const startedAt = new Date().toISOString();
  const errors: SendError[] = [];
  let sent = 0;

  for (const customer of recipients) {
    try {
      await sendTemplate(customer.phone, templateName);
      sent++;
    } catch (e) {
      errors.push({ phone: customer.phone, error: e instanceof Error ? e.message : String(e) });
    }
  }

  const status = errors.length === 0 ? 'success' : sent === 0 ? 'failed' : 'partial';

  await recordRun({
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    total: recipients.length,
    sent,
    failed: errors.length,
    status,
    details: errors.length > 0 ? { errors } : null,
  });

  const summaryLines = [`נשלחו ${sent} מתוך ${recipients.length} הודעות.`];
  if (errors.length > 0) {
    summaryLines.push(`${errors.length} נכשלו:`);
    for (const err of errors.slice(0, 20)) summaryLines.push(`${err.phone} — ${err.error}`);
    if (errors.length > 20) summaryLines.push(`...ועוד ${errors.length - 20}`);
  }
  await sendSummaryEmail(status === 'success' ? 'נשלח בהצלחה' : status === 'partial' ? 'נשלח חלקית' : 'נכשל', summaryLines);

  return NextResponse.json({ status, total: recipients.length, sent, failed: errors.length });
}

// Admin master switch: { enabled: boolean } -> flip broadcast_enabled.
export async function PUT(request: Request) {
  const session = cookies().get('admin_session');
  if (session?.value !== 'true') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { enabled } = await request.json();
    if (typeof enabled !== 'boolean') {
      return NextResponse.json({ error: 'Missing enabled boolean' }, { status: 400 });
    }

    const { error } = await supabase
      .from('app_settings')
      .upsert({ key: 'broadcast_enabled', value: enabled });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true, enabled });
  } catch (e) {
    console.error('Error toggling broadcast:', e);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// Admin test-send: { phone } -> send the real template to that single number.
export async function POST(request: Request) {
  const session = cookies().get('admin_session');
  if (session?.value !== 'true') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { phone } = await request.json();
    const normalized = normalizeIsraeliPhone(phone ?? '');
    if (!normalized) {
      return NextResponse.json({ error: 'Invalid phone number' }, { status: 400 });
    }

    const templateName = String((await getSetting('broadcast_template_name')) ?? '');
    if (!templateName) {
      return NextResponse.json({ error: 'No template name configured' }, { status: 500 });
    }

    await sendTemplate(normalized, templateName);
    return NextResponse.json({ success: true, phone: normalized });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Internal Server Error';
    console.error('Test send failed:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
