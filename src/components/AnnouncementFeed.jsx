import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';

function Banner({ post }) {
  const dialog = useRef(null);
  const [url, setUrl] = useState('');
  useEffect(() => {
    let active = true;
    let local;
    async function load() {
      const storage = supabase.storage.from('announcements');
      const { data } = await storage.list(post.id);
      const image = data?.find(item => /\.(png|jpe?g)$/i.test(item.name));
      if (!image || !active) return;
      const result = await storage.download(`${post.id}/${image.name}`);
      if (active && result.data) {
        local = URL.createObjectURL(result.data);
        setUrl(local);
      }
    }
    load().catch(() => {}); // Text remains available without an attachment.
    return () => { active = false; if (local) URL.revokeObjectURL(local); };
  }, [post.id]);
  if (!url) return null;
  return <>
    <button type="button" className="mt-3 w-full" aria-label={`Enlarge ${post.title}`} onClick={() => dialog.current.showModal()}>
      <img src={url} alt={post.title} className="max-h-64 w-full rounded-xl bg-slate-100 object-contain" />
    </button>
    <dialog ref={dialog} aria-label={post.title} className="m-auto max-w-[94vw] rounded-xl bg-slate-950 p-3 text-white backdrop:bg-black/80">
      <button className="mb-2 min-h-11 px-3 font-bold" onClick={() => dialog.current.close()}>Close</button>
      <img src={url} alt={post.title} className="max-h-[75dvh] object-contain" />
    </dialog>
  </>;
}

export default function AnnouncementFeed() {
  const [posts, setPosts] = useState(null);
  const [all, setAll] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    function refresh() {
      if (document.hidden) return;
      const now = new Date().toISOString();
      supabase.from('announcements').select('id,title,body,published_at,expires_at')
        .lte('published_at', now).or(`expires_at.is.null,expires_at.gt.${now}`)
        .order('published_at', { ascending: false })
        .then(({ data, error }) => { if (active) setPosts(error ? false : data); });
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [retry]);
  useEffect(() => {
    const next = posts && Math.min(...posts.filter(p => p.expires_at).map(p => Date.parse(p.expires_at)));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setPosts(rows => rows.filter(p => !p.expires_at || Date.parse(p.expires_at) > Date.now())),
      Math.min(2147483647, Math.max(0, next - Date.now())));
    return () => clearTimeout(timer);
  }, [posts]);
  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-lg font-extrabold text-blue-950">Announcements</h2>
      {posts === null && <p role="status">Loading announcements…</p>}
      {posts === false && <button className="min-h-11 underline" onClick={() => setRetry(retry + 1)}>Unable to load announcements. Retry</button>}
      {posts?.length === 0 && <p className="mt-2 text-sm text-slate-600">No current announcements.</p>}
      {posts && (all ? posts : posts.slice(0, 1)).map(post => (
        <article key={post.id} className="mt-3 border-t border-slate-200 pt-3 [overflow-wrap:anywhere]">
          <time className="text-xs font-bold text-emerald-800">{new Date(post.published_at).toLocaleDateString('en-MY', { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })}</time>
          <h3 className="font-bold">{post.title}</h3>
          <Banner post={post} />
          <details className="text-sm"><summary className="cursor-pointer py-3 font-bold text-blue-900">Announcement details</summary>
            <p className="whitespace-pre-wrap">{post.body}</p>
          </details>
        </article>
      ))}
      {posts?.length > 1 && <button aria-expanded={all} onClick={() => setAll(!all)} className="min-h-11 w-full rounded-xl bg-blue-50 font-bold text-blue-900">
        {all ? 'Show latest only' : 'View all announcements'}
      </button>}
    </section>
  );
}
