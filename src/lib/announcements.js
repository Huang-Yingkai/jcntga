const bucket = 'announcements';

export function bannerError(file) {
  if (!file || !['image/jpeg', 'image/png'].includes(file.type)) return 'Choose a JPEG or PNG image.';
  if (!file.size || file.size > 5 * 1024 * 1024) return 'Choose a non-empty image up to 5 MiB.';
  return '';
}

async function checked(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}

const columns = 'id,title,body,published_at,expires_at';

export function listAnnouncements(client) {
  return checked(client.from(bucket).select(columns)
    .not('published_at', 'is', null).order('published_at', { ascending: false }));
}

export function malaysiaInput(value) {
  return value ? new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16) : '';
}

export function schedule(start, end, post = null, now = Date.now()) {
  const parse = (value, original) => value === malaysiaInput(original) && original
    ? original : new Date(value + ':00+08:00').toISOString();
  const published_at = start ? parse(start, post?.published_at) : new Date(now).toISOString();
  const expires_at = end ? parse(end, post?.expires_at) : null;
  if (expires_at && Date.parse(expires_at) <= Date.parse(published_at)) {
    throw new Error('Expiry must be later than publication.');
  }
  return { published_at, expires_at };
}

export function announcementStatus(post, now = Date.now()) {
  if (Date.parse(post.published_at) > now) return 'Scheduled';
  return Date.parse(post.expires_at) <= now ? 'Expired' : 'Published';
}

export async function editAnnouncement(client, post, title, body, dates) {
  if (!title.trim() || !body.trim()) throw new Error('Enter a title and summary.');
  return checked(client.from(bucket).update({ title: title.trim(), body: body.trim(), ...dates })
    .eq('id', post.id).select(columns).single());
}

export async function publishAnnouncement(client, title, body, file, dates = schedule('', '')) {
  const issue = bannerError(file);
  if (issue) throw new Error(issue);
  if (!title.trim() || !body.trim()) throw new Error('Enter a title and summary.');
  const { id } = await checked(client.from(bucket).insert({
    title: title.trim(), body: body.trim(),
  }).select('id').single());
  const path = `${id}/banner.${file.type === 'image/png' ? 'png' : 'jpg'}`;
  try {
    await checked(client.storage.from(bucket).upload(path, file));
    return await checked(client.from(bucket).update(dates)
      .eq('id', id).select(columns).single());
  } catch (error) {
    // A lost response may mean publishing succeeded. Never remove a published banner.
    try {
      const draft = await checked(client.from(bucket).select('id').eq('id', id)
        .is('published_at', null).maybeSingle());
      if (draft) {
        await checked(client.storage.from(bucket).remove([path]));
        await checked(client.from(bucket).delete().eq('id', id).is('published_at', null));
      }
    } catch {
      throw new Error(`Could not verify cleanup for announcement ${id}. Refresh before retrying.`);
    }
    throw error;
  }
}

export async function deleteAnnouncement(client, id) {
  const storage = client.storage.from(bucket);
  // Drain each page before listing again so offsets cannot skip attachments.
  while (true) {
    const files = await checked(storage.list(id, { limit: 100 }));
    if (!files.length) break;
    const removed = await checked(storage.remove(files.map(file => `${id}/${file.name}`)));
    if (removed.length !== files.length) throw new Error('Could not remove all announcement attachments.');
    if (files.length < 100) break;
  }
  await checked(client.from(bucket).delete().eq('id', id).select('id').single());
}
