import AssociationLogo from '../components/AssociationLogo.jsx';
import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { createRecoveryClient, supabase } from '../lib/supabase.js';

const FIELD_CLASS = 'mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 px-3';
const REQUEST_SENT = 'If there is an account for that email, you will receive a password reset link.';

export default function PasswordRecovery({ reset = false, invite = false }) {
  const { hash } = useLocation();
  const tokenHash = reset ? new URLSearchParams(hash.slice(1)).get('token_hash') : null;
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const verifiedSession = useRef(null);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const password = fields.get('password');
    setError('');
    if (reset && password !== fields.get('confirmation')) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      if (!reset) {
        const { error: requestError } = await supabase.auth.resetPasswordForEmail(fields.get('email').trim(), {
          redirectTo: new URL('/reset-password', window.location.origin).href,
        });
        if (requestError && requestError.code !== 'user_not_found') throw requestError;
      } else {
        if (!verifiedSession.current) {
          const client = createRecoveryClient();
          const { data, error: verifyError } = await client.auth.verifyOtp({
            token_hash: tokenHash,
            type: invite ? 'invite' : 'recovery',
          });
          if (verifyError || !data.session) {
            setError(invite ? 'This invitation is invalid or expired. Contact the administrator.' : 'This link is invalid, expired, or already used. Request a new link.');
            return;
          }
          verifiedSession.current = client;
        }

        const client = verifiedSession.current;
        const { error: updateError } = await client.auth.updateUser({ password });
        if (updateError) {
          setError(updateError.code === 'same_password'
            ? 'Choose a password different from your current password.'
            : 'Unable to update your password. Check the password requirements and try again.');
          return;
        }
        verifiedSession.current = null;
        window.history.replaceState(window.history.state, '', window.location.pathname);
        await client.auth.signOut({ scope: 'local' }).catch(() => {});
      }
      setDone(true);
    } catch {
      setError(reset ? 'Unable to reset your password right now. Please try again.' : 'Unable to send a reset link right now. Please try again later.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f3efe7] px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-md rounded-3xl border border-slate-300 bg-white p-6 shadow-sm">
        <AssociationLogo />
        <h1 className="mb-4 text-2xl font-extrabold">{invite ? 'Welcome to JCNTGA' : reset ? 'Set a new password' : 'Reset your password'}</h1>
        {done ? (
          <p role="status" className="mb-4 text-sm">{reset ? 'Your password has been updated. You can now sign in.' : REQUEST_SENT}</p>
        ) : invite && !tokenHash ? (
          <p role="alert">Open the link from your invitation email.</p>
        ) : reset && !tokenHash ? (
          <p role="alert" className="mb-4 text-sm">Open the link from your reset email, or <Link className="font-semibold underline" to="/forgot-password">request a new link</Link>.</p>
        ) : (
          <form className="mb-4 space-y-3" onSubmit={submit}>
            {reset ? (
              <>
                <label className="block text-sm font-semibold">New password (at least 8 characters)
                  <input className={FIELD_CLASS} type="password" autoComplete="new-password" minLength={8} name="password" required />
                </label>
                <label className="block text-sm font-semibold">Confirm new password
                  <input className={FIELD_CLASS} type="password" autoComplete="new-password" minLength={8} name="confirmation" required />
                </label>
              </>
            ) : (
              <label className="block text-sm font-semibold">Email address
                <input className={FIELD_CLASS} type="email" autoComplete="email" name="email" required />
              </label>
            )}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button disabled={busy} className="min-h-12 w-full rounded-xl border-2 border-blue-800 bg-blue-100 px-4 text-sm font-bold text-blue-900 disabled:opacity-60">
              {busy ? 'Please wait…' : reset ? 'Save new password' : 'Send reset link'}
            </button>
            {reset && !invite && error && <Link to="/forgot-password" className="block text-sm underline">Request a new reset link</Link>}
          </form>
        )}
        <Link className="text-sm font-semibold underline" to="/login">Back to sign in</Link>
      </div>
    </main>
  );
}
