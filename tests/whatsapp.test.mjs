import test from 'node:test';
import assert from 'node:assert/strict';
import { formatWhatsAppPhone, reminderUrl } from '../src/lib/whatsapp.js';

test('local and international Malaysian numbers produce the same WhatsApp number', () => {
  for (const phone of ['012-345 6789', '+60 12-3456789', '60123456789', ' 0060 12-3456789 ']) {
    assert.equal(formatWhatsAppPhone(phone), '60123456789');
  }
});

test('missing or malformed numbers produce no reminder link', () => {
  for (const phone of [null, undefined, '', ' - ', '012?text=other', '012', '+0123456789', '0111234567890', '+600123456789']) {
    assert.equal(reminderUrl({ phone }, 'expired', '1 Jan 2026'), null);
  }
});

test('long mobile numbers work and other statuses never generate a link', () => {
  const phone = '011-1234 5678';
  assert.equal(formatWhatsAppPhone(phone), '601112345678');
  for (const status of ['active', 'pending', 'inactive', 'deceased', undefined]) {
    assert.equal(reminderUrl({ phone }, status, '1 Jan 2026'), null);
  }
});

test('both reminders preserve member details in a single encoded message', () => {
  const member = { phone: '0123456789', full_name: 'A & B', tg_num: 'TG#123' };
  for (const [status, verb] of [['expired', 'expired'], ['expiring soon', 'expires']]) {
    const url = new URL(reminderUrl(member, status, '1 Jan 2026'));
    assert.equal(url.origin + url.pathname, 'https://wa.me/60123456789');
    assert.deepEqual([...url.searchParams.keys()], ['text']);
    for (const part of [member.full_name, member.tg_num, verb + ' on 1 Jan 2026', 'https://jcntga.vercel.app']) {
      assert.ok(url.searchParams.get('text').includes(part));
    }
  }
});
