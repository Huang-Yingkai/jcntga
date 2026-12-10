import AssociationLogo from '../components/AssociationLogo.jsx';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getCurrentProfile } from '../lib/supabase.js';
import { RECEIPT_COLUMN, getDownloadUrl, getViewUrl, listReceipts } from '../lib/vault.js';

const LIST_ERROR = 'Unable to load your receipts. Please try again.';
const ACTION_ERROR = 'Unable to open or download this receipt. Please try again.';

function formatDate(value) {
  if (!value) return 'Not set';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat('en-MY', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function getFileDate(value) {
  if (!value) return 'unknown-date';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'unknown-date';

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatAmount(value) {
  const amount = Number(value ?? 0);
  return `RM ${amount.toFixed(0)}`;
}

function getStatusClasses(status) {
  const normalized = (status || 'pending').toLowerCase();

  if (normalized === 'approved' || normalized === 'active') {
    return 'border-emerald-300 bg-emerald-100 text-emerald-900';
  }
  if (normalized === 'pending') {
    return 'border-amber-300 bg-amber-100 text-amber-900';
  }
  return 'border-slate-300 bg-slate-200 text-slate-800';
}

export default function Vault() {
  const navigate = useNavigate();
  const [receipts, setReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyAction, setBusyAction] = useState(null);

  useEffect(() => {
    let isMounted = true;

    async function loadVault() {
      try {
        const profile = await getCurrentProfile();

        if (!isMounted) return;

        if (!profile) {
          navigate('/login', { replace: true });
          return;
        }

        if (profile.role !== 'member') {
          navigate(profile.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
          return;
        }

        const currentReceipts = await listReceipts(profile.id);

        if (!isMounted) return;
        setReceipts(currentReceipts);
        setError('');
      } catch (err) {
        console.error('Vault receipt load failed:', err);
        if (isMounted) {
          setReceipts([]);
          setError(LIST_ERROR);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadVault();

    return () => {
      isMounted = false;
    };
  }, [navigate]);

  const handleView = async (receipt) => {
    const previewWindow = window.open('', '_blank');

    if (previewWindow) {
      previewWindow.opener = null;
    }

    setBusyAction({ id: receipt.id, action: 'view' });
    setError('');

    try {
      if (!previewWindow) {
        throw new Error('The browser blocked the new tab.');
      }

      const url = await getViewUrl(receipt[RECEIPT_COLUMN], receipt.bucket);
      if (!url) {
        throw new Error('A signed receipt URL was not returned.');
      }

      previewWindow.location.href = url;
    } catch (err) {
      console.error('Vault receipt view failed:', err);
      if (previewWindow && !previewWindow.closed) {
        previewWindow.close();
      }
      setError(ACTION_ERROR);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownload = async (receipt) => {
    setBusyAction({ id: receipt.id, action: 'download' });
    setError('');

    try {
      const fileName = receipt.receipt_number
        ? `${receipt.receipt_number}.pdf`
        : `JCNTGA-receipt-${getFileDate(receipt.created_at)}-${String(receipt.id).slice(0, 8)}.pdf`;
      const url = await getDownloadUrl(receipt[RECEIPT_COLUMN], fileName, receipt.bucket);
      if (!url) {
        throw new Error('A signed receipt URL was not returned.');
      }

      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      console.error('Vault receipt download failed:', err);
      setError(ACTION_ERROR);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <main className="min-h-screen bg-[#f8f3ea] pb-24 text-slate-900">
      <div className="mx-auto max-w-md px-4 pb-10 pt-6 md:max-w-2xl lg:max-w-4xl">
        <header className="mb-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-700">JCNTGA</p>
            <AssociationLogo />
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Vault</h1>
          </div>
        </header>

        {error ? (
          <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="rounded-2xl border border-slate-300 bg-white p-4 text-base font-semibold text-slate-700 shadow-sm">
            Loading receipts...
          </div>
        ) : receipts.length === 0 ? (
          <div className="rounded-2xl border border-slate-300 bg-white p-4 text-base text-slate-700 shadow-sm">
            No receipts yet. Your receipt appears here after your renewal is approved.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {receipts.map((receipt) => {
              const isBusy = busyAction?.id === receipt.id;
              const status = (receipt.status || 'pending').toLowerCase();

              return (
                <article
                  key={receipt.id}
                  className="rounded-2xl border border-slate-300 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Receipt date</p>
                      <p className="mt-2 text-base font-semibold text-slate-900">{formatDate(receipt.created_at)}</p>
                    </div>
                    <span className={`rounded-full border px-2.5 py-1 text-xs font-bold uppercase tracking-[0.08em] ${getStatusClasses(receipt.status)}`}>
                      {status}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Years</p>
                      <p className="mt-2 text-base font-semibold text-slate-900">{receipt.years}</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Amount</p>
                      <p className="mt-2 text-base font-semibold text-slate-900">{formatAmount(receipt.amount_rm)}</p>
                    </div>
                  </div>

                  <div className="mt-4 flex gap-3">
                    <button
                      type="button"
                      onClick={() => handleView(receipt)}
                      disabled={isBusy}
                      className="min-h-[48px] flex-1 rounded-xl border-2 border-blue-800 bg-blue-100 px-3 py-3 text-sm font-bold text-blue-900 transition hover:bg-blue-200 disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      {busyAction?.id === receipt.id && busyAction.action === 'view' ? 'Preparing...' : 'View'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(receipt)}
                      disabled={isBusy}
                      className="min-h-[48px] flex-1 rounded-xl border-2 border-slate-700 bg-slate-900 px-3 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      {busyAction?.id === receipt.id && busyAction.action === 'download' ? 'Preparing...' : 'Download'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <nav className="fixed inset-x-0 bottom-0 border-t border-slate-300 bg-white/95 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-2 shadow-[0_-8px_20px_rgba(15,23,42,0.08)] backdrop-blur-sm">
        <div className="mx-auto grid max-w-md grid-cols-4 gap-2">
          <Link
            to="/dashboard"
            className="flex min-h-[52px] flex-col items-center justify-center rounded-xl bg-slate-100 text-slate-900"
          >
            <span className="text-sm font-bold">Home</span>
          </Link>
          <Link
            to="/renew"
            className="flex min-h-[52px] flex-col items-center justify-center rounded-xl bg-amber-100 text-amber-900"
          >
            <span className="text-sm font-bold">Renew</span>
          </Link>
          <Link
            to="/vault"
            className="flex min-h-[52px] flex-col items-center justify-center rounded-xl border-2 border-blue-800 bg-blue-100 text-blue-900"
          >
            <span className="text-sm font-bold">Vault</span>
          </Link>
          <Link
            to="/profile"
            className="flex min-h-[52px] flex-col items-center justify-center rounded-xl bg-slate-100 text-slate-900"
          >
            <span className="text-sm font-bold">Profile</span>
          </Link>
        </div>
      </nav>
    </main>
  );
}
