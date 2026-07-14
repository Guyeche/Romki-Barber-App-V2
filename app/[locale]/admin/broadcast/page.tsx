import { supabase } from '../../../../lib/server/supabase';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations, getLocale } from 'next-intl/server';
import { Link } from '../../../../lib/routing';
import BroadcastManager from './BroadcastManager';

export const revalidate = 0;

export default async function BroadcastPage() {
  const cookieStore = cookies();
  const session = cookieStore.get('admin_session');
  const locale = await getLocale();
  const t = await getTranslations('admin.broadcast');

  if (!session || session.value !== 'true') {
    redirect(`/${locale}/admin/login`);
  }

  const [{ data: customers }, { data: runs }, { data: settings }] = await Promise.all([
    supabase.from('customers').select('*').order('created_at', { ascending: false }),
    supabase.from('broadcast_runs').select('*').order('started_at', { ascending: false }).limit(10),
    supabase.from('app_settings').select('key, value').in('key', ['broadcast_enabled', 'broadcast_template_name']),
  ]);

  const settingsMap: Record<string, unknown> = {};
  for (const row of settings ?? []) settingsMap[row.key] = row.value;

  return (
    <div className="min-h-screen text-cream p-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-2">
          <h1 className="font-display text-3xl font-bold">{t('title')}</h1>
          <Link
            href="/admin"
            className="text-sm font-medium text-gold hover:text-gold-bright transition-colors"
          >
            ← {locale === 'he' ? 'לוח בקרה' : 'Dashboard'}
          </Link>
        </div>
        <p className="text-smoke text-sm mb-8">{t('subtitle')}</p>
        <BroadcastManager
          initialCustomers={customers || []}
          initialRuns={runs || []}
          initialEnabled={settingsMap['broadcast_enabled'] === true || settingsMap['broadcast_enabled'] === 'true'}
          templateName={String(settingsMap['broadcast_template_name'] ?? '')}
        />
      </div>
    </div>
  );
}
