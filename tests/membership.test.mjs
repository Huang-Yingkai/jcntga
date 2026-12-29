import test from 'node:test';
import assert from 'node:assert/strict';
import { directoryStatus, expiryInfo, matchesStatus } from '../src/lib/membership.js';

test('expiry uses Kuala Lumpur calendar days, including midnight and the 30-day cutoff', () => {
  const now = new Date('2026-12-31T16:00:00Z');
  assert.deepEqual(expiryInfo('2026-12-31', now), { status: 'expired', label: 'Expired 1 day ago' });
  assert.equal(expiryInfo('2027-01-01', now).label, 'Expires today');
  assert.equal(expiryInfo('2027-01-02', now).label, '1 day remaining');
  assert.equal(expiryInfo('2027-01-31', now).status, 'expiring_soon');
  assert.equal(expiryInfo('2027-02-01', now).status, 'valid');
  assert.equal(expiryInfo(null, now).status, 'unknown');
});

test('overview groups match directory filters and preserve non-renewing statuses', () => {
  const members = [
    ['active', 'valid'], ['active', 'expiring_soon'], ['active', 'expired'],
    ['inactive', 'expired'], ['deceased', 'expired'], ['pending', 'expired'],
  ].map(([membership_status, expiry_status]) => ({ membership_status, expiry_status }));
  for (const [filter, count] of [['All', 6], ['active', 2], ['expiring soon', 1], ['expired', 2]]) {
    assert.equal(members.filter(member => matchesStatus(member, filter)).length, count);
  }
  assert.equal(directoryStatus(members[4]), 'deceased');
  assert.equal(directoryStatus(members[5]), 'pending');
});
