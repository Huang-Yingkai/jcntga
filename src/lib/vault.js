import { supabase } from './supabase.js';
import { RECEIPTS_BUCKET } from './receipts.js';

export const RECEIPT_BUCKET = 'receipts';
export const RECEIPT_TABLE = 'renewals';
export const RECEIPT_COLUMN = 'receipt_path';
export const SIGNED_URL_SECONDS = 60;

export async function listReceipts(memberId) {
  const [vault, official] = await Promise.all([
    supabase.from(RECEIPT_TABLE)
      .select(`id, years, amount_rm, status, created_at, ${RECEIPT_COLUMN}`)
      .eq('member_id', memberId)
      .not(RECEIPT_COLUMN, 'is', null)
      .order('created_at', { ascending: false }),
    supabase.from('receipts')
      .select('renewal_id, receipt_number, storage_path, years, amount_rm, created_at')
      .eq('user_id', memberId)
      .not('ready_at', 'is', null)
      .order('created_at', { ascending: false }),
  ]);

  if (vault.error) throw vault.error;
  // The vault can be deployed before migration 009 reaches its database.
  if (official.error && official.error.code !== 'PGRST205') {
    throw official.error;
  }

  const officialReceipts = (official.data ?? []).map((receipt) => ({
    id: `official-${receipt.renewal_id}`,
    years: receipt.years,
    amount_rm: receipt.amount_rm,
    status: 'approved',
    created_at: receipt.created_at,
    [RECEIPT_COLUMN]: receipt.storage_path,
    receipt_number: receipt.receipt_number,
    bucket: RECEIPTS_BUCKET,
  }));

  return [...(vault.data ?? []), ...officialReceipts]
    .sort((first, second) => Date.parse(second.created_at) - Date.parse(first.created_at));
}

export async function getViewUrl(path, bucket = RECEIPT_BUCKET) {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, SIGNED_URL_SECONDS);

  if (error) {
    throw error;
  }

  return data?.signedUrl || '';
}

export async function getDownloadUrl(path, fileName, bucket = RECEIPT_BUCKET) {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, SIGNED_URL_SECONDS, { download: fileName });

  if (error) {
    throw error;
  }

  return data?.signedUrl || '';
}
