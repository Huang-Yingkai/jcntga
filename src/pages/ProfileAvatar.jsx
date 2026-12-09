import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export default function ProfileAvatar({ memberId }) {
  const [photo, setPhoto] = useState(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const photoInput = useRef(null);
  const path = `${memberId}/avatar`;

  useEffect(() => {
    let active = true;
    let objectUrl;
    const bucket = supabase.storage.from('member-avatars');
    bucket.download(path, {}, { cache: 'no-store' }).then(({ data, error }) => {
      if (!active) return;
      if (data) {
        objectUrl = URL.createObjectURL(data);
        setPhoto(objectUrl);
      } else if (String(error?.statusCode ?? error?.status) !== '404') {
        setMessage('Unable to load your profile picture.');
      }
    }).catch(() => {
      if (active) setMessage('Unable to load your profile picture.');
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, version]);

  async function changePhoto(file) {
    if (file && (!IMAGE_TYPES.includes(file.type) || file.size > 2 * 1024 * 1024 || file.size === 0)) {
      setMessage('Choose a JPG, PNG, or WebP image up to 2 MB.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const bucket = supabase.storage.from('member-avatars');
      const { error } = file
        ? await bucket.upload(path, file, { upsert: true, contentType: file.type, cacheControl: '0' })
        : await bucket.remove([path]);
      if (error) throw error;
      setPhoto(null);
      setVersion((current) => current + 1);
      setMessage(file ? 'Profile picture saved.' : 'Profile picture removed.');
    } catch {
      setMessage('Unable to update your picture. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4">
      {photo && <img src={photo} alt="Your profile picture" className="h-16 w-16 rounded-full object-cover" />}
      <input ref={photoInput} type="file" accept={IMAGE_TYPES.join(',')} hidden onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) changePhoto(file);
      }} />
      <button type="button" disabled={busy} onClick={() => photoInput.current?.click()} className="min-h-11 rounded-xl border border-slate-400 px-3 text-sm font-semibold disabled:opacity-60">
        {busy ? 'Updating picture…' : photo ? 'Change picture' : 'Upload profile picture'}
      </button>
      {photo && <button type="button" disabled={busy} onClick={() => changePhoto(null)} className="min-h-11 px-2 text-sm underline disabled:opacity-60">Remove</button>}
      {message && <p role="status" className="w-full text-sm text-slate-700">{message}</p>}
    </div>
  );
}
