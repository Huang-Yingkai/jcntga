export function expiryInfo(expiry, now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' }).format(now);
  const days = (Date.parse(expiry) - Date.parse(today)) / 86400000;
  if (!Number.isFinite(days)) return { status: 'unknown', label: '' };
  const duration = `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`;
  return {
    status: days < 0 ? 'expired' : days <= 30 ? 'expiring_soon' : 'valid',
    label: days < 0 ? `Expired ${duration} ago` : days === 0 ? 'Expires today' : `${duration} remaining`,
  };
}

export function directoryStatus(member) {
  const status = member.membership_status;
  if (status !== 'active' && status !== 'inactive') return status;
  if (member.expiry_status === 'expired') return 'expired';
  if (status === 'active' && member.expiry_status === 'expiring_soon') return 'expiring soon';
  return status;
}

export function matchesStatus(member, filter) {
  const status = directoryStatus(member);
  return filter === 'All' || filter === status || (filter === 'active' && status === 'expiring soon');
}

export async function latestRenewal(client, memberId) {
  const { data, error } = await client.from('renewals')
    .select('id,status,created_at,reject_reason,years')
    .eq('member_id', memberId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}
