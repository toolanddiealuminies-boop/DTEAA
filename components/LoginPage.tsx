import React from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Award, Users, Calendar, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { EASE_PREMIUM } from './ui/MotionPrimitives';

const GoogleIcon = () => (
  <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
    <path
      fill="#FFC107"
      d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039L38.802 8.94C34.353 4.909 29.493 2.5 24 2.5C11.986 2.5 2.5 11.986 2.5 24s9.486 21.5 21.5 21.5S45.5 36.014 45.5 24c0-1.545-.138-3.056-.389-4.522z"
    />
    <path
      fill="#FF3D00"
      d="M6.306 14.691c-1.831 3.14-2.806 6.748-2.806 10.618s.975 7.478 2.806 10.618C3.181 32.748 1.5 28.616 1.5 24s1.681-8.748 4.806-11.309z"
    />
    <path
      fill="#4CAF50"
      d="M24 45.5c5.493 0 10.353-2.409 14.802-6.39l-4.84-4.84C30.68 36.154 27.461 38 24 38c-5.223 0-9.649-3.343-11.303-7.918l-4.99 4.99C11.353 41.091 17.253 45.5 24 45.5z"
    />
    <path
      fill="#1976D2"
      d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.14-4.082 5.571l4.819 4.819C42.022 34.572 45.5 29.559 45.5 24c0-1.545-.138-3.056-.389-4.522z"
    />
  </svg>
);

interface LoginPageProps {
  onBack?: () => void;
}

const LoginPage: React.FC<LoginPageProps> = ({ onBack }) => {
  const handleGoogleLogin = async () => {
    try {
      const redirectTo = (import.meta.env.VITE_SITE_URL || window.location.origin).trim();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
        },
      });
      if (error) {
        console.error('Error logging in with Google:', error);
        alert('Failed to sign in. Please check the console for details.');
      }
    } catch (err) {
      console.error('Error logging in with Google:', err);
      alert('Failed to sign in. Please check your internet connection and Supabase configuration.');
    }
  };

  const benefits = [
    { icon: Award, title: 'Official Digital Alumni ID Card', text: 'Verified digital credential with instant PNG download.' },
    { icon: Users, title: 'Global Alumni Directory', text: 'Reconnect with batchmates across industries and regions.' },
    { icon: Calendar, title: 'Annual Reunions & Networking', text: 'Seamless RSVP for Alumni Meet 2027 and chapter events.' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: EASE_PREMIUM }}
      className="max-w-5xl mx-auto my-6 sm:my-10"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden bg-white border border-light-border shadow-card-hover">
        {/* Left Institutional Navy Panel */}
        <div className="lg:col-span-6 relative bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white p-8 sm:p-10 lg:p-12 flex flex-col justify-between overflow-hidden">
          <div className="absolute inset-0 bg-grid-subtle opacity-25 pointer-events-none" aria-hidden="true" />
          <div
            className="pointer-events-none absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-gold/15 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative">
            <div className="flex items-center gap-3.5 mb-8">
              <img
                src="/dteaa_logo_light.png"
                alt="DTEAA Logo"
                className="w-14 h-14 rounded-full object-cover ring-2 ring-gold/60 bg-white p-0.5"
              />
              <div>
                <p className="text-lg font-extrabold font-heading tracking-tight leading-none">DTEAA</p>
                <p className="text-[11px] text-gold-light font-semibold tracking-wider uppercase mt-1">
                  SRG/DINDUGUL/56/2025
                </p>
              </div>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold font-heading leading-tight">
              Dindigul Tool Engineering Alumni Association
            </h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Your lifelong gateway to classmates, mentors, official membership credentials, and signature reunions.
            </p>
          </div>

          <div className="relative mt-8 space-y-4">
            {benefits.map((b) => (
              <div key={b.title} className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-gold/15 border border-gold/30 flex items-center justify-center text-gold-light shrink-0 mt-0.5">
                  <b.icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-bold text-white leading-snug">{b.title}</p>
                  <p className="text-xs text-slate-300/90 mt-0.5">{b.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Sign-In Card */}
        <div className="lg:col-span-6 p-8 sm:p-10 lg:p-12 flex flex-col justify-center bg-white">
          <div className="max-w-sm mx-auto w-full text-center lg:text-left">
            <span className="inline-block px-3 py-1 rounded-full bg-gold-soft border border-gold/30 text-gold-dark text-xs font-bold uppercase tracking-[0.12em] mb-4">
              Member Portal
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-navy-900 font-heading">
              Welcome Back
            </h2>
            <p className="mt-2.5 text-sm sm:text-[15px] text-light-text-secondary leading-relaxed">
              Sign in with your Google account to access your alumni dashboard, directory, Digital ID card, and event
              registrations.
            </p>

            <div className="mt-8 space-y-4">
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3.5 bg-white border-2 border-light-border rounded-xl shadow-sm text-sm sm:text-base font-semibold text-navy-900 hover:bg-light-bg hover:border-navy-900/35 hover:shadow-md active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-accent transition-all duration-200"
              >
                <GoogleIcon />
                <span>Sign in with Google</span>
              </button>

              <div className="flex items-start gap-2.5 rounded-xl bg-light-surface border border-light-border p-3.5 text-left">
                <ShieldCheck className="w-4 h-4 text-accent shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-xs text-light-text-secondary leading-relaxed">
                  New alumni can sign in with Google to start the membership registration process immediately.
                </p>
              </div>
            </div>

            {onBack && (
              <div className="mt-8 pt-6 border-t border-light-border text-center lg:text-left">
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-light-text-secondary hover:text-navy-900 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  <span>Back to Home</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default LoginPage;
