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
      className="p-2 rounded-lg text-accent hover:bg-accent-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors"
    >
      {copied ? (
        <Check className="w-4 h-4 text-success" aria-hidden="true" />
      ) : (
        <Copy className="w-4 h-4" aria-hidden="true" />
      )}
      <span role="status" className="sr-only">
        {copied ? 'Copied' : ''}
      </span>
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
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && view !== 'form') onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white text-light-text-primary shadow-2xl border border-light-border backdrop:bg-navy-950/65 backdrop:backdrop-blur-xs p-0"
    >
      {/* Navy header */}
      <div className="bg-gradient-to-r from-navy-900 to-navy-800 text-white px-6 py-5 flex items-start justify-between gap-4 border-b border-gold/40">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-gold-light mb-1">
            Optional Contribution
          </p>
          <h2 id="donation-title" className="text-lg sm:text-xl font-bold font-heading">
            Donate to {event.title}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close donation details"
          className="p-2 -mr-2 rounded-xl text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <div className="p-6">
        {view === 'details' && (
          <>
            <p className="text-sm text-light-text-secondary mb-6 leading-relaxed">
              Donations are optional and any amount is welcome. They do not affect your registration.
            </p>

            <section aria-labelledby="donation-upi" className="text-center rounded-2xl bg-light-bg border border-light-border p-4">
              <h3 id="donation-upi" className="text-sm font-bold text-navy-900 mb-3">
                Pay by UPI
              </h3>
              <img
                src={QR_CODE_URL}
                alt={`UPI QR code for ${UPI_ID}`}
                width={250}
                height={274}
                className="mx-auto w-48 h-auto rounded-xl border border-light-border bg-white p-1.5 shadow-sm"
              />
              <div className="flex items-center justify-center gap-1 mt-3 bg-white rounded-xl border border-light-border px-3 py-1.5">
                <span className="font-mono text-sm font-semibold text-navy-900 select-all break-all">{UPI_ID}</span>
                <CopyButton label="UPI ID" value={UPI_ID} />
              </div>
              <a
                href={QR_CODE_URL}
                download="DTEAA-donation-QR.jpg"
                className="inline-flex items-center gap-2 mt-2 py-1.5 text-xs font-semibold text-accent hover:underline"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Save QR code
              </a>
            </section>

            <section aria-labelledby="donation-bank" className="mt-5 pt-5 border-t border-light-border">
              <h3 id="donation-bank" className="text-sm font-bold text-navy-900 mb-2">
                Pay by bank transfer
              </h3>
              <dl className="divide-y divide-light-border/70">
                {BANK_DETAILS.map(({ label, value, copyable }) => (
                  <div key={label} className="flex items-center justify-between gap-4 py-2">
                    <dt className="text-xs font-medium text-light-text-muted">{label}</dt>
                    <dd className="flex items-center gap-1 text-sm font-semibold text-navy-900 text-right tabular-nums">
                      <span className="select-all">{value}</span>
                      {copyable && <CopyButton label={label.toLowerCase()} value={value} />}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section aria-labelledby="donation-sent" className="mt-5 pt-5 border-t border-light-border">
              <h3 id="donation-sent" className="text-sm font-bold text-navy-900 mb-1">
                Already paid?
              </h3>
              <p className="text-xs text-light-text-secondary mb-3">
                Send your receipt so the association can confirm your donation.
              </p>
              <Button size="lg" fullWidth onClick={() => setView('form')}>
                Send payment receipt
              </Button>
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
          <div role="status" className="text-center py-2">
            <div className="w-14 h-14 rounded-full bg-success-bg border border-success-border flex items-center justify-center mx-auto mb-4">
              <CheckCircle className="w-7 h-7 text-success" aria-hidden="true" />
            </div>
            <p className="text-lg font-bold text-navy-900 font-heading mb-2">Thank you for your donation</p>
            <p className="text-sm text-light-text-secondary mb-6 leading-relaxed">
              Your receipt has been sent. An administrator will check the payment and confirm it.
            </p>
            <Button size="lg" fullWidth onClick={onClose}>
              Close
            </Button>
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

  return createPortal(
    <>
      {showPrompt && !open && (
        <aside
          aria-label="Donation"
          className="fixed z-[60] bottom-4 inset-x-4 sm:left-auto sm:w-96 bg-white text-light-text-primary rounded-2xl shadow-card-hover border border-gold/40 p-5"
        >
          <button
            type="button"
            onClick={dismissPrompt}
            aria-label="Dismiss donation message"
            className="absolute top-3 right-3 p-1.5 rounded-lg text-light-text-muted hover:bg-light-surface hover:text-navy-900 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
          <div className="flex items-start gap-3.5 pr-6">
            <div className="w-10 h-10 rounded-xl bg-gold-soft border border-gold/30 flex items-center justify-center text-gold-dark shrink-0">
              <Heart className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-bold text-base text-navy-900 font-heading leading-snug">
                Support {event.title}
              </p>
              <p className="text-xs sm:text-sm text-light-text-secondary mt-1 mb-4 leading-relaxed">
                Help us host the meet with a donation of any amount. This is optional.
              </p>
            </div>
          </div>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => onOpenChange(true)}
              className="flex-1 py-2.5 px-4 rounded-xl bg-navy-900 text-white font-semibold text-sm hover:bg-navy-800 transition-colors"
            >
              Donate
            </button>
            <button
              type="button"
              onClick={dismissPrompt}
              className="flex-1 py-2.5 px-4 rounded-xl border border-light-border text-light-text-secondary font-semibold text-sm hover:bg-light-surface transition-colors"
            >
              Not now
            </button>
          </div>
        </aside>
      )}
      {open && <DonationDialog event={event} onClose={() => onOpenChange(false)} onSubmitted={onSubmitted} />}
    </>,
    document.body
  );
};

export default DonationPopup;
