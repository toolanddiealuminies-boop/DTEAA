import { supabase } from './supabaseClient';
import { ALUMNI_MEET_SLUG, toUserError } from './alumniMeet';

const RECEIPT_BUCKET = 'donation-receipts';
const RECEIPT_LINK_SECONDS = 300;

export const MAX_DONATION = 1000000;
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
export const RECEIPT_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export interface DonorContact {
  fullName: string;
  email: string;
  phone: string;
}

/** Sponsorship rows without an event belong to the 2026 meet. */
export const getContributionEventTitle = (eventId?: string | null): string =>
  eventId === ALUMNI_MEET_SLUG ? 'Grand Trio Festival & ALUMNI MEET 2027' : 'Alumni Meet 2026';

export const isDonation = (eventId?: string | null): boolean => eventId === ALUMNI_MEET_SLUG;

/** True for a signed-in member whose details the association already holds. */
export const isKnownMember = async (): Promise<boolean> => {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return false;
  const { data } = await supabase
    .from('personal_details')
    .select('user_id')
    .eq('user_id', session.user.id)
    .maybeSingle();
  return !!data;
};

/** Uploads a receipt and returns its private storage path. */
export const uploadReceipt = async (file: File): Promise<string> => {
  const { data: { session } } = await supabase.auth.getSession();
  // getRandomValues, unlike randomUUID, also works on plain http during development.
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  const path = `${session?.user.id ?? 'guest'}/${id}.${RECEIPT_EXTENSIONS[file.type]}`;
  const { error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, file, { contentType: file.type });
  if (error) throw toUserError(error, 'Could not upload the receipt. Please try again.');
  return path;
};

/** Records a donation for admin approval. Retrying with the same receipt is safe. */
export const submitDonation = async (
  amount: number,
  receiptPath: string,
  contact: DonorContact | null,
): Promise<void> => {
  const { error } = await supabase.rpc('submit_donation', {
    p_event_id: ALUMNI_MEET_SLUG,
    p_amount: amount,
    p_receipt_path: receiptPath,
    p_full_name: contact?.fullName.trim() ?? null,
    p_email: contact?.email.trim() ?? null,
    p_phone: contact?.phone.trim() ?? null,
  });
  if (error) throw toUserError(error, 'Could not send your donation details. Please try again.');
};

/** Admin only: opens a private receipt through a short-lived link. */
export const openReceipt = async (path: string): Promise<void> => {
  // Opened before the request, because browsers block windows opened after it.
  const tab = window.open('', '_blank');
  const { data, error } = await supabase.storage.from(RECEIPT_BUCKET).createSignedUrl(path, RECEIPT_LINK_SECONDS);
  if (error || !data) {
    tab?.close();
    console.error('Could not open receipt', error);
    alert('Could not open the receipt. Please try again.');
    return;
  }
  if (tab) {
    tab.opener = null;
    tab.location.href = data.signedUrl;
  }
};
