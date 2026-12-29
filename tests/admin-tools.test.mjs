import test from 'node:test';
import assert from 'node:assert/strict';
import { memberCsv, readDirectory } from '../src/lib/directory.js';
import { schedule, malaysiaInput, announcementStatus } from '../src/lib/announcements.js';

test('member CSV quotes cells, protects formulas and omits private details', () => {
  const csv = memberCsv([{ full_name: 'Tan, "Ming"', tg_num: ' =1+1', phone: '0123456789',
    ic_number: 'PRIVATE', home_address: 'PRIVATE', emergency_contact_phone: 'PRIVATE',
    languages: ['Malay', '中文'], membership_status: 'active', expiry_status: 'expiring_soon' }]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"Tan, ""Ming"""'));
  assert.ok(csv.includes("' =1+1"));
  assert.ok(csv.includes("'0123456789"));
  assert.ok(csv.includes('"Malay, 中文","expiring soon"'));
  assert.ok(!csv.includes('PRIVATE'));
});

test('directory follows pages and retains the final partial page', async () => {
  const rows = Array.from({ length: 1001 }, (_, id) => ({ id }));
  const client = {
    from() { return this; }, select() { return this; }, order() { return this; },
    range(start, end) { return { data: rows.slice(start, end + 1) }; },
  };
  assert.deepEqual(await readDirectory(client), rows);
});

test('Malaysia publication and expiry boundaries round-trip without browser timezone shifts', () => {
  const dates = schedule('2030-01-01T00:00', '2030-01-01T01:00');
  assert.equal(dates.published_at, '2029-12-31T16:00:00.000Z');
  assert.equal(malaysiaInput(dates.expires_at), '2030-01-01T01:00');
  const start = Date.parse(dates.published_at);
  assert.equal(announcementStatus(dates, start - 1), 'Scheduled');
  assert.equal(announcementStatus(dates, start), 'Published');
  assert.equal(announcementStatus(dates, start + 3600000), 'Expired');
  assert.throws(() => schedule('2030-01-01T00:00', '2030-01-01T00:00'), /later/);
  const immediate = schedule('', '', null, start + 12345);
  assert.equal(immediate.expires_at, null);
  assert.deepEqual(schedule(malaysiaInput(immediate.published_at), '', immediate), immediate);
});
