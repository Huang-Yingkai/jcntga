import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const FIELD_CLASS = 'min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 px-3';

export default function ProfileBankDetails({ memberId }) {
  const [bankName, setBankName] = useState('');
  const [lastFour, setLastFour] = useState('');
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await supabase.from('member_bank_details')
          .select('bank_name, account_last_four').eq('member_id', memberId).maybeSingle();
        if (error) throw error;
        if (!active) return;
        setBankName(data?.bank_name ?? '');
        setLastFour(data?.account_last_four ?? '');
        setSaved(Boolean(data));
        setLoaded(true);
      } catch {
        if (active) setMessage('Unable to load bank details. Please refresh to try again.');
      }
    }
    load();
    return () => { active = false; };
  }, [memberId]);

  async function update(remove) {
    setBusy(true);
    setMessage('');
    try {
      const table = supabase.from('member_bank_details');
      const { error } = remove
        ? await table.delete().eq('member_id', memberId)
        : await table.upsert({ member_id: memberId, bank_name: bankName.trim(), account_last_four: lastFour });
      if (error) throw error;
      setSaved(!remove);
      if (remove) {
        setBankName('');
        setLastFour('');
      }
      setMessage(remove ? 'Bank details removed.' : 'Bank details saved.');
    } catch {
      setMessage('Unable to update bank details. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-4 space-y-3 rounded-2xl border border-slate-300 bg-white p-4 shadow-sm" onSubmit={(event) => {
      event.preventDefault();
      if (!loaded || busy) return;
      if (!bankName.trim() || !/^[0-9]{4}$/.test(lastFour)) {
        setMessage('Enter a bank name and exactly four digits.');
        return;
      }
      update(false);
    }}>
      <h2 className="text-lg font-bold">Bank details</h2>
      <p className="text-sm text-slate-700">Optional. Only your bank name and the last four digits are saved.</p>
      <fieldset disabled={!loaded || busy} className="space-y-3 disabled:opacity-60">
        <label className="block text-sm font-semibold">Bank name
          <input className={FIELD_CLASS} value={bankName} onChange={(event) => setBankName(event.target.value)} maxLength={80} required />
        </label>
        <label className="block text-sm font-semibold">Last four digits of account number
          <input className={FIELD_CLASS} type="text" inputMode="numeric" autoComplete="off" value={lastFour} onChange={(event) => setLastFour(event.target.value)} pattern="[0-9]{4}" maxLength={4} required />
        </label>
        <div className="flex gap-3">
          <button type="submit" className="min-h-11 rounded-xl border border-slate-400 px-3 text-sm font-semibold">Save bank details</button>
          {saved && <button type="button" onClick={() => update(true)} className="min-h-11 px-2 text-sm underline">Remove bank details</button>}
        </div>
      </fieldset>
      {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
    </form>
  );
}
