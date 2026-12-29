export function formatWhatsAppPhone(phone) {
  const digits = String(phone ?? '').replace(/[\s-]/g, '').replace(/^\+/, '').replace(/^0/, '60');
  return /^60[1-9]\d+$/.test(digits) ? digits : '';
}

export function reminderUrl(member, status, expiryDate) {
  const phone = formatWhatsAppPhone(member.phone);
  if (!phone) return null;

  const timing = status === 'expired' ? 'expired' : 'expires';
  const tg = member.tg_num ? ` (TG number ${member.tg_num})` : '';
  const message = `Hello ${member.full_name || 'JCNTGA member'}, your JCNTGA membership${tg} ${timing} on ${expiryDate}. Please renew through the member portal at https://jcntga.vercel.app\n\nIf you’ve already renewed, please disregard this reminder. Thank you!`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
