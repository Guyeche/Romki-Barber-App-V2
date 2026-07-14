'use client'

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

interface Customer {
  id: number;
  phone: string;
  name: string | null;
  source: string;
  opted_out: boolean;
  created_at: string;
}

interface BroadcastRun {
  id: number;
  started_at: string;
  finished_at: string | null;
  total: number | null;
  sent: number | null;
  failed: number | null;
  status: string;
  details: { errors?: { phone: string; error: string }[]; reason?: string; dryRun?: boolean } | null;
}

interface Props {
  initialCustomers: Customer[];
  initialRuns: BroadcastRun[];
  initialEnabled: boolean;
  templateName: string;
}

const cardClasses = 'bg-coal/90 backdrop-blur-sm rounded-2xl border border-line p-6';
const inputClasses = 'block w-full px-4 py-2.5 text-cream bg-ink border border-line rounded-lg placeholder-smoke/50 focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold/50 transition-colors sm:text-sm';
const buttonClasses = 'px-4 py-2 text-sm font-semibold text-ink bg-gold rounded-lg hover:bg-gold-bright transition-colors disabled:opacity-50';

export default function BroadcastManager({ initialCustomers, initialRuns, initialEnabled, templateName }: Props) {
  const t = useTranslations('admin.broadcast');
  const router = useRouter();

  const [customers, setCustomers] = useState(initialCustomers);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [busy, setBusy] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [importResult, setImportResult] = useState<string | null>(null);
  const [invalidLines, setInvalidLines] = useState<string[]>([]);
  const [addName, setAddName] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [expandedRun, setExpandedRun] = useState<number | null>(null);

  const refreshCustomers = async () => {
    const res = await fetch('/api/customers');
    if (res.ok) {
      const data = await res.json();
      setCustomers(data.customers);
    }
    router.refresh();
  };

  const toggleEnabled = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/broadcast', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !enabled }),
      });
      if (res.ok) setEnabled(!enabled);
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setBusy(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: testPhone }),
      });
      const data = await res.json();
      setTestResult(res.ok ? t('testSent') : `${t('testFailed')}: ${data.error}`);
    } catch {
      setTestResult(t('testFailed'));
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    setBusy(true);
    setImportResult(null);
    setInvalidLines([]);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ import: importText }),
      });
      const data = await res.json();
      if (res.ok) {
        setImportResult(t('importResult', { added: data.added, skipped: data.skipped, invalid: data.invalid.length }));
        setInvalidLines(data.invalid);
        setImportText('');
        await refreshCustomers();
      } else {
        setImportResult(data.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const addCustomer = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: addName, phone: addPhone }),
      });
      if (res.ok) {
        setAddName('');
        setAddPhone('');
        await refreshCustomers();
      } else {
        const data = await res.json();
        alert(data.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleOptOut = async (customer: Customer) => {
    await fetch('/api/customers', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: customer.id, opted_out: !customer.opted_out }),
    });
    await refreshCustomers();
  };

  const removeCustomer = async (customer: Customer) => {
    if (!confirm(t('confirmDelete', { phone: customer.phone }))) return;
    await fetch(`/api/customers?id=${customer.id}`, { method: 'DELETE' });
    await refreshCustomers();
  };

  const activeCount = customers.filter(c => !c.opted_out).length;

  return (
    <div className="space-y-6">
      {/* Status */}
      <div className={cardClasses}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">{t('statusTitle')}</h2>
            <p className="text-sm text-smoke mt-1">{t('nextSend')}</p>
          </div>
          <button
            onClick={toggleEnabled}
            disabled={busy}
            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${enabled ? 'bg-gold' : 'bg-line'}`}
            aria-label={enabled ? t('enabled') : t('disabled')}
          >
            <span className={`inline-block h-5 w-5 transform rounded-full bg-ink transition-transform ${enabled ? 'ltr:translate-x-6 rtl:-translate-x-6' : 'ltr:translate-x-1 rtl:-translate-x-1'}`} />
          </button>
        </div>
        <p className={`mt-2 text-sm font-medium ${enabled ? 'text-gold' : 'text-smoke'}`}>
          {enabled ? t('enabled') : t('disabled')}
        </p>
        <div className="mt-4 pt-4 border-t border-line text-sm text-smoke">
          <p>{t('template')}: <span className="text-cream font-mono">{templateName || '—'}</span></p>
          <p className="mt-1">{t('templateNote')}</p>
        </div>
      </div>

      {/* Test send */}
      <div className={cardClasses}>
        <h2 className="text-lg font-semibold mb-3">{t('testTitle')}</h2>
        <div className="flex gap-3">
          <input
            type="tel"
            dir="ltr"
            value={testPhone}
            onChange={e => setTestPhone(e.target.value)}
            placeholder="052-1234567"
            className={inputClasses}
          />
          <button onClick={sendTest} disabled={busy || !testPhone.trim()} className={`${buttonClasses} whitespace-nowrap`}>
            {t('testSend')}
          </button>
        </div>
        {testResult && <p className="mt-3 text-sm text-smoke">{testResult}</p>}
      </div>

      {/* Bulk import */}
      <div className={cardClasses}>
        <h2 className="text-lg font-semibold mb-1">{t('importTitle')}</h2>
        <p className="text-sm text-smoke mb-3">{t('importHint')}</p>
        <textarea
          dir="ltr"
          rows={6}
          value={importText}
          onChange={e => setImportText(e.target.value)}
          placeholder={'0521234567\nDavid, 052-765-4321'}
          className={`${inputClasses} font-mono`}
        />
        <div className="mt-3 flex items-center gap-4">
          <button onClick={runImport} disabled={busy || !importText.trim()} className={buttonClasses}>
            {t('importButton')}
          </button>
          {importResult && <p className="text-sm text-smoke">{importResult}</p>}
        </div>
        {invalidLines.length > 0 && (
          <div className="mt-3 text-sm text-red-400">
            <p>{t('invalidLines')}:</p>
            <ul className="mt-1 font-mono text-xs space-y-0.5" dir="ltr">
              {invalidLines.map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          </div>
        )}
      </div>

      {/* Customer list */}
      <div className={cardClasses}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">{t('customersTitle')}</h2>
          <span className="text-sm text-smoke">{t('customerCount', { active: activeCount, total: customers.length })}</span>
        </div>

        <div className="flex gap-3 mb-5">
          <input
            type="text"
            value={addName}
            onChange={e => setAddName(e.target.value)}
            placeholder={t('name')}
            className={inputClasses}
          />
          <input
            type="tel"
            dir="ltr"
            value={addPhone}
            onChange={e => setAddPhone(e.target.value)}
            placeholder="052-1234567"
            className={inputClasses}
          />
          <button onClick={addCustomer} disabled={busy || !addPhone.trim()} className={`${buttonClasses} whitespace-nowrap`}>
            {t('add')}
          </button>
        </div>

        {customers.length === 0 ? (
          <p className="text-sm text-smoke">{t('empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-start text-xs uppercase tracking-wider text-smoke border-b border-line">
                  <th className="py-2 text-start">{t('name')}</th>
                  <th className="py-2 text-start">{t('phone')}</th>
                  <th className="py-2 text-start">{t('source')}</th>
                  <th className="py-2 text-start">{t('status')}</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody>
                {customers.map(c => (
                  <tr key={c.id} className="border-b border-line/50">
                    <td className="py-2.5">{c.name || '—'}</td>
                    <td className="py-2.5 font-mono" dir="ltr">{c.phone}</td>
                    <td className="py-2.5 text-smoke">{t(`sources.${c.source}` as any)}</td>
                    <td className="py-2.5">
                      {c.opted_out
                        ? <span className="text-red-400">{t('optedOut')}</span>
                        : <span className="text-gold">{t('active')}</span>}
                    </td>
                    <td className="py-2.5 text-end whitespace-nowrap">
                      <button onClick={() => toggleOptOut(c)} className="text-xs text-smoke hover:text-cream transition-colors me-3">
                        {c.opted_out ? t('optIn') : t('optOut')}
                      </button>
                      <button onClick={() => removeCustomer(c)} className="text-xs text-red-400 hover:text-red-300 transition-colors">
                        {t('delete')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Run history */}
      <div className={cardClasses}>
        <h2 className="text-lg font-semibold mb-4">{t('runsTitle')}</h2>
        {initialRuns.length === 0 ? (
          <p className="text-sm text-smoke">{t('noRuns')}</p>
        ) : (
          <ul className="space-y-2">
            {initialRuns.map(run => (
              <li key={run.id} className="border border-line/50 rounded-lg px-4 py-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-smoke" dir="ltr">
                    {new Date(run.started_at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                  <span className={
                    run.status === 'success' ? 'text-gold'
                    : run.status === 'partial' ? 'text-yellow-400'
                    : run.status === 'failed' ? 'text-red-400'
                    : 'text-smoke'
                  }>
                    {t(`runStatus.${run.status}` as any)}
                    {run.details?.dryRun ? ` (${t('dryRun')})` : ''}
                  </span>
                </div>
                {run.total !== null && (
                  <p className="mt-1 text-smoke">
                    {t('runCounts', { sent: run.sent ?? 0, total: run.total ?? 0, failed: run.failed ?? 0 })}
                  </p>
                )}
                {run.details?.reason && <p className="mt-1 text-smoke">{run.details.reason}</p>}
                {(run.details?.errors?.length ?? 0) > 0 && (
                  <div className="mt-2">
                    <button
                      onClick={() => setExpandedRun(expandedRun === run.id ? null : run.id)}
                      className="text-xs text-gold hover:text-gold-bright"
                    >
                      {expandedRun === run.id ? t('hideErrors') : t('showErrors')}
                    </button>
                    {expandedRun === run.id && (
                      <ul className="mt-2 space-y-1 text-xs text-red-400 font-mono" dir="ltr">
                        {run.details!.errors!.map((err, i) => (
                          <li key={i}>{err.phone} — {err.error}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
