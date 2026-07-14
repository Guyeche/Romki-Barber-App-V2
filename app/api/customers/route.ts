import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '../../../lib/server/supabase';
import { normalizeIsraeliPhone } from '../../../lib/phone';

// Admin CRUD for the WhatsApp broadcast list. All verbs require the admin session.

export const dynamic = 'force-dynamic';

function isAdmin(): boolean {
  const session = cookies().get('admin_session');
  return session?.value === 'true';
}

// GET /api/customers -> the full list + recent run history + broadcast settings
export async function GET() {
  if (!isAdmin()) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [{ data: customers, error: customersError }, { data: runs }, { data: settings }] = await Promise.all([
    supabase.from('customers').select('*').order('created_at', { ascending: false }),
    supabase.from('broadcast_runs').select('*').order('started_at', { ascending: false }).limit(10),
    supabase.from('app_settings').select('key, value').in('key', ['broadcast_enabled', 'broadcast_template_name']),
  ]);

  if (customersError) {
    return NextResponse.json({ error: customersError.message }, { status: 500 });
  }

  const settingsMap: Record<string, unknown> = {};
  for (const row of settings ?? []) settingsMap[row.key] = row.value;

  return NextResponse.json({
    customers: customers ?? [],
    runs: runs ?? [],
    enabled: settingsMap['broadcast_enabled'] === true || settingsMap['broadcast_enabled'] === 'true',
    templateName: settingsMap['broadcast_template_name'] ?? '',
  });
}

// POST /api/customers
//   { name?, phone }    -> add one customer (source 'manual')
//   { import: "..." }   -> bulk import, one entry per line: "phone" or "name, phone"
export async function POST(request: Request) {
  if (!isAdmin()) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();

    if (typeof body.import === 'string') {
      return NextResponse.json(await bulkImport(body.import));
    }

    const normalized = normalizeIsraeliPhone(body.phone ?? '');
    if (!normalized) {
      return NextResponse.json({ error: 'Invalid phone number' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('customers')
      .upsert(
        [{ phone: normalized, name: body.name?.trim() || null, source: 'manual' }],
        { onConflict: 'phone', ignoreDuplicates: true }
      )
      .select();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Empty data = the phone already existed (duplicate ignored).
    return NextResponse.json({ added: data?.length ?? 0, skipped: data?.length ? 0 : 1 });
  } catch (e) {
    console.error('Error adding customer:', e);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

async function bulkImport(raw: string) {
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const seen = new Set<string>();
  const rows: { phone: string; name: string | null; source: string }[] = [];
  const invalid: string[] = [];

  for (const line of lines) {
    // Accept "phone", "name, phone" or "phone, name" — whichever half normalizes wins.
    const parts = line.split(',').map(p => p.trim());
    let phone: string | null = null;
    let name: string | null = null;

    if (parts.length === 1) {
      phone = normalizeIsraeliPhone(parts[0]);
    } else {
      const first = normalizeIsraeliPhone(parts[0]);
      const second = normalizeIsraeliPhone(parts[parts.length - 1]);
      if (second) {
        phone = second;
        name = parts.slice(0, -1).join(', ') || null;
      } else if (first) {
        phone = first;
        name = parts.slice(1).join(', ') || null;
      }
    }

    if (!phone) {
      invalid.push(line);
      continue;
    }
    if (seen.has(phone)) continue;
    seen.add(phone);
    rows.push({ phone, name, source: 'import' });
  }

  if (rows.length === 0) {
    return { added: 0, skipped: 0, invalid };
  }

  const { data, error } = await supabase
    .from('customers')
    .upsert(rows, { onConflict: 'phone', ignoreDuplicates: true })
    .select('phone');

  if (error) {
    throw new Error(error.message);
  }

  const added = data?.length ?? 0;
  return { added, skipped: rows.length - added, invalid };
}

// PATCH /api/customers  { id, opted_out } -> manual opt-out / opt-in
export async function PATCH(request: Request) {
  if (!isAdmin()) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id, opted_out } = await request.json();
    if (typeof id !== 'number' || typeof opted_out !== 'boolean') {
      return NextResponse.json({ error: 'Missing id / opted_out' }, { status: 400 });
    }

    const { error } = await supabase.from('customers').update({ opted_out }).eq('id', id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error('Error updating customer:', e);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// DELETE /api/customers?id=123
export async function DELETE(request: Request) {
  if (!isAdmin()) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const id = new URL(request.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  }

  const { error } = await supabase.from('customers').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
