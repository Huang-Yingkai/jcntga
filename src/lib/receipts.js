import { supabase } from './supabase.js';

export const RECEIPTS_BUCKET = 'official-receipts';

export async function generateReceipt(renewalId, regenerate = false) {
  const { data, error } = await supabase.functions.invoke('generate-receipt', {
    body: { renewal_id: renewalId, regenerate },
  });
  if (error) {
    const response = await error.context?.json?.().catch(() => null);
    throw new Error(response?.error || 'Unable to publish the receipt. Please try again.');
  }
  return data;
}

export async function listReceiptRenewals(userId) {
  const { data, error } = await supabase.from('renewals')
    .select('id, years, reviewed_at, receipt:receipts(renewal_id, receipt_number, storage_path)')
    .eq('member_id', userId)
    .eq('status', 'approved')
    .order('reviewed_at', { ascending: false, nullsFirst: false });
  if (error) throw error;
  return data;
}

export async function downloadReceipt(receipt) {
  const { data, error } = await supabase.storage.from(RECEIPTS_BUCKET)
    .download(receipt.storage_path);
  if (error) throw new Error('Unable to download the PDF. Try regenerating it.');

  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${receipt.receipt_number}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
