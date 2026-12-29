import test from 'node:test';
import assert from 'node:assert/strict';
import { bannerError, publishAnnouncement, deleteAnnouncement } from '../src/lib/announcements.js';

const image = { type: 'image/png', size: 5242880 };

function mockClient(fail) {
  const calls = [];
  function record(action, value, data = { id: 'post' }) {
    calls.push([action, value]);
    return { data, error: action === fail ? new Error(action) : null };
  }
  const client = {
    from(name) {
      assert.equal(name, 'announcements');
      let action = 'lookup', value;
      return {
        insert(row) { action = 'insert'; value = row; return this; },
        update(row) { action = 'update'; value = row; return this; },
        delete() { action = 'delete'; return this; },
        select() { return this; },
        eq(key, id) { assert.equal(id, 'post'); return this; },
        is() { return this; },
        single() { return record(action, value); },
        maybeSingle() { return record(action, value); },
        then(resolve) { resolve(record(action, value)); },
      };
    },
    storage: { from(name) {
      assert.equal(name, 'announcements');
      return {
        upload: path => record('upload', path),
        list: id => record('list', id, [{ name: 'banner.png' }]),
        remove: paths => record('remove', paths, paths),
      };
    } },
  };
  return { client, calls };
}

test('only non-empty JPEG and PNG banners up to 5 MiB pass validation', () => {
  assert.equal(bannerError(image), '');
  assert.equal(bannerError({ ...image, type: 'image/jpeg' }), '');
  for (const file of [null, { ...image, type: 'application/pdf' }, { ...image, size: 0 }, { ...image, size: image.size + 1 }]) {
    assert.ok(bannerError(file));
  }
});

test('create draft, attach banner under its UUID, then publish', async () => {
  const { client, calls } = mockClient();
  await publishAnnouncement(client, ' Title ', ' Summary ', image);
  assert.deepEqual(calls.slice(0, 2), [['insert', { title: 'Title', body: 'Summary' }], ['upload', 'post/banner.png']]);
  assert.equal(calls[2][0], 'update');
  assert.ok(Date.parse(calls[2][1].published_at));
});

test('failed upload cleans up the unpublished draft', async () => {
  const { client, calls } = mockClient('upload');
  await assert.rejects(publishAnnouncement(client, 'Title', 'Summary', image), /upload/);
  assert.deepEqual(calls.map(([action]) => action), ['insert', 'upload', 'lookup', 'remove', 'delete']);
});

test('remove attachments before deleting the row and stop on storage errors', async () => {
  for (const fail of [undefined, 'remove']) {
    const { client, calls } = mockClient(fail);
    if (fail) await assert.rejects(deleteAnnouncement(client, 'post'), /remove/);
    else await deleteAnnouncement(client, 'post');
    assert.deepEqual(calls[1], ['remove', ['post/banner.png']]);
    assert.equal(calls.some(([action]) => action === 'delete'), !fail);
  }
});
