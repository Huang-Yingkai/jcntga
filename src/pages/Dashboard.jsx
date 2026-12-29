import AnnouncementFeed from '../components/AnnouncementFeed.jsx';
import { expiryInfo, directoryStatus, latestRenewal } from '../lib/membership.js';
import AssociationLogo from '../components/AssociationLogo.jsx';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { downloadReceipt, generateReceipt, listReceiptRenewals } from '../lib/receipts.js';

const PROFILE_LOAD_ERROR = 'Unable to load your profile. Please refresh the page or sign in again.';

function formatDate(value, timeZone) {
  if (!value) return 'Not set';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat('en-MY', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(date);
}

function formatStatus(value) {
  if (!value) return 'Unknown';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function OfficialReceipts({ userId }) {
  const [renewals, setRenewals] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    let active = true;
    listReceiptRenewals(userId).then(
      (rows) => { if (active) setRenewals(rows); },
      () => { if (active) setLoadError('Unable to load your official receipts. Refresh to try again.'); },
    );
    return () => { active = false; };
  }, [userId]);

  async function handleReceipt(renewal, action) {
    setBusyId(renewal.id);
    setFeedback(null);
    try {
      if (action === 'download') {
        await downloadReceipt(renewal.receipt);
      } else {
        const receipt = await generateReceipt(renewal.id, action === 'regenerate');
        setRenewals((rows) => rows.map((row) => row.id === renewal.id ? { ...row, receipt } : row));
        setFeedback({ id: renewal.id, message: 'Official receipt is ready to download.' });
      }
    } catch (error) {
      setFeedback({ id: renewal.id, message: error.message, error: true });
    } finally {
      setBusyId(null);
    }
  }

  const buttonStyle = 'min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold disabled:opacity-50';

  return (
    <section id="receipts" aria-labelledby="official-receipts-heading" className="mt-6 rounded-2xl border border-slate-300 bg-white p-4">
      <h2 id="official-receipts-heading" className="text-lg font-extrabold">Official receipts</h2>
      {loadError && <p role="alert" className="mt-3 text-sm text-red-700">{loadError}</p>}
      {!loadError && renewals === null && <p role="status" className="mt-3 text-sm">Loading receipts…</p>}
      {renewals?.length === 0 && <p className="mt-3 text-sm text-slate-700">Receipts are available after a renewal is approved.</p>}
      {renewals?.map((renewal) => (
        <article key={renewal.id} className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <h3 className="font-bold">{renewal.years}-Year Membership Renewal</h3>
          <p className="mt-1 break-words text-sm text-slate-700">
            {renewal.receipt?.receipt_number || (renewal.reviewed_at
              ? `Approved ${formatDate(renewal.reviewed_at, 'Asia/Kuala_Lumpur')}`
              : 'Approval date unavailable')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {renewal.receipt ? (
              <>
                <button type="button" disabled={busyId !== null} className={`${buttonStyle} bg-slate-900 text-white`} onClick={() => handleReceipt(renewal, 'download')}>
                  Download PDF
                </button>
                <button type="button" disabled={busyId !== null} className={buttonStyle} onClick={() => handleReceipt(renewal, 'regenerate')}>
                  Regenerate PDF
                </button>
              </>
            ) : (
              <button type="button" disabled={busyId !== null} className={`${buttonStyle} bg-slate-900 text-white`} onClick={() => handleReceipt(renewal, 'generate')}>
                Generate receipt
              </button>
            )}
          </div>
          {busyId === renewal.id && <p role="status" className="mt-2 text-sm">Working…</p>}
          {feedback?.id === renewal.id && (
            <p role={feedback.error ? 'alert' : 'status'} className={`mt-2 text-sm ${feedback.error ? 'text-red-700' : 'text-emerald-800'}`}>
              {feedback.message}
            </p>
          )}
        </article>
      ))}
    </section>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [request, setRequest] = useState(null);
  const [profile, setProfile] = useState({});
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    async function loadProfile() {
      try {
        const { getCurrentProfile, supabase } = await import('../lib/supabase.js');
        const currentProfile = await getCurrentProfile();

        if (!isMounted) return;

        if (!currentProfile) {
          // Never fall back to placeholder data.
          setProfile({});
          setLoadError(PROFILE_LOAD_ERROR);
          return;
        }

        setProfile(currentProfile);
        if (currentProfile.role === 'member') {
          const row = await latestRenewal(supabase, currentProfile.id).catch(() => false);
          if (!isMounted) return;
          setRequest(row);
        }
        setLoadError('');
      } catch (error) {
        console.error('Profile load failed:', error);
        if (isMounted) {
          setProfile({});
          setLoadError(PROFILE_LOAD_ERROR);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadProfile();

    return () => {
      isMounted = false;
    };
  }, []);

  const expiry = expiryInfo(profile.membership_expiry);
  const memberStatus = directoryStatus({ ...profile, expiry_status: expiry.status });
  const statusClasses = useMemo(() => {
    const status = memberStatus;
    if (status === 'expired') return 'bg-red-100 text-red-900 border-red-300';
    if (status === 'active') {
      return 'bg-emerald-100 text-emerald-900 border-emerald-300';
    }
    if (status === 'pending' || status === 'expiring soon') {
      return 'bg-amber-100 text-amber-900 border-amber-300';
    }
    return 'bg-slate-200 text-slate-800 border-slate-300';
  }, [memberStatus]);

  const handleSignOut = async () => {
    try {
      const { supabase } = await import('../lib/supabase.js');
      await supabase.auth.signOut();
      navigate('/login', { replace: true });
    } catch (error) {
      console.error('Sign out failed:', error);
    }
  };

  return (
    <main className="min-h-screen bg-[#f6f1e8] pb-24 text-slate-900">
      <div className="mx-auto max-w-md px-4 pb-8 pt-6">
        <header className="mb-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-700">JCNTGA</p>
            <AssociationLogo />
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Dashboard</h1>
          </div>
          <div className="flex items-center gap-2">
            <div className="rounded-full border-2 border-blue-800 bg-blue-100 px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-blue-900">
              {loading ? 'Loading' : formatStatus(memberStatus)}
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[44px] rounded-xl border-2 border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-white"
            >
              Sign Out
            </button>
          </div>
        </header>

        {loadError ? (
          <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{loadError}</div>
        ) : null}

        <section className="overflow-hidden rounded-[28px] border border-slate-300 bg-gradient-to-br from-slate-900 via-slate-800 to-amber-900 text-white shadow-[0_18px_42px_rgba(15,23,42,0.2)]">
          <div className="border-b border-white/20 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-200">Membership</span>
              <span className="rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-100">
                IC Guide
              </span>
            </div>
            <div className="mt-6">
              <p className="text-xs uppercase tracking-[0.16em] text-slate-300">Guide</p>
              <h2 className="mt-2 text-2xl font-extrabold leading-tight">{profile.full_name || 'Tourist Guide'}</h2>
            </div>
          </div>

          <div className="space-y-4 p-5">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <p className="text-[11px] uppercase tracking-[0.16em] text-slate-300">Status</p>
              <div className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${statusClasses}`}>
                {formatStatus(profile.membership_status)}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <p className="text-[11px] uppercase tracking-[0.16em] text-slate-300">Membership expiry</p>
              <p className="mt-2 text-lg font-bold text-white">{formatDate(profile.membership_expiry, 'Asia/Kuala_Lumpur')}</p>
              <p className="text-sm text-amber-100">{expiry.label}</p>
            </div>
          </div>
        </section>

        {profile.role === 'member' && request && (
          <section className="mt-4 rounded-2xl border border-blue-200 bg-white p-4 text-sm">
            <h2 className="font-extrabold text-blue-950">Latest renewal · {formatStatus(request.status)}</h2>
            <p className="mt-1">Submitted {formatDate(request.created_at, 'Asia/Kuala_Lumpur')} · {request.years} year{request.years === 1 ? '' : 's'}</p>
            {request.status === 'pending' && <p className="mt-1 text-blue-900">Payment proof received. Awaiting verification.</p>}
            {request.status === 'rejected' && <p className="mt-1 break-words text-red-800">Reason: {request.reject_reason}</p>}
            {request.status === 'approved' && <p className="mt-1 text-emerald-800"><a href="#receipts" className="underline">View official receipts</a></p>}
          </section>
        )}
        {request === false && <p role="alert" className="mt-3">Renewal status unavailable. Check the Renew page before paying.</p>}
        <section className="mt-6 space-y-4">
          <Link
            to="/profile"
            className="flex min-h-[52px] w-full items-center justify-center rounded-2xl border-2 border-blue-800 bg-blue-100 px-4 py-3 text-base font-bold text-blue-900 shadow-[0_8px_18px_rgba(30,64,175,0.15)] transition hover:bg-blue-200"
          >
            View Profile
          </Link>

          {!loading && profile.role === 'member' && request?.status !== 'pending' && <Link
            to="/renew"
            className="flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-amber-500 px-4 py-3 text-base font-bold text-slate-900 shadow-[0_8px_18px_rgba(245,158,11,0.28)] transition hover:bg-amber-400"
          >
            {request?.status === 'rejected' ? 'Resubmit payment proof' : request === false ? 'Check renewal status' : 'Renew Membership'}
          </Link>}
        </section>
        {profile.id && profile.role === 'member' && <AnnouncementFeed />}
        {profile.id && profile.role === 'member' && <OfficialReceipts key={profile.id} userId={profile.id} />}
      </div>

      <nav className="fixed inset-x-0 bottom-0 border-t border-slate-300 bg-white/95 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-2 shadow-[0_-8px_20px_rgba(15,23,42,0.08)] backdrop-blur-sm">
        <div className="mx-auto grid max-w-md grid-cols-4 gap-2">
          <Link
            to="/dashboard"
            className="flex min-h-[52px] flex-col items-center justify-center rounded-xl border-2 border-blue-800 bg-blue-100 text-blue-900 font-bold"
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
            className="flex min-h-[52px] flex-col items-center justify-center rounded-xl bg-slate-100 text-slate-900"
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
