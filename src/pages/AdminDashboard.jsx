import AdminOverview from '../components/AdminOverview.jsx';
import { directoryStatus, matchesStatus, expiryInfo } from '../lib/membership.js';
import AssociationLogo from '../components/AssociationLogo.jsx';
import AnnouncementPublisher from '../components/AnnouncementPublisher.jsx';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { generateReceipt } from '../lib/receipts.js';
import { reminderUrl } from '../lib/whatsapp.js';
import { PROOF_BUCKET, getCurrentProfile, supabase } from '../lib/supabase.js';

const TAB_OPTIONS = ['Overview', 'Pending Renewals', 'Member Directory', 'Announcements'];
const STATUS_OPTIONS = ['All', 'active', 'expiring soon', 'expired', 'pending', 'inactive', 'deceased'];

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

function formatAmount(value) {
  const amount = Number(value ?? 0);
  return `RM ${amount.toFixed(0)}`;
}

function getStatusClasses(status) {
  const normalized = (status || 'pending').toLowerCase();

  if (normalized === 'active') {
    return 'border-emerald-300 bg-emerald-100 text-emerald-900';
  }
  if (normalized === 'pending' || normalized === 'expiring soon') {
    return 'border-amber-300 bg-amber-100 text-amber-900';
  }
  return 'border-slate-300 bg-slate-200 text-slate-800';
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [activeTab, setActiveTab] = useState('Overview');
  const [renewals, setRenewals] = useState([]);
  const [membersFailed, setMembersFailed] = useState(false);
  const [pendingFailed, setPendingFailed] = useState(false);
  const [members, setMembers] = useState([]);
  const [loadingRenewals, setLoadingRenewals] = useState(true);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [receiptFailures, setReceiptFailures] = useState({});
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewIsPdf, setPreviewIsPdf] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);
  const [tgNumber, setTgNumber] = useState('');
  const [savingTgNumber, setSavingTgNumber] = useState(false);
  const [tgNumberFeedback, setTgNumberFeedback] = useState(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const pendingCount = renewals.length;

  const filteredMembers = useMemo(() => {
    const normalized = memberSearch.trim().toLowerCase();

    return members.filter((member) => {
      const searchMatch =
        !normalized ||
        `${member.full_name || ''}`.toLowerCase().includes(normalized) ||
        `${member.tg_num || ''}`.toLowerCase().includes(normalized) ||
        `${member.ic_number || ''}`.toLowerCase().includes(normalized) ||
        `${member.phone || ''}`.toLowerCase().includes(normalized);

      return searchMatch && matchesStatus(member, statusFilter);
    });
  }, [memberSearch, members, statusFilter]);

  async function loadPendingRenewals() {
    try {
      const { data, error: fetchError } = await supabase
        .from('renewals')
        .select(
          `
            id,
            years,
            amount_rm,
            proof_path,
            created_at,
            profiles:member_id (
              full_name,
              ic_number,
              membership_expiry
            )
          `
        )
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

      if (fetchError) {
        throw fetchError;
      }

      setPendingFailed(false);
      setRenewals(data ?? []);
    } catch (err) {
      setPendingFailed(true);
      setError(err.message || 'Unable to load pending renewals.');
    }
  }

  async function loadMembers() {
    try {
      let { data, error: fetchError } = await supabase
        .from('member_expiry')
        .select('*')
        .order('full_name', { ascending: true });

      // During rollout PostgREST may not have migration 014 in its schema cache yet.
      if (fetchError?.code === 'PGRST205') {
        const result = await supabase.from('profiles').select('*').eq('role', 'member')
          .order('full_name', { ascending: true });
        if (result.error) throw result.error;
        data = result.data.map(row => ({ ...row, expiry_status: expiryInfo(row.membership_expiry).status }));
      } else if (fetchError) {
        throw fetchError;
      }

      setMembersFailed(false);
      setMembers(data ?? []);
    } catch (err) {
      setMembersFailed(true);
      setError(err.message || 'Unable to load member directory.');
    }
  }

  useEffect(() => {
    let active = true;

    async function loadAdminScreen() {
      try {
        const currentProfile = await getCurrentProfile();
        if (!active) return;

        if (!currentProfile || currentProfile.role !== 'admin') {
          navigate('/login', { replace: true });
          return;
        }

        setProfile(currentProfile);

        await Promise.all([loadPendingRenewals(), loadMembers()]);
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load admin dashboard.');
        }
      } finally {
        if (active) {
          setLoadingRenewals(false);
          setLoadingMembers(false);
        }
      }
    }

    loadAdminScreen();

    return () => {
      active = false;
    };
  }, [navigate]);

  const handleSignOut = async () => {
    try {
      await supabase.auth.signOut();
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to sign out.');
    }
  };

  const handleViewReceipt = async (renewal) => {
    if (!renewal?.proof_path) {
      setError('No receipt was attached to this renewal.');
      return;
    }

    try {
      const { data, error: signedUrlError } = await supabase.storage
        .from(PROOF_BUCKET)
        .createSignedUrl(renewal.proof_path, 60);

      if (signedUrlError) {
        throw signedUrlError;
      }

      const proofPath = renewal?.proof_path || '';
      setPreviewTitle(`${renewal.profiles?.full_name || 'Member'} payment proof`);
      setPreviewUrl(data?.signedUrl || '');
      setPreviewIsPdf(/\.pdf$/i.test(proofPath));
    } catch (err) {
      setError(err.message || 'Unable to load the payment receipt.');
    }
  };

  async function publishReceipt(renewalId, memberName) {
    try {
      await generateReceipt(renewalId);
      setReceiptFailures((failures) => {
        const remaining = { ...failures };
        delete remaining[renewalId];
        return remaining;
      });
      setSuccess(`Approved ${memberName}'s renewal and issued the official receipt.`);
    } catch (error) {
      setSuccess('');
      setReceiptFailures((failures) => ({
        ...failures,
        [renewalId]: { memberName, message: error.message },
      }));
    }
  }

  async function retryReceipt(renewalId, memberName) {
    setBusyId(renewalId);
    setSuccess('');
    try {
      await publishReceipt(renewalId, memberName);
    } finally {
      setBusyId(null);
    }
  }

  const handleApprove = async (renewal) => {
    setError('');
    setSuccess('');
    setBusyId(renewal.id);

    try {
      const { error: approveError } = await supabase.rpc('approve_renewal', {
        p_renewal_id: renewal.id,
      });

      if (approveError) {
        throw approveError;
      }

      const memberName = renewal.profiles?.full_name || 'the member';
      setSuccess(`Approved ${memberName}'s renewal. Generating the official receipt…`);
      await Promise.all([publishReceipt(renewal.id, memberName), loadPendingRenewals(), loadMembers()]);
    } catch (err) {
      setError(err.message || 'Unable to approve this renewal.');
    } finally {
      setBusyId(null);
    }
  };

  function openMemberDetails(member) {
    setSelectedMember(member);
    setTgNumber(member.tg_num ?? '');
    setTgNumberFeedback(null);
  }

  async function saveTgNumber(event) {
    event.preventDefault();
    const memberId = selectedMember.id;
    setSavingTgNumber(true);
    setTgNumberFeedback(null);
    try {
      const { data, error: updateError } = await supabase.from('profiles')
        .update({ tg_num: tgNumber.trim() || null })
        .eq('id', memberId)
        .select('tg_num')
        .single();
      if (updateError) throw updateError;
      setMembers((rows) => rows.map((row) => row.id === memberId ? { ...row, ...data } : row));
      setSelectedMember((member) => ({ ...member, ...data }));
      setTgNumber(data.tg_num ?? '');
      setTgNumberFeedback({ message: 'TG Number saved.' });
    } catch {
      setTgNumberFeedback({ message: 'Unable to save the TG Number. Please try again.', error: true });
    } finally {
      setSavingTgNumber(false);
    }
  }

  const handleReject = async (renewal) => {
    const reason = window.prompt('Enter a reason for rejecting this renewal request:');

    if (!reason || !reason.trim()) {
      setError('A rejection reason is required.');
      return;
    }

    setError('');
    setSuccess('');
    setBusyId(renewal.id);

    try {
      const { error: rejectError } = await supabase.rpc('reject_renewal', {
        p_renewal_id: renewal.id,
        p_reason: reason.trim(),
      });

      if (rejectError) {
        throw rejectError;
      }

      setSuccess(`Rejected ${renewal.profiles?.full_name || 'member'} renewal.`);
      await Promise.all([loadPendingRenewals(), loadMembers()]);
    } catch (err) {
      setError(err.message || 'Unable to reject this renewal.');
    } finally {
      setBusyId(null);
    }
  };

  if (profile?.role !== 'admin') {
    return (
      <main className="min-h-screen bg-[#f5efe7] px-4 py-8 text-slate-900">
        {error ? <p role="alert">{error} <a className="underline" href="/login">Sign in again</a></p>
          : <p role="status">Checking admin access…</p>}
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f5efe7] text-slate-900">
      <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8">
        <header className="mb-6 rounded-2xl border border-slate-800 bg-slate-900 px-5 py-4 text-white shadow-[0_16px_36px_rgba(15,23,42,0.18)]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-amber-300">JCNTGA</p>
              <AssociationLogo />
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight md:text-3xl">Admin</h1>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[44px] rounded-xl border-2 border-white bg-white px-4 py-2 text-sm font-bold text-slate-900 shadow-sm transition hover:bg-slate-100"
              >
                Sign Out
              </button>
            </div>
          </div>
        </header>

        {profile ? (
          <div className="mb-6 rounded-2xl border border-slate-300 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Signed in as</p>
                <p className="mt-2 text-xl font-extrabold text-slate-900">{profile.full_name || 'Administrator'}</p>
              </div>
              <div className="min-h-[44px] rounded-full border border-amber-300 bg-amber-100 px-4 py-2 text-sm font-bold text-amber-900">
                {pendingCount} pending renewals
              </div>
            </div>
          </div>
        ) : null}

        <div className="mb-6 grid w-full gap-3 rounded-2xl border border-slate-300 bg-white p-3 shadow-sm grid-cols-2 lg:grid-cols-4">
          {TAB_OPTIONS.map((tab) => {
            const isActive = activeTab === tab;
            const tabCount = { 'Pending Renewals': pendingCount, 'Member Directory': members.length }[tab];

            return (
              <button
                key={tab}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveTab(tab)}
                className={[
                  'min-h-[52px] min-w-0 rounded-xl border-2 px-2 py-3 text-left text-sm font-bold transition sm:px-4 sm:text-base',
                  isActive
                    ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                    : 'border-slate-300 bg-slate-100 text-slate-800 hover:border-slate-500',
                ].join(' ')}
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{tab}</span>
                  {tabCount !== undefined && (
                    <span
                      className={[
                        'rounded-full px-2.5 py-1 text-xs font-black',
                        isActive ? 'bg-white text-slate-900' : 'bg-slate-200 text-slate-800',
                      ].join(' ')}
                    >
                      {tabCount}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {error ? (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </div>
        ) : null}

        {success ? (
          <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
            {success}
          </div>
        ) : null}

        {Object.entries(receiptFailures).map(([renewalId, { memberName, message }]) => (
          <div key={renewalId} className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <p role="alert">
              <strong>{memberName} · Renewal approved. Receipt generation failed.</strong> {message}
            </p>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => retryReceipt(renewalId, memberName)}
              className="min-h-[44px] rounded-xl border border-amber-600 px-3 py-2 font-bold disabled:opacity-50"
            >
              {busyId === renewalId ? 'Retrying…' : 'Retry receipt'}
            </button>
          </div>
        ))}

        {activeTab === 'Overview' && (
          <AdminOverview members={loadingMembers || membersFailed ? null : members}
            pending={loadingRenewals || pendingFailed ? null : pendingCount}
            onPending={() => setActiveTab('Pending Renewals')}
            onDirectory={filter => {
              setMemberSearch('');
              setStatusFilter(filter);
              setActiveTab('Member Directory');
            }} />
        )}

        {activeTab === 'Pending Renewals' && (
          <section className="rounded-2xl border border-slate-300 bg-white p-4 shadow-sm">
            {loadingRenewals ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-base font-semibold text-slate-700">
                Loading pending renewals...
              </div>
            ) : renewals.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-lg font-semibold text-slate-700">
                No pending renewals.
              </div>
            ) : (
              <div className="grid gap-4 xl:grid-cols-2">
                {renewals.map((renewal) => {
                  const member = renewal.profiles || {};
                  const requestedAmount = formatAmount(renewal.amount_rm ?? renewal.years * 100);

                  return (
                    <article key={renewal.id} className="rounded-2xl border border-slate-300 bg-slate-50 p-5">
                      <div className="mb-4 flex items-start justify-between gap-4">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Member</p>
                          <h2 className="mt-2 text-xl font-extrabold text-slate-900">{member.full_name || 'Unknown member'}</h2>
                        </div>
                        <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.12em] text-amber-900">
                          {renewal.years} year{renewal.years > 1 ? 's' : ''}
                        </span>
                      </div>

                      <div className="space-y-3">
                        <div className="rounded-xl border border-slate-200 bg-white p-3">
                          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">IC Number</p>
                          <p className="mt-2 text-base font-semibold text-slate-900">{member.ic_number || 'Not set'}</p>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white p-3">
                          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Membership Expiry</p>
                          <p className="mt-2 text-base font-semibold text-slate-900">{formatDate(member.membership_expiry)}</p>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="rounded-xl border border-slate-200 bg-white p-3">
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Requested</p>
                            <p className="mt-2 text-base font-bold text-slate-900">
                              {renewal.years} year{renewal.years > 1 ? 's' : ''}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-white p-3">
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Amount</p>
                            <p className="mt-2 text-base font-bold text-slate-900">{requestedAmount}</p>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white p-3">
                          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Submitted</p>
                          <p className="mt-2 text-base font-semibold text-slate-900">{formatDate(renewal.created_at)}</p>
                        </div>
                      </div>

                      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => handleViewReceipt(renewal)}
                          className="min-h-[48px] flex-1 rounded-xl border-2 border-blue-800 bg-blue-100 px-4 py-3 text-sm font-bold text-blue-900 transition hover:bg-blue-200"
                        >
                          View Payment Proof
                        </button>

                        <button
                          type="button"
                          onClick={() => handleApprove(renewal)}
                          disabled={busyId !== null}
                          className="min-h-[48px] flex-1 rounded-xl border-2 border-emerald-700 bg-emerald-100 px-4 py-3 text-sm font-bold text-emerald-900 transition hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                          {busyId === renewal.id ? 'Working...' : 'Approve'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleReject(renewal)}
                          disabled={busyId !== null}
                          className="min-h-[48px] flex-1 rounded-xl border-2 border-red-700 bg-red-100 px-4 py-3 text-sm font-bold text-red-900 transition hover:bg-red-200 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                          {busyId === renewal.id ? 'Working...' : 'Reject'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === 'Announcements' && <AnnouncementPublisher />}

        {activeTab === 'Member Directory' && (
          <section className="rounded-2xl border border-slate-300 bg-white p-4 shadow-sm">
            <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <input
                type="text"
                value={memberSearch}
                onChange={(event) => setMemberSearch(event.target.value)}
                placeholder="Search by name, TG, IC, or phone"
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-base text-slate-900 outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-200 lg:max-w-md"
              />

              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-base text-slate-900 outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-200"
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option === 'All' ? 'All statuses' : option.charAt(0).toUpperCase() + option.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            {loadingMembers ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-base font-semibold text-slate-700">
                Loading member directory...
              </div>
            ) : filteredMembers.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-base font-semibold text-slate-700">
                No members found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="block w-full border-separate border-spacing-y-2 text-left text-sm lg:table">
                  <thead className="hidden lg:table-header-group">
                    <tr className="text-slate-600">
                      <th className="px-3 py-2 font-bold uppercase tracking-[0.12em]">Full Name</th>
                      <th className="px-3 py-2 font-bold uppercase tracking-[0.12em]">TG Number</th>
                      <th className="px-3 py-2 font-bold uppercase tracking-[0.12em]">Phone</th>
                      <th className="px-3 py-2 font-bold uppercase tracking-[0.12em]">Languages</th>
                      <th className="px-3 py-2 font-bold uppercase tracking-[0.12em]">Status</th>
                      <th className="px-3 py-2 font-bold uppercase tracking-[0.12em]">Expiry</th>
                      <th className="px-3 py-2 font-bold uppercase tracking-[0.12em]">Action</th>
                    </tr>
                  </thead>
                  <tbody className="grid gap-3 sm:grid-cols-2 lg:table-row-group">
                    {filteredMembers.map((member) => {
                      const statusLabel = directoryStatus(member);
                      const expiryDate = formatDate(member.membership_expiry);
                      const showReminder = statusLabel === 'expiring soon' || statusLabel === 'expired';
                      const url = showReminder && reminderUrl(member, statusLabel, expiryDate);

                      return (
                        <tr key={member.id} className="block min-w-0 rounded-xl bg-slate-50 text-slate-900 shadow-sm max-lg:border max-lg:border-slate-200 max-lg:p-3 max-lg:[&>td]:block max-lg:[&>td]:border-0 max-lg:[&>td]:p-1 lg:table-row">
                          <td className="rounded-l-xl border border-r-0 border-slate-200 px-3 py-3 font-semibold">
                            <div className="flex items-center gap-2">
                              <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-blue-950 text-white lg:hidden">
                                {member.full_name?.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?'}
                              </span>
                              <span className="min-w-0 [overflow-wrap:anywhere]">{member.full_name || '—'}</span>
                            </div>
                          </td>
                          <td className="border border-r-0 border-slate-200 px-3 py-3"><span className="lg:hidden">TG number · </span>{member.tg_num || '—'}</td>
                          <td className="border border-r-0 border-slate-200 px-3 py-3"><span className="lg:hidden">Phone · </span>{member.phone || '—'}</td>
                          <td className="border border-r-0 border-slate-200 px-3 py-3"><span className="lg:hidden">Languages · </span>{Array.isArray(member.languages) ? member.languages.join(', ') : '—'}</td>
                          <td className="border border-r-0 border-slate-200 px-3 py-3">
                            <span className={['inline-flex rounded-full border px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.12em]', getStatusClasses(statusLabel)].join(' ')}>
                              {statusLabel}
                            </span>
                          </td>
                          <td className="border border-r-0 border-slate-200 px-3 py-3"><span className="lg:hidden">Expiry · </span>{expiryDate}</td>
                          <td className="rounded-r-xl border border-slate-200 px-3 py-3">
                            <button
                              type="button"
                              onClick={() => openMemberDetails(member)}
                              className="max-lg:w-full min-h-[44px] rounded-xl border-2 border-slate-800 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                            >
                              View Details
                            </button>
                            {showReminder && (
                              <button
                                type="button"
                                disabled={!url}
                                title={url ? 'Open WhatsApp in a new tab' : 'No valid Malaysian phone number'}
                                onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
                                className="mt-2 block max-lg:w-full min-h-[44px] rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
                              >
                                Send WhatsApp Reminder
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

      {previewUrl ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-300 bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-lg font-extrabold text-slate-900">{previewTitle}</h3>
              <div className="flex items-center gap-2">
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-semibold text-blue-700 underline underline-offset-2"
                >
                  Open Payment Proof in New Tab
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewUrl('');
                    setPreviewIsPdf(false);
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-sm font-bold text-slate-800"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              {previewIsPdf ? (
                <iframe src={previewUrl} title={previewTitle} className="h-96 w-full rounded border" />
              ) : (
                <img src={previewUrl} alt={previewTitle} className="max-h-[70vh] w-full object-contain" />
              )}
            </div>
          </div>
        </div>
      ) : null}

      {selectedMember ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-300 bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-xl font-extrabold text-slate-900">Member Details</h3>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                disabled={savingTgNumber}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-sm font-bold text-slate-800"
              >
                Close
              </button>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Full Name</p>
                <p className="mt-2 text-base font-semibold text-slate-900">{selectedMember.full_name || '—'}</p>
                <p className="text-sm text-slate-600">IC number · {selectedMember.ic_number || 'Not set'}</p>
              </div>

              <form onSubmit={saveTgNumber} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label htmlFor="tg-num" className="text-[11px] font-bold tracking-[0.14em] text-slate-500">
                  TG Number (optional)
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    id="tg-num"
                    value={tgNumber}
                    onChange={(event) => setTgNumber(event.target.value)}
                    maxLength={80}
                    disabled={savingTgNumber}
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3"
                  />
                  <button
                    type="submit"
                    disabled={savingTgNumber || tgNumber.trim() === (selectedMember.tg_num ?? '')}
                    className="min-h-[44px] rounded-xl bg-slate-900 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    {savingTgNumber ? 'Saving…' : 'Save TG Number'}
                  </button>
                </div>
                {tgNumberFeedback && (
                  <p role={tgNumberFeedback.error ? 'alert' : 'status'} className={`mt-2 text-sm ${tgNumberFeedback.error ? 'text-red-700' : 'text-emerald-800'}`}>
                    {tgNumberFeedback.message}
                  </p>
                )}
              </form>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Home Address</p>
                <p className="mt-2 text-base font-semibold text-slate-900">{selectedMember.home_address || '—'}</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Emergency Contact Name</p>
                <p className="mt-2 text-base font-semibold text-slate-900">{selectedMember.emergency_contact_name || '—'}</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Emergency Contact Phone</p>
                <p className="mt-2 text-base font-semibold text-slate-900">{selectedMember.emergency_contact_phone || '—'}</p>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
