import { directoryStatus, expiryInfo } from './membership.js';

const fields = 'id,full_name,email,phone,tg_num,ic_number,languages,membership_status,membership_expiry,home_address,emergency_contact_name,emergency_contact_phone,updated_at';

export async function readDirectory(client, fallback = false) {
  const rows = [];
  while (true) {
    const query = fallback ? client.from('profiles').select(fields).eq('role', 'member')
      : client.from('member_expiry').select(fields + ',expiry_status');
    const { data, error } = await query.order('full_name').order('id').range(rows.length, rows.length + 499);
    if (!fallback && error?.code === 'PGRST205') return readDirectory(client, true);
    if (error) throw error;
    if (!data.length) return rows;
    rows.push(...(fallback ? data.map(row => ({ ...row, expiry_status: expiryInfo(row.membership_expiry).status })) : data));
    if (data.length < 500) return rows;
  }
}

function cell(value) {
  let text = String(value ?? '');
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function memberCsv(members) {
  const rows = [['Full name', 'TG number', 'Email', 'Phone', 'Languages', 'Status', 'Expiry'],
    ...members.map(m => [m.full_name, m.tg_num, m.email, m.phone ? "'" + m.phone : '',
      m.languages?.join(', '), directoryStatus(m), m.membership_expiry])];
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n');
}

export function exportDirectory(members) {
  const file = new Blob([memberCsv(members)], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'JCNTGA-members.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
