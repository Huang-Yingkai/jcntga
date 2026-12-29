export function formatWhatsAppPhone(phone) {
  const compact = String(phone ?? '').replace(/[\s-]/g, '');
  const digits = compact.replace(/^(?:\+60|0060|0)/, '60');
  return /^60(?:1\d{8,9}|[2-9]\d{7,8})$/.test(digits) ? digits : '';
}

export function reminderUrl(member, status, expiryDate) {
  if (status !== 'expired' && status !== 'expiring soon') return null;
  const phone = formatWhatsAppPhone(member.phone);
  if (!phone) return null;

  const timing = status === 'expired' ? 'expired' : 'expires';
  const tg = member.tg_num ? ` (TG number ${member.tg_num})` : '';
  const message = `Hello ${member.full_name || 'JCNTGA member'}, your JCNTGA membership${tg} ${timing} on ${expiryDate}. Please renew through the member portal at https://jcntga.vercel.app\n\nIf you’ve already renewed, please disregard this reminder. Thank you!`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
