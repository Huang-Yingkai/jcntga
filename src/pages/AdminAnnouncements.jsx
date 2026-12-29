import { useEffect, useRef, useState } from 'react';
import {
  deleteAnnouncementWithFiles,
  listAdminAnnouncements,
  removeAnnouncementAttachment,
  uploadAnnouncementAttachment,
} from '../lib/announcements.js';
import { supabase } from '../lib/supabase.js';

const ALLOWED_FILE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
};
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const EMPTY_FORM = { title: '', body: '', publishedAt: '', expiresAt: '' };
const INPUT_CLASS =
  'min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-200';

function malaysiaInputValue(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

function malaysiaDateIso(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error('Enter a valid date and time.');

  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute) - 8 * 60 * 60 * 1000);
  const localDate = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  if (
    localDate.getUTCFullYear() !== year ||
    localDate.getUTCMonth() !== month - 1 ||
    localDate.getUTCDate() !== day ||
    localDate.getUTCHours() !== hour ||
    localDate.getUTCMinutes() !== minute
  ) {
    throw new Error('Enter a valid date and time.');
  }

  return date.toISOString();
}

function formatMalaysiaDate(value) {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-MY', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kuala_Lumpur',
  }).format(date);
}

function announcementStatus(announcement, now) {
  if (!announcement.published_at) return 'Draft';
  const publishedAt = new Date(announcement.published_at).getTime();
  if (publishedAt > now) return 'Scheduled';
  if (announcement.expires_at && new Date(announcement.expires_at).getTime() <= now) {
    return 'Expired';
  }
  return 'Published';
}

function statusClass(status) {
  if (status === 'Published') return 'border-emerald-300 bg-emerald-100 text-emerald-900';
  if (status === 'Scheduled') return 'border-blue-300 bg-blue-100 text-blue-900';
  if (status === 'Expired') return 'border-slate-300 bg-slate-200 text-slate-800';
  return 'border-amber-300 bg-amber-100 text-amber-900';
}

function newAttachmentPath(announcementId, file) {
  const extension = ALLOWED_FILE_TYPES[file.type];
  if (!extension) throw new Error('Choose a JPEG, PNG, or PDF file.');
  if (!globalThis.crypto?.randomUUID) {
    throw new Error('This browser cannot generate a unique attachment filename.');
  }
  const originalName = file.name.split(/[\\/]/).pop().replace(/\.[^.]*$/, '');
  const safeName = originalName
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 60)
    .replace(/[-_]+$/g, '') || 'attachment';
  const suffix = globalThis.crypto.randomUUID().slice(0, 8);
  return `${announcementId}/${safeName}--${suffix}.${extension}`;
}

export default function AdminAnnouncements() {
  const [announcements, setAnnouncements] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [pendingUploads, setPendingUploads] = useState([]);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const savingRef = useRef(false);

  async function reloadAnnouncements() {
    setLoading(true);
    setLoadError('');
    try {
      setAnnouncements(await listAdminAnnouncements());
    } catch (loadFailure) {
      setLoadError(loadFailure.message || 'Unable to load announcements.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setAnnouncements(await listAdminAnnouncements());
      } catch (loadFailure) {
        if (active) setLoadError(loadFailure.message || 'Unable to load announcements.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  function resetForm() {
    setFormOpen(false);
    setEditingAnnouncement(null);
    setForm(EMPTY_FORM);
    setPendingUploads([]);
    setError('');
  }

  function openNewForm() {
    setEditingAnnouncement(null);
    setForm(EMPTY_FORM);
    setPendingUploads([]);
    setError('');
    setSuccess('');
    setFormOpen(true);
  }

  function openEditForm(announcement) {
    setEditingAnnouncement(announcement);
    setForm({
      title: announcement.title,
      body: announcement.body,
      publishedAt: malaysiaInputValue(announcement.published_at),
      expiresAt: malaysiaInputValue(announcement.expires_at),
    });
    setPendingUploads([]);
    setError('');
    setSuccess('');
    setFormOpen(true);
  }

  function addFiles(event) {
    const selectedFiles = Array.from(event.target.files ?? []);
    event.target.value = '';
    setError('');
    setSuccess('');

    const validFiles = [];
    const rejected = [];
    for (const file of selectedFiles) {
      if (!Object.hasOwn(ALLOWED_FILE_TYPES, file.type)) {
        rejected.push(`${file.name}: choose a JPEG, PNG, or PDF.`);
      } else if (file.size > MAX_FILE_SIZE) {
        rejected.push(`${file.name}: the maximum file size is 5 MB.`);
      } else {
        validFiles.push({ file, path: '' });
      }
    }

    if (validFiles.length) {
      setPendingUploads((current) => [...current, ...validFiles]);
    }
    if (rejected.length) setError(rejected.join(' '));
  }

  async function uploadQueuedFiles(announcementId, queuedFiles) {
    const remaining = [...queuedFiles];
    setPendingUploads(remaining);

    while (remaining.length) {
      let item = remaining[0];
      if (!item.path) {
        item = { ...item, path: newAttachmentPath(announcementId, item.file) };
        remaining[0] = item;
        setPendingUploads([...remaining]);
      }
      await uploadAnnouncementAttachment(announcementId, item.path, item.file);
      remaining.shift();
      setPendingUploads([...remaining]);
    }
  }

  function dateForUpdate(value, originalValue) {
    if (!value) return null;
    if (editingAnnouncement && value === malaysiaInputValue(originalValue)) return originalValue;
    return malaysiaDateIso(value);
  }

  async function saveAnnouncement(mode) {
    if (savingRef.current) return;
    setError('');
    setSuccess('');

    const title = form.title.trim();
    const body = form.body.trim();
    if (!title || !body) {
      setError('Title and body are required.');
      return;
    }
    if (mode !== 'draft' && !form.publishedAt) {
      setError('Enter a publish date, or use Save as draft.');
      return;
    }
    if (form.expiresAt && form.publishedAt && form.expiresAt <= form.publishedAt) {
      setError('Expiry date must be after the publish date.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const payload = {
        title,
        body,
        published_at: mode === 'draft'
          ? null
          : dateForUpdate(form.publishedAt, editingAnnouncement?.published_at),
        expires_at: dateForUpdate(form.expiresAt, editingAnnouncement?.expires_at),
      };
      let savedAnnouncement;

      if (editingAnnouncement) {
        const { error: updateError } = await supabase
          .from('announcements')
          .update(payload)
          .eq('id', editingAnnouncement.id);
        if (updateError) throw updateError;
        savedAnnouncement = { ...editingAnnouncement, ...payload };
      } else {
        const { data, error: insertError } = await supabase
          .from('announcements')
          .insert(payload)
          .select('id')
          .single();
        if (insertError) throw insertError;
        savedAnnouncement = {
          ...payload,
          id: data.id,
          created_at: new Date().toISOString(),
          attachments: [],
        };
      }

      setEditingAnnouncement(savedAnnouncement);
      setFormOpen(true);
      try {
        await uploadQueuedFiles(savedAnnouncement.id, pendingUploads);
      } catch (uploadError) {
        await reloadAnnouncements();
        setError(`Announcement saved, but an attachment could not be uploaded: ${uploadError.message || 'Upload failed.'} Retry the pending upload below.`);
        return;
      }

      await reloadAnnouncements();
      resetForm();
      setSuccess(mode === 'draft' ? 'Draft saved.' : 'Announcement saved.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save the announcement.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function retryPendingUploads() {
    if (!editingAnnouncement || !pendingUploads.length || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await uploadQueuedFiles(editingAnnouncement.id, pendingUploads);
      await reloadAnnouncements();
      setSuccess('Pending attachments uploaded.');
    } catch (uploadError) {
      setError(`An attachment could not be uploaded: ${uploadError.message || 'Upload failed.'} You can retry it below.`);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function removeAttachment(attachment) {
    const attachmentName = attachment.displayName || attachment.name;
    if (!window.confirm(`Remove "${attachmentName}" from this announcement?`)) return;

    setBusyAction(attachment.path);
    setError('');
    setSuccess('');
    try {
      await removeAnnouncementAttachment(attachment.path);
      setEditingAnnouncement((current) => current && ({
        ...current,
        attachments: current.attachments.filter((item) => item.path !== attachment.path),
      }));
      await reloadAnnouncements();
      setSuccess(`Removed ${attachmentName}.`);
    } catch (removeError) {
      setError(removeError.message || 'Unable to remove the attachment.');
    } finally {
      setBusyAction('');
    }
  }

  async function deleteAnnouncement(announcement) {
    if (!window.confirm(`Delete "${announcement.title}" and all of its attachments? This cannot be undone.`)) {
      return;
    }

    setBusyAction(announcement.id);
    setError('');
    setSuccess('');
    try {
      await deleteAnnouncementWithFiles(announcement.id);
      if (editingAnnouncement?.id === announcement.id) resetForm();
      await reloadAnnouncements();
      setSuccess('Announcement and its attachments deleted.');
    } catch (deleteError) {
      setError(deleteError.message || 'Unable to delete the announcement. Its row was kept if file deletion failed.');
    } finally {
      setBusyAction('');
    }
  }

  const now = Date.now();

  return (
    <section aria-labelledby="admin-announcements-heading" className="rounded-2xl border border-slate-300 bg-white p-4 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="admin-announcements-heading" className="text-xl font-extrabold">Announcements</h2>
          <p className="mt-1 text-sm text-slate-600">Dates and times are Malaysia time (MYT).</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={reloadAnnouncements}
            disabled={loading}
            className="min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold disabled:opacity-50"
          >
            {loading ? 'Loading…' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={openNewForm}
            className="min-h-[44px] rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white"
          >
            New announcement
          </button>
        </div>
      </div>

      {error && <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {success && <p role="status" className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}
      {loadError && (
        <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {loadError} <button type="button" onClick={reloadAnnouncements} className="font-bold underline">Try again</button>
        </p>
      )}

      {formOpen && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            saveAnnouncement('publish');
          }}
          className="mb-5 space-y-4 rounded-xl border border-slate-300 bg-slate-50 p-4"
        >
          <h3 className="text-lg font-extrabold">{editingAnnouncement ? 'Edit announcement' : 'New announcement'}</h3>
          <label className="block text-sm font-bold text-slate-800">
            Title
            <input
              required
              type="text"
              value={form.title}
              onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
              className={`${INPUT_CLASS} mt-1`}
            />
          </label>
          <label className="block text-sm font-bold text-slate-800">
            Body
            <textarea
              required
              rows="5"
              value={form.body}
              onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))}
              className={`${INPUT_CLASS} mt-1`}
            />
          </label>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-bold text-slate-800">
              Publish date and time (Malaysia time)
              <input
                type="datetime-local"
                value={form.publishedAt}
                onChange={(event) => setForm((current) => ({ ...current, publishedAt: event.target.value }))}
                className={`${INPUT_CLASS} mt-1`}
              />
            </label>
            <label className="block text-sm font-bold text-slate-800">
              Expiry date and time (optional, Malaysia time)
              <input
                type="datetime-local"
                value={form.expiresAt}
                onChange={(event) => setForm((current) => ({ ...current, expiresAt: event.target.value }))}
                className={`${INPUT_CLASS} mt-1`}
              />
            </label>
          </div>
          <label className="block text-sm font-bold text-slate-800">
            Attach files (JPEG, PNG, or PDF; max 5 MB each)
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,application/pdf"
              onChange={addFiles}
              className="mt-1 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </label>
          {pendingUploads.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <p className="font-bold">Pending uploads</p>
              <ul className="mt-1 list-inside list-disc">
                {pendingUploads.map((item, index) => <li key={`${item.file.name}-${index}`}>{item.file.name}</li>)}
              </ul>
              {editingAnnouncement && (
                <button
                  type="button"
                  onClick={retryPendingUploads}
                  disabled={saving}
                  className="mt-2 min-h-[40px] rounded-lg border border-amber-700 px-3 py-1 font-bold disabled:opacity-50"
                >
                  {saving ? 'Uploading…' : 'Retry pending uploads'}
                </button>
              )}
            </div>
          )}
          {editingAnnouncement?.attachments?.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-sm font-bold">Current attachments</p>
              <ul className="mt-2 space-y-2">
                {editingAnnouncement.attachments.map((attachment) => (
                  <li key={attachment.path} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="break-all">{attachment.displayName || attachment.name}</span>
                    <button
                      type="button"
                      onClick={() => removeAttachment(attachment)}
                      disabled={saving || busyAction === attachment.path}
                      className="min-h-[40px] rounded-lg border border-red-300 px-3 py-1 font-bold text-red-800 disabled:opacity-50"
                    >
                      {busyAction === attachment.path ? 'Removing…' : 'Remove'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-slate-900 px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving…' : editingAnnouncement ? 'Save changes' : 'Save announcement'}
            </button>
            <button
              type="button"
              onClick={() => saveAnnouncement('draft')}
              disabled={saving}
              className="min-h-[44px] rounded-xl border border-slate-400 bg-white px-4 py-2 font-bold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save as draft'}
            </button>
            <button
              type="button"
              onClick={resetForm}
              disabled={saving}
              className="min-h-[44px] rounded-xl px-4 py-2 font-bold text-slate-700 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading && announcements === null ? (
        <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center font-semibold text-slate-700">Loading announcements…</p>
      ) : announcements?.length ? (
        <div className="space-y-3">
          {announcements.map((announcement) => {
            const status = announcementStatus(announcement, now);
            return (
              <article key={announcement.id} className="rounded-xl border border-slate-300 bg-slate-50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words text-lg font-extrabold">{announcement.title}</h3>
                      <span className={`rounded-full border px-3 py-1 text-xs font-bold ${statusClass(status)}`}>{status}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      Publish: {formatMalaysiaDate(announcement.published_at)}
                      {' · '}Expires: {formatMalaysiaDate(announcement.expires_at)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openEditForm(announcement)}
                      className="min-h-[40px] rounded-lg border border-slate-400 bg-white px-3 py-1 text-sm font-bold"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteAnnouncement(announcement)}
                      disabled={busyAction === announcement.id}
                      className="min-h-[40px] rounded-lg border border-red-300 bg-white px-3 py-1 text-sm font-bold text-red-800 disabled:opacity-50"
                    >
                      {busyAction === announcement.id ? 'Deleting…' : 'Delete'}
                    </button>
                  </div>
                </div>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-800">{announcement.body}</p>
                <div className="mt-3 border-t border-slate-200 pt-3">
                  <p className="text-sm font-bold">Attachments</p>
                  {announcement.attachments.length ? (
                    <ul className="mt-2 space-y-2">
                      {announcement.attachments.map((attachment) => (
                        <li key={attachment.path} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="break-all">{attachment.displayName || attachment.name}</span>
                          <button
                            type="button"
                            onClick={() => removeAttachment(attachment)}
                            disabled={busyAction === attachment.path}
                            className="min-h-[40px] rounded-lg border border-red-300 bg-white px-3 py-1 font-bold text-red-800 disabled:opacity-50"
                          >
                            {busyAction === attachment.path ? 'Removing…' : 'Remove'}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-1 text-sm text-slate-600">No attachments.</p>}
                </div>
              </article>
            );
          })}
        </div>
      ) : announcements !== null ? (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center font-semibold text-slate-700">No announcements yet.</p>
      ) : null}
    </section>
  );
}
