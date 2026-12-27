import React, { useState } from 'react';
import {
  Copy,
  Check,
  Clock,
  CreditCard,
  CheckCircle,
  LogOut,
  Home,
  Upload,
  Loader2,
  X,
  AlertTriangle,
  Smartphone,
  Building2,
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import type { UserData } from '../types';
import Footer from './home/Footer';

interface PendingPaymentPageProps {
  userData: UserData;
  onLogout: () => void;
  onHomeClick?: () => void;
}

const PendingPaymentPage: React.FC<PendingPaymentPageProps> = ({ userData, onLogout, onHomeClick }) => {
  const [copied, setCopied] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(''), 2000);
  };

  const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setError('File size too large. Max 5MB.');
        return;
      }
      setReceiptFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setReceiptPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
      setError('');
    }
  };

  const handleUploadReceipt = async () => {
    if (!receiptFile) return;
    setUploading(true);
    setError('');

    try {
      const fileExt = receiptFile.name.split('.').pop();
      const fileName = `${userData.id}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage.from('receipts').upload(fileName, receiptFile);
      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from('receipts').getPublicUrl(fileName);
      const publicUrl = urlData?.publicUrl || '';

      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          payment_receipt: publicUrl,
          status: 'pending',
          rejection_comments: null,
        })
        .eq('id', userData.id);

      if (updateError) throw updateError;

      setUploadSuccess(true);
      setReceiptFile(null);
      setReceiptPreview(null);
    } catch (err: any) {
      console.error('Receipt upload failed:', err);
      setError(err.message || 'Failed to upload receipt. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const hasExistingReceipt =
    !!userData.paymentReceipt &&
    userData.paymentReceipt !== 'ALUMNI_MEET_REGISTRATION' &&
    userData.status !== 'pending' &&
    userData.status !== 'rejected';

  return (
    <div className="flex flex-col min-h-screen bg-light-bg text-light-text-primary">
      {/* Header */}
      <header className="bg-white/95 backdrop-blur-md border-b border-light-border sticky top-0 z-30 shadow-sm">
        <div className="h-[2px] w-full bg-gradient-to-r from-navy-900 via-gold to-navy-900" aria-hidden="true" />
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-[72px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/dteaa_logo_light.png"
              alt="DTEAA Logo"
              className="h-10 w-10 rounded-full object-cover ring-2 ring-gold/40 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-navy-900 font-heading leading-tight truncate">
                DTEAA Alumni Portal
              </h1>
              <p className="text-[11px] text-gold-dark font-bold tracking-wider uppercase truncate">
                Payment &amp; Verification
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {onHomeClick && (
              <button
                type="button"
                onClick={onHomeClick}
                className="flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-light-text-secondary hover:text-navy-900 hover:bg-light-surface rounded-xl border border-light-border transition-colors"
              >
                <Home size={16} />
                <span className="hidden sm:inline">Home</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-error-text bg-error-bg border border-error-border hover:bg-red-100 rounded-xl transition-colors"
            >
              <LogOut size={16} />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-grow px-4 sm:px-6 py-8 sm:py-10">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* Rejection Banner */}
          {userData.status === 'rejected' && (
            <div className="bg-error-bg border border-error-border rounded-2xl p-6 shadow-card">
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-xl bg-white border border-error-border flex items-center justify-center flex-shrink-0">
                  <AlertTriangle className="w-5 h-5 text-error" />
                </div>
                <div className="flex-1">
                  <h2 className="text-lg sm:text-xl font-bold text-error-text font-heading mb-1">
                    Registration Rejected
                  </h2>
                  <p className="text-error-text/90 text-sm">
                    Hi <strong>{userData.personal.firstName || 'User'}</strong>, your previous registration was rejected
                    for the following reason:
                  </p>
                  {userData.rejectionComments && (
                    <div className="mt-3 p-3.5 bg-white border border-error-border rounded-xl">
                      <p className="text-error-text text-sm font-medium italic">"{userData.rejectionComments}"</p>
                    </div>
                  )}
                  <p className="text-error-text text-sm mt-3 font-semibold">
                    Please address the issue and upload a new payment receipt below.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Pending Banner */}
          {userData.status !== 'rejected' && (
            <div className="bg-warning-bg border border-warning-border rounded-2xl p-6 shadow-card">
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-xl bg-white border border-warning-border flex items-center justify-center flex-shrink-0">
                  <Clock className="w-5 h-5 text-warning" />
                </div>
                <div className="flex-1">
                  <h2 className="text-lg sm:text-xl font-bold text-warning-text font-heading mb-1">
                    Registration Pending Verification
                  </h2>
                  <p className="text-warning-text/90 text-sm leading-relaxed">
                    Hi <strong>{userData.personal.firstName || 'User'}</strong>,
                    {hasExistingReceipt
                      ? ' your payment receipt has been submitted and is being reviewed by the admin. You will be notified once verified.'
                      : ' please complete your payment using the details below and upload the receipt to proceed.'}
                  </p>
                  {userData.alumniId && (
                    <div className="inline-flex items-center gap-2 mt-3 px-3 py-1 rounded-full bg-white border border-warning-border text-xs font-semibold text-navy-900">
                      <span>Alumni ID:</span>
                      <span className="font-mono font-bold text-gold-dark">{userData.alumniId}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Fee Structure */}
          <div className="bg-white rounded-2xl shadow-card border border-light-border overflow-hidden">
            <div className="px-6 py-4 bg-gradient-to-r from-navy-900 to-navy-800 border-b border-gold/40">
              <h3 className="font-bold text-white text-base sm:text-lg font-heading flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-gold-light" />
                Membership Fee Structure
              </h3>
            </div>
            <div className="p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between p-4 bg-light-bg rounded-xl border border-light-border">
                <div>
                  <p className="font-semibold text-sm text-navy-900">One-time Registration Fee</p>
                  <p className="text-xs text-light-text-muted">Paid once at the time of registration</p>
                </div>
                <span className="text-xl font-bold text-navy-900 tabular-nums">₹100</span>
              </div>
              <div className="flex items-center justify-between p-4 bg-light-bg rounded-xl border border-light-border">
                <div>
                  <p className="font-semibold text-sm text-navy-900">Yearly Subscription</p>
                  <p className="text-xs text-light-text-muted">Annual membership renewal fee</p>
                </div>
                <span className="text-xl font-bold text-navy-900 tabular-nums">₹600</span>
              </div>
              <div className="flex items-center justify-between p-4 bg-gold-soft rounded-xl border border-gold/40">
                <div>
                  <p className="font-bold text-sm text-navy-900">Total (First Year)</p>
                  <p className="text-xs text-gold-dark font-medium">Registration + First year subscription</p>
                </div>
                <span className="text-2xl font-extrabold text-navy-900 tabular-nums">₹700</span>
              </div>
            </div>
          </div>

          {/* Payment Methods */}
          <div className="bg-white rounded-2xl shadow-card border border-light-border overflow-hidden">
            <div className="px-6 py-4 bg-gradient-to-r from-navy-900 to-navy-800 border-b border-gold/40">
              <h3 className="font-bold text-white text-base sm:text-lg font-heading">Payment Details</h3>
              <p className="text-slate-300 text-xs sm:text-sm">Use any of the methods below to make your payment</p>
            </div>
            <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* UPI */}
              <div className="p-5 border border-light-border rounded-2xl bg-light-bg flex flex-col justify-between gap-4">
                <h4 className="font-bold text-sm text-navy-900 flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-gold-soft border border-gold/30 flex items-center justify-center text-gold-dark">
                    <Smartphone className="w-4 h-4" />
                  </span>
                  UPI Payment
                </h4>
                <div className="text-center">
                  <p className="text-xs font-medium text-light-text-muted mb-2.5">Scan with any UPI App</p>
                  <img
                    src="/bank_details/QR_code.JPG"
                    alt="Payment QR Code"
                    className="w-44 h-auto mx-auto border border-light-border rounded-xl bg-white p-1.5 shadow-sm"
                  />
                </div>
                <div>
                  <p className="font-mono text-sm font-semibold bg-white px-3 py-2.5 rounded-xl border border-light-border text-navy-900 break-all text-center select-all">
                    334703265956342@cnrb
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCopy('334703265956342@cnrb')}
                    className={`mt-2 w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                      copied === '334703265956342@cnrb'
                        ? 'bg-success-bg border-success-border text-success-text'
                        : 'bg-white border-light-border text-navy-900 hover:border-accent hover:text-accent'
                    }`}
                  >
                    {copied === '334703265956342@cnrb' ? (
                      <>
                        <Check size={14} /> Copied!
                      </>
                    ) : (
                      <>
                        <Copy size={14} /> Copy UPI ID
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Bank Transfer */}
              <div className="p-5 border border-light-border rounded-2xl bg-light-bg space-y-4">
                <h4 className="font-bold text-sm text-navy-900 flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-accent-soft border border-accent/20 flex items-center justify-center text-accent">
                    <Building2 className="w-4 h-4" />
                  </span>
                  Bank Transfer
                </h4>
                <div className="bg-white px-4 rounded-xl border border-light-border divide-y divide-light-border/70 text-sm">
                  <div className="flex justify-between py-3 gap-2">
                    <span className="text-light-text-muted text-xs">Account Name</span>
                    <span className="font-bold text-navy-900 text-right">DTEA Association</span>
                  </div>
                  <div className="flex justify-between py-3 gap-2 items-center">
                    <span className="text-light-text-muted text-xs">Account No</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-navy-900 font-mono select-all">120036956342</span>
                      <button
                        type="button"
                        onClick={() => handleCopy('120036956342')}
                        className="text-light-text-muted hover:text-accent"
                        title="Copy Account Number"
                      >
                        {copied === '120036956342' ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                      </button>
                    </div>
                  </div>
                  <div className="flex justify-between py-3 gap-2 items-center">
                    <span className="text-light-text-muted text-xs">IFSC Code</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-navy-900 font-mono select-all">CNRB0001459</span>
                      <button
                        type="button"
                        onClick={() => handleCopy('CNRB0001459')}
                        className="text-light-text-muted hover:text-accent"
                        title="Copy IFSC Code"
                      >
                        {copied === 'CNRB0001459' ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                      </button>
                    </div>
                  </div>
                  <div className="flex justify-between py-3 gap-2">
                    <span className="text-light-text-muted text-xs">Bank</span>
                    <span className="font-bold text-navy-900">Canara Bank</span>
                  </div>
                  <div className="flex justify-between py-3 gap-2">
                    <span className="text-light-text-muted text-xs">Branch</span>
                    <span className="font-bold text-navy-900">Nagal Nagar</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Receipt Upload */}
          {!hasExistingReceipt && !uploadSuccess && (
            <div className="bg-white rounded-2xl shadow-card border border-light-border overflow-hidden">
              <div className="px-6 py-4 bg-gradient-to-r from-navy-900 to-navy-800 border-b border-gold/40">
                <h3 className="font-bold text-white text-base sm:text-lg font-heading flex items-center gap-2">
                  <Upload className="w-5 h-5 text-gold-light" />
                  Upload Payment Receipt
                </h3>
                <p className="text-slate-300 text-xs sm:text-sm">
                  After making your payment, upload the screenshot or receipt here
                </p>
              </div>
              <div className="p-5 sm:p-6">
                <div
                  className={`relative border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer ${
                    receiptFile
                      ? 'border-success bg-success-bg/50'
                      : 'border-light-border bg-light-bg hover:border-accent hover:bg-accent-soft/40'
                  }`}
                >
                  <input
                    type="file"
                    accept="image/png, image/jpeg, image/jpg"
                    onChange={handleReceiptUpload}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                  {receiptPreview ? (
                    <div className="relative">
                      <img
                        src={receiptPreview}
                        alt="Receipt Preview"
                        className="h-48 mx-auto object-contain rounded-xl shadow-sm bg-white p-1"
                      />
                      <div className="mt-3 text-sm text-success-text font-bold flex items-center justify-center gap-2">
                        <Check size={16} /> Receipt Selected
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setReceiptFile(null);
                          setReceiptPreview(null);
                        }}
                        className="absolute -top-2 -right-2 bg-white rounded-full p-2 shadow-md border border-light-border hover:bg-error-bg hover:text-error z-20"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="w-14 h-14 bg-accent-soft text-accent rounded-2xl flex items-center justify-center mx-auto">
                        <Upload size={24} />
                      </div>
                      <p className="text-sm font-semibold text-navy-900">Click or drag to upload receipt</p>
                      <p className="text-xs text-light-text-muted">Supported formats: JPG, PNG (Max 5MB)</p>
                    </div>
                  )}
                </div>

                {error && (
                  <div className="mt-4 p-3.5 rounded-xl bg-error-bg text-error-text text-sm border border-error-border flex items-center gap-2">
                    <X size={16} /> {error}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleUploadReceipt}
                  disabled={uploading || !receiptFile}
                  className="mt-5 w-full py-3.5 rounded-xl bg-navy-900 text-white font-bold text-base shadow-sm hover:bg-navy-800 hover:shadow-navy transition-all disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center gap-2.5"
                >
                  {uploading && <Loader2 className="w-5 h-5 animate-spin" />}
                  {uploading ? 'Uploading...' : 'Submit Receipt for Verification'}
                </button>
              </div>
            </div>
          )}

          {/* Success Banner */}
          {(hasExistingReceipt || uploadSuccess) && (
            <div className="bg-success-bg border border-success-border rounded-2xl p-6 shadow-card">
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-xl bg-white border border-success-border flex items-center justify-center flex-shrink-0">
                  <CheckCircle className="w-6 h-6 text-success" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-success-text font-heading mb-1">
                    Receipt Submitted Successfully
                  </h3>
                  <p className="text-success-text/90 text-sm leading-relaxed">
                    Your payment receipt has been submitted. The admin will verify it and you will be notified once
                    approved. Please check back later or wait for a confirmation email.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Benefits */}
          <div className="bg-white rounded-2xl shadow-card border border-light-border p-6">
            <h4 className="font-bold text-sm text-navy-900 font-heading mb-4">Benefits after verification:</h4>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                'Official Alumni ID Card (Digital)',
                'Access to Alumni Directory',
                'Event Registration & Sponsorship',
                'Networking with fellow alumni',
                'Profile visibility in the directory',
              ].map((benefit) => (
                <li key={benefit} className="flex items-center gap-2.5 text-sm text-light-text-secondary">
                  <CheckCircle className="w-4 h-4 text-success flex-shrink-0" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default PendingPaymentPage;
