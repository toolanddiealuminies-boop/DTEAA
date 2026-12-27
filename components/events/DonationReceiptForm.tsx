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
  'w-full px-4 py-2.5 bg-light-bg border border-light-border rounded-xl text-sm text-navy-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-all';

const DonationReceiptForm: React.FC<DonationReceiptFormProps> = ({ onBack, onSubmitted }) => {
  const [isMember, setIsMember] = useState<boolean | null>(null);
  const [amount, setAmount] = useState('');
  const [contact, setContact] = useState({ fullName: '', email: '', phone: '' });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);
  const uploadedRef = useRef<{ file: File; path: string } | null>(null);

  useEffect(() => {
    let active = true;
    isKnownMember()
      .catch(() => false)
      .then((known) => {
        if (active) setIsMember(known);
      });
    return () => {
      active = false;
    };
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
      <p role="status" className="flex items-center justify-center gap-3 py-12 text-light-text-secondary text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-accent" aria-hidden="true" />
        Loading...
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <p className="text-sm text-light-text-secondary mb-5">
        Send your receipt after paying, so the association can confirm your donation.
      </p>
      <fieldset disabled={saving} className="space-y-4">
        <legend className="sr-only">Donation details</legend>
        {!isMember &&
          CONTACT_FIELDS.map((field) => (
            <div key={field.name}>
              <label htmlFor={`donor-${field.name}`} className="block text-sm font-semibold text-navy-900 mb-1.5">
                {field.label}
              </label>
              <input
                id={`donor-${field.name}`}
                type={field.type}
                autoComplete={field.autoComplete}
                maxLength={field.name === 'phone' ? 20 : 100}
                value={contact[field.name]}
                onChange={(e) => {
                  const { value } = e.target;
                  setContact((current) => ({ ...current, [field.name]: value }));
                }}
                className={inputClass}
              />
            </div>
          ))}
        <div>
          <label htmlFor="donor-amount" className="block text-sm font-semibold text-navy-900 mb-1.5">
            Amount paid (₹)
          </label>
          <input
            id="donor-amount"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${inputClass} font-semibold tabular-nums`}
          />
        </div>
        <div>
          <label htmlFor="donor-receipt" className="block text-sm font-semibold text-navy-900 mb-1.5">
            Payment receipt
          </label>
          <input
            id="donor-receipt"
            type="file"
            accept={Object.keys(RECEIPT_EXTENSIONS).join(',')}
            aria-describedby="donor-receipt-hint"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-accent-soft file:text-accent file:font-semibold hover:file:bg-blue-100 transition-colors"
          />
          <p id="donor-receipt-hint" className="text-xs text-light-text-muted mt-1.5">
            Screenshot, photo or PDF, up to 5 MB. Only administrators can open it.
          </p>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="mt-4 p-3 rounded-xl bg-error-bg border border-error-border text-error-text text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-col sm:flex-row gap-3 mt-6">
        <Button type="submit" size="lg" loading={saving} className="flex-1">
          {saving ? 'Sending...' : 'Send receipt'}
        </Button>
        <Button size="lg" variant="outline" onClick={onBack} disabled={saving}>
          Back
        </Button>
      </div>
    </form>
  );
};

export default DonationReceiptForm;
