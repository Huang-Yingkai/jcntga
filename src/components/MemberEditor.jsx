import { useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { Modal } from './PortalUI.jsx';

const input = 'mt-1 block min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 font-normal';
const editable = [
  ['full_name', 'Full name'], ['tg_num', 'TG number'], ['phone', 'Phone'],
  ['ic_number', 'IC number'], ['languages', 'Languages (comma separated)'],
  ['home_address', 'Home address'], ['emergency_contact_name', 'Emergency contact'],
  ['emergency_contact_phone', 'Emergency phone'], ['membership_expiry', 'Membership expiry'],
];

export default function MemberEditor({ member, close, saved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const adding = member.id == null;
  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const full_name = data.get('full_name').trim();
    if (!full_name) return setError('Enter a full name.');
    setBusy(true);
    setError('');
    try {
      if (adding) {
        const { error } = await supabase.functions.invoke('invite-member', {
          body: { full_name, email: data.get('email').trim() },
        });
        if (error) {
          const info = await error.context?.json?.().catch(() => null);
          throw new Error(info?.error || 'Could not confirm the invitation. Check the directory before retrying.');
        }
      } else {
        const changes = Object.fromEntries(editable.map(([key]) => [key, data.get(key).trim() || null]));
        changes.languages = data.get('languages').split(',').map(x => x.trim()).filter(Boolean);
        changes.membership_status = data.get('membership_status');
        const { error } = await supabase.from('profiles').update(changes)
          .eq('id', member.id).eq('role', 'member').eq('updated_at', member.updated_at).select('id').single();
        if (error) throw new Error(error.code === '23505' ? 'That identifier is already in use.'
          : error.code === '23514' ? 'Check the IC number and phone format.' : 'Could not save. Refresh to check for other changes.');
      }
      saved(adding ? 'Invitation sent. The new member starts with pending status.' : 'Member details saved.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return <Modal title={adding ? 'Add member' : 'Member Details'} close={close} busy={busy}>
    <form onSubmit={save}>
      <fieldset disabled={busy} className="space-y-3 text-sm font-bold">
        {adding ? <>
          <p className="font-normal">Send an email invitation so the member can set their own password. Edit their profile in the directory after inviting them.</p>
          <label className="block">Email address<input name="email" required type="email" maxLength={254} className={input} /></label>
        </> : <p className="break-all font-normal">{member.email}</p>}
        {editable.slice(0, adding ? 1 : editable.length).map(([key, label]) => (
          <label key={key} className="block">{label}
            <input className={input} name={key} required={key === 'full_name'}
              maxLength={key === 'full_name' ? 150 : key === 'tg_num' ? 80 : undefined}
              type={key === 'membership_expiry' ? 'date' : 'text'}
              defaultValue={key === 'languages' ? member.languages?.join(', ') : member[key] ?? ''} />
          </label>
        ))}
        {!adding && <label className="block">Membership status
          <select className={input} name="membership_status" defaultValue={member.membership_status}>
            {['pending', 'active', 'inactive', 'deceased'].map(status => <option key={status}>{status}</option>)}
          </select>
        </label>}
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <button className="min-h-12 w-full rounded-xl bg-emerald-700 text-white disabled:opacity-50">
          {busy ? 'Working…' : adding ? 'Send invitation' : 'Save changes'}
        </button>
      </fieldset>
    </form>
  </Modal>;
}
