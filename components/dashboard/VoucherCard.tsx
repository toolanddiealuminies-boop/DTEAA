import React from 'react';
import { Ticket, Calendar, ShieldCheck } from 'lucide-react';
import { getContributionEventTitle, isDonation } from '../../lib/donations';

interface VoucherProps {
  voucher: {
    id: string;
    code: string;
    type: string;
    amount: number;
    created_at: string;
    event_id: string;
  };
}

const VoucherCard: React.FC<VoucherProps> = ({ voucher }) => {
  const isSponsorship = voucher.type === 'sponsorship';
  const donation = isDonation(voucher.event_id);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-light-border bg-white shadow-card hover:shadow-card-hover transition-all duration-200 group">
      <div
        className={`absolute top-0 left-0 w-1.5 h-full ${
          isSponsorship ? 'bg-gradient-to-b from-gold to-gold-dark' : 'bg-gradient-to-b from-navy-900 to-accent'
        }`}
      />
      <div className="p-5 pl-6">
        <div className="flex justify-between items-start gap-3 mb-4">
          <div className="min-w-0">
            <div
              className={`text-[11px] font-bold uppercase tracking-[0.1em] mb-1 flex items-center gap-1.5 ${
                isSponsorship ? 'text-gold-dark' : 'text-accent'
              }`}
            >
              {isSponsorship ? <ShieldCheck size={13} /> : <Ticket size={13} />}
              {donation ? 'Donation Receipt' : isSponsorship ? 'Sponsorship Invoice' : 'Event Invoice'}
            </div>
            <h4 className="font-bold text-navy-900 font-heading text-base truncate">
              {getContributionEventTitle(voucher.event_id)}
            </h4>
            <div className="flex items-center gap-1.5 text-xs text-light-text-muted mt-1">
              <Calendar size={12} />
              <span>{donation ? new Date(voucher.created_at).toLocaleDateString() : 'Jan 25, 2026'}</span>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-light-text-muted">Value</div>
            <div className="text-xl font-extrabold text-navy-900 tabular-nums">₹{voucher.amount}</div>
          </div>
        </div>

        <div className="relative h-px w-full border-t border-dashed border-slate-300 my-4" />

        <div className="flex flex-col items-center justify-center bg-light-bg rounded-xl p-3 border border-light-border">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-light-text-muted mb-0.5">
            Invoice Code
          </p>
          <div className="font-mono text-base sm:text-lg font-extrabold tracking-widest text-navy-900 select-all">
            {voucher.code}
          </div>
        </div>

        {!donation && (
          <p className="mt-3 text-center text-[11px] text-light-text-muted">
            Present this code at the venue entry.
          </p>
        )}
      </div>
    </div>
  );
};

export default VoucherCard;
