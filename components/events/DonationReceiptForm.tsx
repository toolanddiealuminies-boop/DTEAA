import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '../ui';
import {
  MAX_DONATION,
  MAX_RECEIPT_BYTES,
  RECEIPT_EXTENSIONS,
  isKnownMember,
  submitDonation,
  uploadReceipt,
} from '../../lib/donations';

interface DonationReceiptFormProps {
  onBack: () => void;
  onSubmitted: () => void;
}

const CONTACT_FIELDS = [
  { name: 'fullName', label: 'Your name', type: 'text', autoComplete: 'name' },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
  { name: 'phone', label: 'Phone number', type: 'tel', autoComplete: 'tel' },
] as const;

const inputClass =
  'w-full px-4 py-3 bg-white border border-gray-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary';

const DonationReceiptForm: React.FC<DonationReceiptFormProps> = ({ onBack, onSubmitted }) => {
  const [isMember, setIsMember] = useState<boolean | null>(null);
  const [amount, setAmount] = useState('');
  const [contact, setContact] = useState({ fullName: '', email: '', phone: '' });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false); // Blocks a second submit before re-render.
  const uploadedRef = useRef<{ file: File; path: string } | null>(null); // Reused when a submit is retried.

  useEffect(() => {
    let active = true;
    isKnownMember()
      .catch(() => false)
      .then(known => {
        if (active) setIsMember(known);
      });
    return () => { active = false; };
  }, []);

  const validate = (): string => {
    const value = amount.trim();
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > MAX_DONATION) {
      return `Enter a whole amount from ₹1 to ₹${MAX_DONATION.toLocaleString('en-IN')}.`;
    }
    if (!isMember) {
      if (contact.fullName.trim().length < 2) return 'Enter your name.';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact.email.trim())) return 'Enter a valid email address.';
      if (!/^\+?[0-9 -]{7,20}$/.test(contact.phone.trim())) return 'Enter a valid phone number.';
    }
    if (!file) return 'Choose your payment receipt.';
    if (!RECEIPT_EXTENSIONS[file.type]) return 'The receipt must be a JPG, PNG, WebP or PDF file.';
    if (file.size > MAX_RECEIPT_BYTES) return 'The receipt must be 5 MB or smaller.';
    return '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const problem = validate();
    setError(problem);
    if (problem || !file) return;

    submittingRef.current = true;
    setSaving(true);
    try {
      if (uploadedRef.current?.file !== file) {
        uploadedRef.current = { file, path: await uploadReceipt(file) };
      }
      await submitDonation(Number(amount), uploadedRef.current.path, isMember ? null : contact);
      onSubmitted();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    } finally {
      submittingRef.current = false;
    }
  };

  if (isMember === null) {
    return (
      <p role="status" className="flex items-center justify-center gap-3 py-12 text-light-text-secondary">
        <Loader2 className="w-5 h-5 animate-spin text-primary" aria-hidden="true" />
        Loading...
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <p className="text-light-text-secondary mb-5">
        Send your receipt after paying, so the association can confirm your donation.
      </p>
      <fieldset disabled={saving} className="space-y-4">
        <legend className="sr-only">Donation details</legend>
        {!isMember && CONTACT_FIELDS.map(field => (
          <div key={field.name}>
            <label htmlFor={`donor-${field.name}`} className="block font-semibold mb-1">{field.label}</label>
            <input
              id={`donor-${field.name}`}
              type={field.type}
              autoComplete={field.autoComplete}
              maxLength={field.name === 'phone' ? 20 : 100}
              value={contact[field.name]}
              onChange={e => {
                const { value } = e.target;
                setContact(current => ({ ...current, [field.name]: value }));
              }}
              className={inputClass}
            />
          </div>
        ))}
        <div>
          <label htmlFor="donor-amount" className="block font-semibold mb-1">Amount paid (₹)</label>
          <input
            id="donor-amount"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="donor-receipt" className="block font-semibold mb-1">Payment receipt</label>
          <input
            id="donor-receipt"
            type="file"
            accept={Object.keys(RECEIPT_EXTENSIONS).join(',')}
            aria-describedby="donor-receipt-hint"
            onChange={e => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-primary/10 file:text-primary file:font-semibold"
          />
          <p id="donor-receipt-hint" className="text-sm text-light-text-secondary mt-1">
            Screenshot, photo or PDF, up to 5 MB. Only administrators can open it.
          </p>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800">{error}</p>
      )}
      <div className="flex flex-col sm:flex-row gap-3 mt-6">
        <Button
          type="submit"
          size="lg"
          disabled={saving}
          icon={saving ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : undefined}
        >
          {saving ? 'Sending...' : 'Send receipt'}
        </Button>
        <Button size="lg" variant="outline" onClick={onBack} disabled={saving}>Back</Button>
      </div>
    </form>
  );
};

export default DonationReceiptForm;
