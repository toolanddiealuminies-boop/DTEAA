import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCircle, Copy, Download, Heart, X } from 'lucide-react';
import { Button } from '../ui';
import DonationReceiptForm from './DonationReceiptForm';
import { isEventOver, type AlumniEvent } from '../../lib/alumniMeet';

const UPI_ID = '334703265956342@cnrb';
const QR_CODE_URL = '/bank_details/QR_code.JPG';
const BANK_DETAILS = [
  { label: 'Account name', value: 'DTEA Association' },
  { label: 'Account number', value: '120036956342', copyable: true },
  { label: 'IFSC code', value: 'CNRB0001459', copyable: true },
  { label: 'Bank', value: 'Canara Bank' },
  { label: 'Branch', value: 'Nagal Nagar' },
];
const PROMPT_DELAY_MS = 2000;

interface DonationPopupProps {
  event: AlumniEvent;
  /** The prompt is shown once per page in each browser session. */
  page: 'home' | 'dashboard' | 'registration';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a receipt has been sent for approval. */
  onSubmitted?: () => void;
}

const CopyButton: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access denied: the value stays selectable on screen.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className="p-2 rounded-lg text-primary hover:bg-primary/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
      <span role="status" className="sr-only">{copied ? 'Copied' : ''}</span>
    </button>
  );
};

const DonationDialog: React.FC<{
  event: AlumniEvent;
  onClose: () => void;
  onSubmitted?: () => void;
}> = ({ event, onClose, onSubmitted }) => {
  const [view, setView] = useState<'details' | 'form' | 'done'>('details');
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog?.showModal();
    return () => {
      document.body.style.overflow = previousOverflow;
      dialog?.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="donation-title"
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClick={e => {
        // A stray click must not discard a partly filled form.
        if (e.target === e.currentTarget && view !== 'form') onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white text-light-text-primary shadow-2xl backdrop:bg-black/60"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4 mb-2">
          <h2 id="donation-title" className="text-xl font-bold">Donate to {event.title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close donation details"
            className="p-2 -mt-1 -mr-2 rounded-lg text-gray-500 hover:bg-gray-100"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        {view === 'details' && (
          <>
            <p className="text-light-text-secondary mb-6">
              Donations are optional and any amount is welcome. They do not affect your registration.
            </p>

            <section aria-labelledby="donation-upi" className="text-center">
              <h3 id="donation-upi" className="font-bold mb-3">Pay by UPI</h3>
              <img
                src={QR_CODE_URL}
                alt={`UPI QR code for ${UPI_ID}`}
                width={250}
                height={274}
                className="mx-auto w-56 h-auto"
              />
              <div className="flex items-center justify-center gap-1 mt-2">
                <span className="font-mono font-semibold select-all break-all">{UPI_ID}</span>
                <CopyButton label="UPI ID" value={UPI_ID} />
              </div>
              <a
                href={QR_CODE_URL}
                download="DTEAA-donation-QR.jpg"
                className="inline-flex items-center gap-2 mt-1 py-2 text-sm font-semibold text-primary hover:underline"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Save QR code
              </a>
            </section>

            <section aria-labelledby="donation-bank" className="mt-6 pt-6 border-t border-light-border">
              <h3 id="donation-bank" className="font-bold mb-2">Pay by bank transfer</h3>
              <dl>
                {BANK_DETAILS.map(({ label, value, copyable }) => (
                  <div key={label} className="flex items-center justify-between gap-4 min-h-10">
                    <dt className="text-sm text-light-text-secondary">{label}</dt>
                    <dd className="flex items-center gap-1 font-semibold text-right">
                      <span className="select-all">{value}</span>
                      {copyable && <CopyButton label={label.toLowerCase()} value={value} />}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section aria-labelledby="donation-sent" className="mt-6 pt-6 border-t border-light-border">
              <h3 id="donation-sent" className="font-bold mb-1">Already paid?</h3>
              <p className="text-sm text-light-text-secondary mb-3">
                Send your receipt so the association can confirm your donation.
              </p>
              <Button size="lg" fullWidth onClick={() => setView('form')}>Send payment receipt</Button>
            </section>
          </>
        )}
        {view === 'form' && (
          <DonationReceiptForm
            onBack={() => setView('details')}
            onSubmitted={() => {
              setView('done');
              onSubmitted?.();
            }}
          />
        )}
        {view === 'done' && (
          <div role="status">
            <p className="flex items-center gap-2 text-lg font-bold mt-4 mb-2">
              <CheckCircle className="w-6 h-6 text-primary shrink-0" aria-hidden="true" />
              Thank you for your donation
            </p>
            <p className="text-light-text-secondary mb-6">
              Your receipt has been sent. An administrator will check the payment and confirm it.
            </p>
            <Button size="lg" onClick={onClose}>Close</Button>
          </div>
        )}
      </div>
    </dialog>
  );
};

/** A dismissible corner prompt that leads to the donation payment details. */
const DonationPopup: React.FC<DonationPopupProps> = ({ event, page, open, onOpenChange, onSubmitted }) => {
  const [showPrompt, setShowPrompt] = useState(false);
  const storageKey = `donationPromptSeen:${event.slug}:${page}`;

  useEffect(() => {
    if (sessionStorage.getItem(storageKey)) return;
    const timer = setTimeout(() => setShowPrompt(true), PROMPT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [storageKey]);

  const dismissPrompt = () => {
    sessionStorage.setItem(storageKey, 'true');
    setShowPrompt(false);
  };

  useEffect(() => {
    if (open) dismissPrompt();
  }, [open]);

  if (isEventOver(event)) return null;

  // Rendered in <body> so that animated page wrappers cannot offset it.
  return createPortal(
    <>
      {showPrompt && !open && (
        <aside
          aria-label="Donation"
          className="fixed z-[60] bottom-4 inset-x-4 sm:left-auto sm:w-96 bg-white text-light-text-primary rounded-2xl shadow-2xl border border-light-border p-5"
        >
          <button
            type="button"
            onClick={dismissPrompt}
            aria-label="Dismiss donation message"
            className="absolute top-2 right-2 p-2 rounded-lg text-gray-500 hover:bg-gray-100"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
          <p className="flex items-center gap-2 font-bold text-lg pr-8">
            <Heart className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            Support {event.title}
          </p>
          <p className="text-sm text-light-text-secondary mt-1 mb-4">
            Help us host the meet with a donation of any amount. This is optional.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => onOpenChange(true)}
              className="flex-1 py-2 px-4 rounded-lg bg-primary text-white font-bold hover:bg-primary-hover transition-colors"
            >
              Donate
            </button>
            <button
              type="button"
              onClick={dismissPrompt}
              className="flex-1 py-2 px-4 rounded-lg border border-light-border font-semibold hover:bg-gray-50 transition-colors"
            >
              Not now
            </button>
          </div>
        </aside>
      )}
      {open && <DonationDialog event={event} onClose={() => onOpenChange(false)} onSubmitted={onSubmitted} />}
    </>,
    document.body,
  );
};

export default DonationPopup;
