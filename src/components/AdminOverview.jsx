import { useEffect, useState } from 'react';
import { matchesStatus } from '../lib/membership.js';
import { supabase } from '../lib/supabase.js';

const groups = [
  ['All', 'Total members', 'bg-blue-950 text-white'],
  ['active', 'Active members', 'bg-emerald-100 text-emerald-950'],
  ['expiring soon', 'Expiring within 30 days', 'bg-amber-100 text-amber-950'],
  ['expired', 'Expired memberships', 'bg-red-100 text-red-950'],
];

export default function AdminOverview({ members, pending, onDirectory, onPending }) {
  const [payments, setPayments] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      const rows = [];
      while (active) {
        const { data, error } = await supabase.from('renewals')
          .select('id,amount_rm,reviewed_at,profiles:member_id(full_name)')
          .eq('status', 'approved').order('reviewed_at', { ascending: false })
          .order('id').range(rows.length, rows.length + 499);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) break;
      }
      if (active) setPayments(rows);
    }
    load().catch(() => { if (active) setPayments(false); });
    return () => { active = false; };
  }, [retry]);
  const style = 'flex min-w-0 flex-col justify-between gap-3 rounded-2xl p-4 text-left text-sm font-bold shadow-sm hover:ring-2 hover:ring-blue-400';
  return (
    <section>
      <h2 className="mb-3 text-xl font-extrabold text-blue-950">Membership overview</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {groups.map(([status, title, color]) => (
          <button key={status} disabled={!members} className={style + ' ' + color} onClick={() => onDirectory(status)}>
            {title}
            <strong className="text-3xl">{members ? members.filter(member => matchesStatus(member, status)).length : '—'}</strong>
          </button>
        ))}
        <button disabled={pending == null} className={style + ' bg-blue-100 text-blue-950'} onClick={onPending}>
          Pending renewals<strong className="text-3xl">{pending ?? '—'}</strong>
        </button>
        <button className={style + ' bg-white text-emerald-900'} aria-expanded={expanded}
          disabled={payments === null} onClick={() => {
            if (payments === false) { setPayments(null); setRetry(retry + 1); }
            else setExpanded(!expanded);
          }}>
          Approved collections · All time
          <strong className="max-w-full text-xl [overflow-wrap:anywhere]">{payments === false ? 'Retry' : payments === null ? '…' :
            'RM ' + payments.reduce((sum, row) => sum + Number(row.amount_rm), 0).toLocaleString('en-MY')}</strong>
        </button>
      </div>
      <p className="mt-3 text-sm text-slate-600">Active members include those expiring within 30 days.</p>
      {expanded && payments && <div className="mt-4 rounded-2xl bg-white p-4">
        <h3 className="font-bold">Approved renewals ({payments.length})</h3>
        {payments.map(row => <div key={row.id} className="flex justify-between gap-3 border-b border-slate-200 py-3 text-sm">
          <span className="min-w-0 break-words">{row.profiles?.full_name || 'Member'}<br />
            {row.reviewed_at && new Date(row.reviewed_at).toLocaleDateString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })}</span>
          <strong className="shrink-0">RM {row.amount_rm}</strong>
        </div>)}
      </div>}
    </section>
  );
}
