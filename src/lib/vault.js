import { supabase } from './supabase.js';

export const RECEIPT_BUCKET = 'receipts';
export const RECEIPT_TABLE = 'renewals';
export const RECEIPT_COLUMN = 'receipt_path';
export const SIGNED_URL_SECONDS = 60;

export async function listReceipts(memberId) {
  const { data, error } = await supabase
    .from(RECEIPT_TABLE)
    .select(`id, years, amount_rm, status, created_at, ${RECEIPT_COLUMN}`)
    .eq('member_id', memberId)
    .not(RECEIPT_COLUMN, 'is', null)
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data ?? [];
}

export async function getViewUrl(path) {
  const { data, error } = await supabase.storage
    .from(RECEIPT_BUCKET)
    .createSignedUrl(path, SIGNED_URL_SECONDS);

  if (error) {
    throw error;
  }

  return data?.signedUrl || '';
}

export async function getDownloadUrl(path, fileName) {
  const { data, error } = await supabase.storage
    .from(RECEIPT_BUCKET)
    .createSignedUrl(path, SIGNED_URL_SECONDS, { download: fileName });

  if (error) {
    throw error;
  }

  return data?.signedUrl || '';
}
