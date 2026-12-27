import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, ShieldCheck, Heart } from 'lucide-react';
import Hero from './Hero';
import About from './About';
import OrganizationChart from './OrganizationChart';
import Gallery from './Gallery';
import { supabase } from '../../lib/supabaseClient';
import EventAnnouncement from '../events/EventAnnouncement';
import DonationPopup from '../events/DonationPopup';
import { useAlumniMeet } from '../../lib/alumniMeet';
import ConfirmationModal from '../ConfirmationModal';

interface HomePageProps {
  onLoginClick: () => void;
  onViewGallery?: () => void;
  onViewAbout?: () => void;
  userId?: string;
  onEventRegister: () => void;
}

const HomePage: React.FC<HomePageProps> = ({
  onLoginClick,
  onViewGallery,
  onViewAbout,
  userId,
  onEventRegister,
}) => {
  const { event, registration } = useAlumniMeet(userId);
  const [isDonationOpen, setIsDonationOpen] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);
  const [showAlreadyRegisteredModal, setShowAlreadyRegisteredModal] = useState(false);

  useEffect(() => {
    if (!userId) return;

    const checkStatus = async () => {
      const { data: regData } = await supabase
        .from('event_registrations')
        .select('status')
        .eq('user_id', userId)
        .eq('event_id', 'alumni-meet-2026')
        .maybeSingle();

      setIsRegistered(!!regData);
    };

    checkStatus();
  }, [userId]);

  const handleHeroAction = () => {
    if (userId && isRegistered) {
      setShowAlreadyRegisteredModal(true);
    } else {
      onLoginClick();
    }
  };

  return (
    <div className="font-sans text-light-text-primary bg-light-bg">
      {/* Full-bleed Institutional Hero */}
      <Hero onJoinClick={handleHeroAction} onLearnMoreClick={onViewAbout} />

      {/* Featured Upcoming Event Banner */}
      {event && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-12 pb-2 bg-white">
          <EventAnnouncement
            event={event}
            registration={registration}
            onRegister={onEventRegister}
            onDonate={() => setIsDonationOpen(true)}
          />
        </div>
      )}
      {event && (
        <DonationPopup
          event={event}
          page="home"
          open={isDonationOpen}
          onOpenChange={setIsDonationOpen}
        />
      )}

      {/* Why Join DTEAA? */}
      <About onViewAbout={onViewAbout} />

      {/* Executive Committee */}
      <OrganizationChart />

      {/* Memories & Moments */}
      <Gallery onViewGallery={onViewGallery} />

      {/* Membership Call-to-Action Band */}
      <section className="py-16 sm:py-20 bg-white border-t border-light-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.55 }}
            className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-navy-950 p-8 sm:p-12 lg:p-16 text-white shadow-navy border border-navy-700/60"
          >
            <div className="absolute inset-0 bg-grid-subtle opacity-30 pointer-events-none" aria-hidden="true" />
            <div
              className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-gold/18 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
              <div className="max-w-2xl">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gold/15 border border-gold/40 text-gold-light text-xs font-bold uppercase tracking-[0.12em] mb-4">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Official Alumni Membership
                </span>
                <h2 className="text-3xl sm:text-4xl font-extrabold font-heading tracking-tight text-white">
                  Be Part of Our Legacy
                </h2>
                <p className="mt-3 text-slate-200/90 text-base sm:text-lg leading-relaxed">
                  Register for your verified DTEAA membership to unlock your Digital Alumni ID Card, access the global
                  directory, and stay connected with upcoming reunions.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 w-full lg:w-auto shrink-0">
                <button
                  type="button"
                  onClick={handleHeroAction}
                  className="inline-flex items-center justify-center gap-2 px-7 py-4 rounded-xl bg-gold-light text-navy-950 font-bold text-base shadow-gold hover:bg-gold active:scale-[0.98] transition-all"
                >
                  <span>Register / Sign In</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <a
                  href="/sponsor-us"
                  className="inline-flex items-center justify-center gap-2 px-6 py-4 rounded-xl bg-white/10 border border-white/25 text-white font-semibold text-base hover:bg-white/18 active:scale-[0.98] transition-all"
                >
                  <Heart className="w-4 h-4 text-gold-light" aria-hidden="true" />
                  <span>Sponsor an Event</span>
                </a>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <ConfirmationModal
        isOpen={showAlreadyRegisteredModal}
        title="Already Registered"
        message="You have already registered for the Alumni Meet 2026. Please visit your dashboard for more details."
        confirmText="Go to Dashboard"
        cancelText="Close"
        onConfirm={() => {
          setShowAlreadyRegisteredModal(false);
          onLoginClick();
        }}
        onCancel={() => setShowAlreadyRegisteredModal(false)}
      />
    </div>
  );
};

export default HomePage;
