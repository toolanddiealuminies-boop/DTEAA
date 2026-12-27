import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { supabase } from '../lib/supabaseClient';
import { Upload, Check, Loader2, Copy, Heart, X, ArrowLeft, ArrowRight, ShieldCheck, Building2, Smartphone } from 'lucide-react';
import Footer from './home/Footer';
import { EASE_PREMIUM } from './ui/MotionPrimitives';

const GuestSponsorPage: React.FC = () => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [amount, setAmount] = useState<number>(5000);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);

  const [step, setStep] = useState(1); // 1: Details, 2: Payment, 3: Success
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [successId, setSuccessId] = useState('');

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!fullName || !email || !phone || !amount) {
      setError('Please fill in all required fields.');
      return;
    }

    if (!receiptFile) {
      setError('Please upload the payment receipt.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const fileExt = receiptFile.name.split('.').pop();
      const fileName = `guest_${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from('receipts').upload(fileName, receiptFile);

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from('receipts').getPublicUrl(fileName);
      const receiptUrl = urlData.publicUrl;

      const { data, error: insertError } = await supabase.rpc('submit_guest_sponsorship', {
        p_full_name: fullName,
        p_email: email,
        p_phone: phone,
        p_organization: organization || null,
        p_amount: amount,
        p_payment_receipt: receiptUrl,
      });

      if (insertError) throw insertError;

      setSuccessId(data);
      setStep(3);
    } catch (err: any) {
      console.error('Sponsorship failed:', err);
      setError(err.message || 'Failed to submit. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const steps = ['Sponsor Details', 'Payment & Receipt', 'Confirmation'];

  return (
    <div className="min-h-screen bg-light-bg flex flex-col font-sans text-light-text-primary">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-light-border shadow-sm">
        <div className="h-[2px] w-full bg-gradient-to-r from-navy-900 via-gold to-navy-900" aria-hidden="true" />
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-[72px] flex items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-3">
            <img
              src="/dteaa_logo_light.png"
              alt="DTEAA Logo"
              className="h-10 w-10 rounded-full object-cover ring-2 ring-gold/40"
            />
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-navy-900 font-heading leading-tight">
                DTEAA Sponsorship
              </h1>
              <p className="text-[11px] text-gold-dark font-bold tracking-wider uppercase">
                Support Our Alumni Meet
              </p>
            </div>
          </a>
          <a
            href="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-light-border text-sm font-semibold text-light-text-secondary hover:text-navy-900 hover:bg-light-surface transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Home</span>
          </a>
        </div>
      </header>

      <main className="flex-grow px-4 sm:px-6 py-8 sm:py-12">
        <div className="max-w-2xl mx-auto space-y-6">
          {/* Step Indicator */}
          <div className="flex items-center justify-between bg-white border border-light-border rounded-2xl px-4 sm:px-6 py-4 shadow-card">
            {steps.map((label, idx) => {
              const num = idx + 1;
              const active = step === num;
              const done = step > num;
              return (
                <React.Fragment key={label}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-all ${
                        done
                          ? 'bg-success text-white'
                          : active
                            ? 'bg-navy-900 text-gold-light ring-4 ring-gold/25'
                            : 'bg-light-surface text-light-text-muted border border-light-border'
                      }`}
                    >
                      {done ? <Check className="w-4 h-4" /> : num}
                    </span>
                    <span
                      className={`hidden sm:inline text-xs font-bold truncate ${
                        active ? 'text-navy-900' : done ? 'text-success-text' : 'text-light-text-muted'
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                  {idx < steps.length - 1 && (
                    <div className={`flex-1 h-0.5 mx-3 rounded-full ${done ? 'bg-success' : 'bg-light-border'}`} />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <motion.div
            key={step}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: EASE_PREMIUM }}
            className="bg-white rounded-3xl shadow-card-hover border border-light-border overflow-hidden"
          >
            {step === 1 && (
              <div>
                <div className="bg-gradient-to-br from-navy-900 to-navy-800 text-white px-6 sm:px-8 py-6 border-b border-gold/40">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-gold-light mb-1.5">
                    <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                    Partner With Us
                  </span>
                  <h2 className="text-2xl font-extrabold font-heading">Support Our Event</h2>
                  <p className="text-sm text-slate-200/90 mt-1">
                    Thank you for your interest in sponsoring the Alumni Meet 2026. Please provide your details below.
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setStep(2);
                  }}
                  className="p-6 sm:p-8 space-y-6"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-sm font-semibold text-navy-900 mb-1.5">
                        Full Name <span className="text-error">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-light-bg border border-light-border text-sm focus:bg-white focus:ring-2 focus:ring-accent focus:border-transparent outline-none transition-all"
                        placeholder="Enter your name"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-navy-900 mb-1.5">
                        Organization <span className="text-xs font-normal text-light-text-muted">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-light-bg border border-light-border text-sm focus:bg-white focus:ring-2 focus:ring-accent focus:border-transparent outline-none transition-all"
                        placeholder="Company name"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-sm font-semibold text-navy-900 mb-1.5">
                        Email Address <span className="text-error">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-light-bg border border-light-border text-sm focus:bg-white focus:ring-2 focus:ring-accent focus:border-transparent outline-none transition-all"
                        placeholder="john@example.com"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-navy-900 mb-1.5">
                        Phone Number <span className="text-error">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-light-bg border border-light-border text-sm focus:bg-white focus:ring-2 focus:ring-accent focus:border-transparent outline-none transition-all"
                        placeholder="+91 98765 43210"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-navy-900 mb-1.5">
                      Sponsorship Amount (₹) <span className="text-error">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-navy-900 font-bold">₹</span>
                      <input
                        type="number"
                        required
                        min="100"
                        step="100"
                        value={amount}
                        onChange={(e) => setAmount(Number(e.target.value))}
                        className="w-full pl-9 pr-4 py-3 rounded-xl bg-light-bg border border-light-border focus:bg-white focus:ring-2 focus:ring-accent focus:border-transparent outline-none font-bold text-lg text-navy-900 tabular-nums transition-all"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {[5000, 10000, 25000, 50000, 100000].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setAmount(val)}
                          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all tabular-nums border ${
                            amount === val
                              ? 'bg-navy-900 text-gold-light border-navy-900 shadow-sm'
                              : 'bg-light-bg text-light-text-secondary border-light-border hover:border-navy-900/30 hover:text-navy-900'
                          }`}
                        >
                          ₹{val.toLocaleString('en-IN')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-3.5 rounded-xl bg-navy-900 text-white font-bold text-base shadow-sm hover:bg-navy-800 hover:shadow-navy active:scale-[0.99] transition-all flex items-center justify-center gap-2 group"
                  >
                    <span>Proceed to Payment</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </form>
              </div>
            )}

            {step === 2 && (
              <div className="p-6 sm:p-8 space-y-6">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-light-text-secondary flex items-center gap-1.5 text-sm font-semibold hover:text-navy-900 transition-colors"
                >
                  <ArrowLeft size={16} /> Back to Details
                </button>

                <div>
                  <h2 className="text-2xl font-extrabold text-navy-900 font-heading">Complete Payment</h2>
                  <p className="text-sm text-light-text-secondary mt-1">
                    Transfer your contribution using UPI or bank transfer, then upload your receipt.
                  </p>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-navy-900 to-navy-800 text-white p-6 text-center border border-navy-700">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold-light mb-1">
                    Total Sponsorship Amount
                  </p>
                  <div className="text-4xl font-extrabold font-heading tabular-nums">
                    ₹{amount.toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* UPI */}
                  <div className="p-5 border border-light-border rounded-2xl bg-light-bg space-y-3">
                    <h4 className="font-bold text-sm text-navy-900 flex items-center gap-2">
                      <span className="w-8 h-8 rounded-lg bg-gold-soft border border-gold/30 flex items-center justify-center text-gold-dark">
                        <Smartphone className="w-4 h-4" />
                      </span>
                      UPI Payment
                    </h4>
                    <div className="flex items-center gap-2 bg-white border border-light-border rounded-xl p-2">
                      <p className="flex-grow font-mono text-xs sm:text-sm font-semibold select-all text-navy-900 truncate pl-1">
                        334703265956342@cnrb
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopy('334703265956342@cnrb')}
                        className="p-2 bg-light-bg border border-light-border rounded-lg text-navy-700 hover:text-accent hover:border-accent transition-colors"
                        title="Copy UPI ID"
                      >
                        {copied === '334703265956342@cnrb' ? <Check size={15} className="text-success" /> : <Copy size={15} />}
                      </button>
                    </div>
                    <div className="text-center pt-1">
                      <p className="text-xs text-light-text-muted mb-2">Scan QR Code to Pay</p>
                      <img
                        src="/bank_details/QR_code.JPG"
                        alt="Payment QR Code"
                        className="w-36 h-auto mx-auto border border-light-border rounded-xl bg-white p-1.5 shadow-sm"
                      />
                    </div>
                  </div>

                  {/* Bank Transfer */}
                  <div className="p-5 border border-light-border rounded-2xl bg-light-bg space-y-3">
                    <h4 className="font-bold text-sm text-navy-900 flex items-center gap-2">
                      <span className="w-8 h-8 rounded-lg bg-accent-soft border border-accent/20 flex items-center justify-center text-accent">
                        <Building2 className="w-4 h-4" />
                      </span>
                      Bank Transfer
                    </h4>
                    <div className="bg-white rounded-xl border border-light-border divide-y divide-light-border/70 px-3.5 text-xs">
                      <div className="flex justify-between py-2.5 gap-2">
                        <span className="text-light-text-muted">Account Name</span>
                        <span className="font-bold text-navy-900 text-right">DTEA Association</span>
                      </div>
                      <div className="flex justify-between py-2.5 gap-2 items-center">
                        <span className="text-light-text-muted">Account No</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-navy-900 font-mono select-all">120036956342</span>
                          <button
                            type="button"
                            onClick={() => handleCopy('120036956342')}
                            className="text-light-text-muted hover:text-accent"
                            title="Copy Account Number"
                          >
                            {copied === '120036956342' ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                          </button>
                        </div>
                      </div>
                      <div className="flex justify-between py-2.5 gap-2 items-center">
                        <span className="text-light-text-muted">IFSC Code</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-navy-900 font-mono select-all">CNRB0001459</span>
                          <button
                            type="button"
                            onClick={() => handleCopy('CNRB0001459')}
                            className="text-light-text-muted hover:text-accent"
                            title="Copy IFSC Code"
                          >
                            {copied === 'CNRB0001459' ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                          </button>
                        </div>
                      </div>
                      <div className="flex justify-between py-2.5 gap-2">
                        <span className="text-light-text-muted">Bank</span>
                        <span className="font-bold text-navy-900">Canara Bank</span>
                      </div>
                      <div className="flex justify-between py-2.5 gap-2">
                        <span className="text-light-text-muted">Branch</span>
                        <span className="font-bold text-navy-900">Nagal Nagar</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Receipt Upload */}
                <div>
                  <h3 className="font-bold text-sm text-navy-900 mb-2">
                    Upload Payment Receipt <span className="text-error">*</span>
                  </h3>
                  <div
                    className={`relative border-2 border-dashed rounded-2xl p-6 text-center transition-all cursor-pointer ${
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
                        <img src={receiptPreview} alt="Receipt Preview" className="h-44 mx-auto object-contain rounded-xl shadow-sm bg-white p-1" />
                        <div className="mt-3 text-sm text-success-text font-bold flex items-center justify-center gap-1.5">
                          <Check size={16} /> Receipt Selected
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            setReceiptFile(null);
                            setReceiptPreview(null);
                          }}
                          className="absolute -top-2 -right-2 bg-white rounded-full p-1.5 shadow-md border border-light-border hover:bg-error-bg hover:text-error z-20"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2 py-2">
                        <div className="w-12 h-12 bg-accent-soft text-accent rounded-xl flex items-center justify-center mx-auto">
                          <Upload size={22} />
                        </div>
                        <p className="text-sm font-semibold text-navy-900">Click or drag to upload receipt</p>
                        <p className="text-xs text-light-text-muted">JPG or PNG (Max 5MB)</p>
                      </div>
                    )}
                  </div>
                </div>

                {error && (
                  <div role="alert" className="p-3.5 rounded-xl bg-error-bg text-error-text text-sm border border-error-border flex items-center gap-2">
                    <X size={16} className="shrink-0" /> {error}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={loading || !receiptFile}
                  className="w-full py-3.5 rounded-xl bg-navy-900 text-white font-bold text-base shadow-sm hover:bg-navy-800 hover:shadow-navy transition-all disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center gap-2.5"
                >
                  {loading && <Loader2 className="w-5 h-5 animate-spin" />}
                  {loading ? 'Submitting...' : 'Submit Sponsorship'}
                </button>
              </div>
            )}

            {step === 3 && (
              <div className="p-8 sm:p-12 text-center">
                <div className="w-20 h-20 bg-success-bg border border-success-border text-success rounded-full flex items-center justify-center mx-auto mb-5">
                  <Heart size={36} fill="currentColor" />
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gold-soft border border-gold/30 text-gold-dark text-xs font-bold uppercase tracking-wider mb-3">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Submitted Successfully
                </span>
                <h2 className="text-3xl font-extrabold text-navy-900 font-heading mb-3">Thank You!</h2>
                <p className="text-sm sm:text-base text-light-text-secondary mb-7 max-w-md mx-auto leading-relaxed">
                  You are making a meaningful difference! We have received your sponsorship details for admin review.
                </p>

                <div className="bg-light-bg border border-light-border rounded-2xl p-5 max-w-sm mx-auto mb-8 text-left space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-light-text-muted">Amount</span>
                    <span className="font-bold text-navy-900 tabular-nums">₹{amount.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-sm gap-4">
                    <span className="text-light-text-muted">Reference ID</span>
                    <span className="font-mono font-semibold text-navy-900 truncate" title={successId}>
                      {successId.slice(0, 8)}...
                    </span>
                  </div>
                  <div className="border-t border-light-border pt-3 text-xs text-light-text-secondary text-center">
                    A confirmation email will be sent to <strong className="text-navy-900">{email}</strong> once approved.
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="px-6 py-3 rounded-xl bg-navy-900 text-white font-semibold text-sm hover:bg-navy-800 transition-colors"
                  >
                    Submit Another Sponsorship
                  </button>
                  <a
                    href="/"
                    className="px-6 py-3 rounded-xl border border-light-border text-navy-900 font-semibold text-sm hover:bg-light-surface transition-colors"
                  >
                    Back to Home
                  </a>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default GuestSponsorPage;
