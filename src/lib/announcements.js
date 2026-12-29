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

export function listPublished(client) {
  return checked(client.from(bucket).select('id,title,body,published_at')
    .lte('published_at', new Date().toISOString()).order('published_at', { ascending: false }));
}

export async function publishAnnouncement(client, title, body, file) {
  const issue = bannerError(file);
  if (issue) throw new Error(issue);
  if (!title.trim() || !body.trim()) throw new Error('Enter a title and summary.');
  const { id } = await checked(client.from(bucket).insert({
    title: title.trim(), body: body.trim(),
  }).select('id').single());
  const path = `${id}/banner.${file.type === 'image/png' ? 'png' : 'jpg'}`;
  try {
    await checked(client.storage.from(bucket).upload(path, file));
    return await checked(client.from(bucket).update({ published_at: new Date().toISOString() })
      .eq('id', id).select('id,title,body,published_at').single());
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
