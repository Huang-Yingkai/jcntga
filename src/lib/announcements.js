import { supabase } from './supabase.js';

export const ANNOUNCEMENTS_BUCKET = 'announcements';
export const ANNOUNCEMENT_SIGNED_URL_SECONDS = 60;
const ATTACHMENT_PAGE_SIZE = 100;

export function announcementAttachmentDisplayName(name) {
  return name.replace(/--[0-9a-f]{8}(?=\.[^.]+$)/i, '');
}

function getAttachmentKind(file) {
  const mimeType = (file.metadata?.mimetype || file.metadata?.contentType || '').toLowerCase();
  if (mimeType === 'image/jpeg' || mimeType === 'image/png' || mimeType === 'application/pdf') {
    return mimeType === 'application/pdf' ? 'pdf' : 'image';
  }

  if (mimeType) return null;
  if (/\.jpe?g$/i.test(file.name)) return 'image';
  if (/\.png$/i.test(file.name)) return 'image';
  if (/\.pdf$/i.test(file.name)) return 'pdf';
  return null;
}

export async function createAnnouncementSignedUrl(path) {
  const { data, error } = await supabase.storage
    .from(ANNOUNCEMENTS_BUCKET)
    .createSignedUrl(path, ANNOUNCEMENT_SIGNED_URL_SECONDS);

  if (error) throw error;
  if (!data?.signedUrl) throw new Error('A signed attachment URL was not returned.');

  return {
    url: data.signedUrl,
    expiresAt: Date.now() + ANNOUNCEMENT_SIGNED_URL_SECONDS * 1000,
  };
}

async function listAnnouncementFiles(announcementId) {
  const files = [];

  for (let offset = 0; ; offset += ATTACHMENT_PAGE_SIZE) {
    const { data, error } = await supabase.storage
      .from(ANNOUNCEMENTS_BUCKET)
      .list(announcementId, {
        limit: ATTACHMENT_PAGE_SIZE,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      });

    if (error) throw error;
    files.push(...(data ?? []));
    if (!data || data.length < ATTACHMENT_PAGE_SIZE) break;
  }

  return files;
}

export async function listAdminAnnouncements() {
  const { data, error } = await supabase
    .from('announcements')
    .select('id, title, body, created_at, published_at, expires_at')
    .order('created_at', { ascending: false });

  if (error) throw error;

  return Promise.all((data ?? []).map(async (announcement) => ({
    ...announcement,
    attachments: (await listAnnouncementFiles(announcement.id))
      .filter((file) => file.id && file.name)
      .map((file) => ({
        name: file.name,
        displayName: announcementAttachmentDisplayName(file.name),
        path: `${announcement.id}/${file.name}`,
      })),
  })));
}

export async function uploadAnnouncementAttachment(announcementId, path, file) {
  const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Choose a JPEG, PNG, or PDF file.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Each attachment must be 5 MB or smaller.');
  }
  if (!path.startsWith(`${announcementId}/`)) {
    throw new Error('The attachment path does not match this announcement.');
  }

  const { error } = await supabase.storage
    .from(ANNOUNCEMENTS_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });

  if (error) throw error;
}

export async function removeAnnouncementAttachment(path) {
  const { error } = await supabase.storage.from(ANNOUNCEMENTS_BUCKET).remove([path]);
  if (error) throw error;
}

export async function deleteAnnouncementWithFiles(announcementId) {
  const files = await listAnnouncementFiles(announcementId);
  const paths = files
    .filter((file) => file.id && file.name)
    .map((file) => `${announcementId}/${file.name}`);

  for (let offset = 0; offset < paths.length; offset += ATTACHMENT_PAGE_SIZE) {
    const { error } = await supabase.storage
      .from(ANNOUNCEMENTS_BUCKET)
      .remove(paths.slice(offset, offset + ATTACHMENT_PAGE_SIZE));
    if (error) throw error;
  }

  const { data, error } = await supabase
    .from('announcements')
    .delete()
    .eq('id', announcementId)
    .select('id')
    .single();

  if (error) throw error;
  if (!data) throw new Error('The announcement row was not deleted.');
}

async function loadAnnouncementAttachments(announcementId) {
  try {
    const files = await listAnnouncementFiles(announcementId);
    const supportedFiles = files
      .map((file) => ({ file, kind: getAttachmentKind(file) }))
      .filter(({ file, kind }) => file.name && kind);

    const attachments = await Promise.all(supportedFiles.map(async ({ file, kind }) => {
      const path = `${announcementId}/${file.name}`;
      try {
        const signed = await createAnnouncementSignedUrl(path);
        return {
          name: file.name,
          displayName: announcementAttachmentDisplayName(file.name),
          kind,
          path,
          ...signed,
        };
      } catch (error) {
        console.error('Announcement attachment URL creation failed:', error);
        return {
          name: file.name,
          displayName: announcementAttachmentDisplayName(file.name),
          kind,
          path,
          url: '',
          expiresAt: null,
          urlError: true,
        };
      }
    }));

    return { attachments, attachmentError: false };
  } catch (error) {
    console.error('Announcement attachment list failed:', error);
    return { attachments: [], attachmentError: true };
  }
}

export async function listPublishedAnnouncements() {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('announcements')
    .select('id, title, body, published_at, expires_at')
    .not('published_at', 'is', null)
    .lte('published_at', now)
    .or(`expires_at.is.null,expires_at.gt.${now}`)
    .order('published_at', { ascending: false });

  if (error) throw error;

  return Promise.all((data ?? []).map(async (announcement) => ({
    ...announcement,
    ...await loadAnnouncementAttachments(announcement.id),
  })));
}
