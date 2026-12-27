import React from 'react';
import { CreditCard, CheckCircle, Clock, AlertCircle } from 'lucide-react';

interface PaymentInfoCardProps {
  status: 'pending' | 'verified' | 'rejected';
  rejectionComments?: string;
}

const PaymentInfoCard: React.FC<PaymentInfoCardProps> = ({ status, rejectionComments }) => {
  if (status === 'verified') return null;

  return (
    <div className="bg-white rounded-2xl shadow-card border border-light-border overflow-hidden">
      <div
        className={`px-6 py-4 border-b ${
          status === 'rejected'
            ? 'bg-error-bg border-error-border'
            : 'bg-warning-bg border-warning-border'
        }`}
      >
        <div className="flex items-start gap-3">
          {status === 'rejected' ? (
            <AlertCircle className="w-5 h-5 text-error shrink-0 mt-0.5" />
          ) : (
            <Clock className="w-5 h-5 text-warning shrink-0 mt-0.5" />
          )}
          <div>
            <h3
              className={`font-bold text-base font-heading ${
                status === 'rejected' ? 'text-error-text' : 'text-warning-text'
              }`}
            >
              {status === 'rejected' ? 'Registration Rejected' : 'Registration Pending Verification'}
            </h3>
            <p
              className={`text-xs sm:text-sm mt-0.5 ${
                status === 'rejected' ? 'text-error-text/90' : 'text-warning-text/90'
              }`}
            >
              {status === 'rejected'
                ? 'Your registration was rejected. Please review the comments and re-submit.'
                : 'Your payment receipt is being reviewed by the admin. You will be notified once verified.'}
            </p>
          </div>
        </div>
      </div>

      {status === 'rejected' && rejectionComments && (
        <div className="px-6 py-4 bg-error-bg/50 border-b border-error-border">
          <p className="text-xs font-bold uppercase tracking-wider text-error-text mb-1">Admin Comments</p>
          <p className="text-sm text-error-text bg-white p-3 rounded-xl border border-error-border">
            {rejectionComments}
          </p>
        </div>
      )}

      <div className="p-6">
        <h4 className="font-bold text-sm text-navy-900 mb-4 flex items-center gap-2 font-heading">
          <CreditCard className="w-4 h-4 text-accent" />
          Membership Fee Structure
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 bg-light-bg rounded-xl border border-light-border">
            <p className="text-xs font-semibold text-light-text-muted">One-time Registration</p>
            <p className="text-2xl font-extrabold text-navy-900 mt-1 tabular-nums">₹100</p>
          </div>
          <div className="p-4 bg-light-bg rounded-xl border border-light-border">
            <p className="text-xs font-semibold text-light-text-muted">Yearly Subscription</p>
            <p className="text-2xl font-extrabold text-navy-900 mt-1 tabular-nums">₹600</p>
          </div>
          <div className="p-4 bg-gold-soft rounded-xl border border-gold/40">
            <p className="text-xs font-bold text-gold-dark">Total (First Year)</p>
            <p className="text-2xl font-extrabold text-navy-900 mt-1 tabular-nums">₹700</p>
          </div>
        </div>

        <div className="mt-6">
          <h5 className="text-xs font-bold uppercase tracking-wider text-light-text-muted mb-3">
            Benefits after verification
          </h5>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {[
              'Official Alumni ID Card (Digital)',
              'Access to Alumni Directory',
              'Event Registration & Sponsorship',
              'Networking with fellow alumni',
              'Profile visibility in the directory',
            ].map((benefit) => (
              <li key={benefit} className="flex items-center gap-2 text-sm text-light-text-secondary">
                <CheckCircle className="w-4 h-4 text-success flex-shrink-0" />
                {benefit}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

export default PaymentInfoCard;
