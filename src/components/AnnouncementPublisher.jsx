import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { bannerError, deleteAnnouncement, listPublished, publishAnnouncement } from '../lib/announcements.js';

const card = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6';
const field = 'mt-2 block w-full rounded-xl border border-slate-300 p-3 font-normal focus:outline-blue-700';

export default function AnnouncementPublisher() {
  const [posts, setPosts] = useState([]);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState('loading');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    listPublished(supabase).then(rows => {
      if (active) setPosts(rows);
    }).catch(() => {
      if (active) setLoadFailed(true);
    }).finally(() => {
      if (active) setBusy('');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const url = file ? URL.createObjectURL(file) : '';
    setPreview(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [file]);

  function chooseImage(input) {
    setReady(false);
    const image = input.files[0];
    const issue = image ? bannerError(image) : '';
    setError(issue);
    setNotice('');
    setFile(issue ? null : image);
    if (issue) input.value = '';
  }

  async function submit(event) {
    event.preventDefault();
    if (!ready || !file || busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy('publishing');
    setError('');
    setNotice('');
    try {
      const post = await publishAnnouncement(supabase, values.get('title'), values.get('summary'), file);
      setPosts(current => [post, ...current]);
      form.reset();
      setFile(null);
      setNotice('Announcement published.');
    } catch (err) {
      setError(err.message || 'Could not publish the announcement.');
    } finally {
      setBusy('');
    }
  }

  async function remove(post) {
    if (!window.confirm(`Delete “${post.title}” and all its attachments? This cannot be undone.`)) return;
    setBusy(post.id);
    setError('');
    setNotice('');
    try {
      await deleteAnnouncement(supabase, post.id);
      setPosts(current => current.filter(item => item.id !== post.id));
      setNotice('Announcement deleted.');
    } catch (err) {
      setError(err.message || 'Could not delete the announcement.');
    } finally {
      setBusy('');
    }
  }

  return (
    <section className="space-y-5 text-slate-900">
      <form className={card} onSubmit={submit}>
        <h2 className="text-xl font-extrabold text-blue-950">Publish an announcement</h2>
        <fieldset disabled={!!busy} className="mt-4 grid min-w-0 gap-5 text-sm font-bold md:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-dashed border-blue-300 bg-blue-50 p-4">
            <label>Banner image
              <input required type="file" accept="image/jpeg,image/png" onChange={e => chooseImage(e.target)}
                className="mt-2 block w-full truncate file:mr-3 file:rounded-lg file:bg-blue-900 file:px-3 file:py-3 file:text-white" />
            </label>
            <p className="mt-2 font-normal text-slate-600">JPEG or PNG, up to 5 MiB</p>
            {preview && <img key={preview} src={preview} alt="Banner preview" className="mt-4 max-h-64 w-full rounded-lg object-contain"
              onLoad={() => setReady(true)}
              onError={() => { setFile(null); setError('Unable to preview this image. Choose another file.'); }} />}
          </div>
          <div className="space-y-4">
            <label className="block">Title<input required name="title" maxLength={120} className={field} /></label>
            <label className="block">Short summary<textarea required name="summary" maxLength={500} rows={4} className={field} /></label>
            <button disabled={!ready || !file || !!busy} className="min-h-12 w-full rounded-xl bg-emerald-700 px-4 text-white hover:bg-emerald-800 disabled:opacity-50">
              {busy === 'publishing' ? 'Publishing…' : 'Publish announcement'}
            </button>
          </div>
        </fieldset>
      </form>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-emerald-900">{notice}</p>}
      <div className={card}>
        <h2 className="mb-3 text-xl font-extrabold text-blue-950">Published announcements</h2>
        {loadFailed ? <p role="alert">Could not load announcements. Reopen this tab to retry.</p>
          : busy === 'loading' ? <p>Loading announcements…</p>
          : !posts.length && <p>No announcements published yet.</p>}
        {posts.map(post => (
          <article key={post.id} className="flex flex-col gap-3 border-t border-slate-200 py-4 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <time className="text-xs font-bold text-emerald-800" dateTime={post.published_at}>
                {new Date(post.published_at).toLocaleDateString('en-MY', { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })}
              </time>
              <h3 className="font-bold">{post.title}</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{post.body}</p>
            </div>
            <button type="button" disabled={!!busy} onClick={() => remove(post)} aria-label={`Delete ${post.title}`}
              className="min-h-11 rounded-xl border border-red-200 px-4 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
              {busy === post.id ? 'Deleting…' : 'Delete'}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
