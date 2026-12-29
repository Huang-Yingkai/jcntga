import { Modal } from './PortalUI.jsx';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { bannerError, deleteAnnouncement, listAnnouncements, editAnnouncement, schedule, malaysiaInput, announcementStatus, publishAnnouncement } from '../lib/announcements.js';

const card = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6';
const field = 'mt-2 block w-full rounded-xl border border-slate-300 p-3 font-normal focus:outline-blue-700';

function PostFields({ post }) {
  return <>
    <label className="block">Title<input required name="title" defaultValue={post?.title} maxLength={120} className={field} /></label>
    <label className="block">Short summary<textarea required name="summary" defaultValue={post?.body} maxLength={500} rows={4} className={field} /></label>
    <label className="block">Publish at · Malaysia time<input type="datetime-local" name="start" defaultValue={malaysiaInput(post?.published_at)} className={field} /></label>
    <p className="text-xs font-normal text-slate-600">Leave blank to publish immediately.</p>
    <label className="block">Expires at · Optional<input type="datetime-local" name="end" defaultValue={malaysiaInput(post?.expires_at)} className={field} /></label>
  </>;
}

function formatTime(value) {
  return new Date(value).toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' });
}

export default function AnnouncementPublisher() {
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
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
    listAnnouncements(supabase).then(rows => {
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
    if ((!editing && (!ready || !file)) || busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy('publishing');
    setError('');
    setNotice('');
    try {
      const dates = schedule(values.get('start'), values.get('end'), editing);
      const title = values.get('title');
      const body = values.get('summary');
      const post = editing ? await editAnnouncement(supabase, editing, title, body, dates)
        : await publishAnnouncement(supabase, title, body, file, dates);
      setNow(Date.now());
      setPosts(current => [post, ...current.filter(row => row.id !== post.id)]
        .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)));
      if (editing) setEditing(null);
      else {
        form.reset();
        setFile(null);
        setReady(false);
      }
      setNotice(announcementStatus(post) === 'Scheduled' ? 'Announcement scheduled.' : 'Announcement saved.');
    } catch (err) {
      setError(err.message || 'Could not publish the announcement.');
    } finally {
      setBusy('');
    }
  }

  async function remove(post) {
    setDeleting(null);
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
            <PostFields />
            <button disabled={!ready || !file || !!busy} className="min-h-12 w-full rounded-xl bg-emerald-700 px-4 text-white hover:bg-emerald-800 disabled:opacity-50">
              {busy === 'publishing' ? 'Publishing…' : 'Publish announcement'}
            </button>
          </div>
        </fieldset>
      </form>
      {!editing && error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-emerald-900">{notice}</p>}
      <div className={card}>
        <h2 className="mb-3 text-xl font-extrabold text-blue-950">Manage announcements</h2>
        {loadFailed ? <p role="alert">Could not load announcements. Reopen this tab to retry.</p>
          : busy === 'loading' ? <p>Loading announcements…</p>
          : !posts.length && <p>No announcements published yet.</p>}
        {posts.map(post => (
          <article key={post.id} className="flex flex-col gap-3 border-t border-slate-200 py-4 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <time className="text-xs font-bold text-emerald-800" dateTime={post.published_at}>
                {announcementStatus(post, now)} · {formatTime(post.published_at)} MYT
                {post.expires_at && ' · Ends ' + formatTime(post.expires_at) + ' MYT'}
              </time>
              <h3 className="font-bold">{post.title}</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{post.body}</p>
            </div>
            <button type="button" disabled={!!busy} className="min-h-11 rounded-xl bg-blue-50 px-4 text-sm font-bold text-blue-950"
              onClick={() => { setError(''); setNotice(''); setEditing(post); }}>Edit</button>
            <button type="button" disabled={!!busy} onClick={() => setDeleting(post)} aria-label={`Delete ${post.title}`}
              className="min-h-11 rounded-xl border border-red-200 px-4 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
              {busy === post.id ? 'Deleting…' : 'Delete'}
            </button>
          </article>
        ))}
      </div>
      {editing && <Modal title="Edit announcement" busy={!!busy} close={() => { setEditing(null); setError(''); }}>
        <form onSubmit={submit}>
          <fieldset disabled={!!busy} className="min-w-0 space-y-3 text-sm font-bold">
            <p className="font-normal text-slate-600">The existing banner will be kept.</p>
            <PostFields post={editing} />
            {error && <p role="alert" className="text-red-800">{error}</p>}
            <button className="min-h-12 w-full rounded-xl bg-emerald-700 text-white">Save changes</button>
          </fieldset>
        </form>
      </Modal>}
      {deleting && <Modal title="Delete announcement" close={() => setDeleting(null)}>
        <p className="break-words">Delete “{deleting.title}” and all attachments? This cannot be undone.</p>
        <button onClick={() => remove(deleting)} className="mt-4 min-h-11 rounded-xl bg-red-700 px-4 font-bold text-white">Delete permanently</button>
      </Modal>}
    </section>
  );
}
