import React from 'react';
import { motion } from 'framer-motion';
import { Calendar, CheckCircle, Clock, Heart, MapPin, ArrowRight, Sparkles } from 'lucide-react';
import {
  formatDateTime,
  formatEventDate,
  isEventOver,
  isRegistrationOpen,
  type AlumniEvent,
  type AlumniEventRegistration,
} from '../../lib/alumniMeet';

interface EventAnnouncementProps {
  event: AlumniEvent;
  registration: AlumniEventRegistration | null;
  onRegister: () => void;
  onDonate: () => void;
  className?: string;
}

const getStatusMessage = (registration: AlumniEventRegistration): string => {
  if (registration.attendance_status === 'not_attending') {
    return 'You have responded: not attending';
  }
  const total = registration.total_participants;
  return `You're registered: ${total} ${total === 1 ? 'attendee' : 'attendees'}`;
};

/** Event banner shared by the public homepage and the alumni dashboard. */
const EventAnnouncement: React.FC<EventAnnouncementProps> = ({
  event,
  registration,
  onRegister,
  onDonate,
  className = '',
}) => {
  const isOpen = isRegistrationOpen(event);

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.2, 0, 0, 1] }}
      aria-labelledby="event-announcement-title"
      className={`relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-navy-950 text-white shadow-navy border border-navy-700/70 ${className}`}
    >
      {/* Background image or subtle grid */}
      {event.banner_url ? (
        <img
          src={event.banner_url}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-15 mix-blend-luminosity"
        />
      ) : (
        <div className="absolute inset-0 bg-grid-subtle opacity-40 pointer-events-none" aria-hidden="true" />
      )}

      {/* Gold ambient corner accent */}
      <div
        className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-gold/15 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 left-12 w-64 h-64 rounded-full bg-accent/20 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-8 p-6 sm:p-10">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gold/15 border border-gold/40 text-gold-light text-xs font-bold uppercase tracking-[0.12em] mb-4">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Signature Alumni Gathering</span>
          </div>

          <h2
            id="event-announcement-title"
            className="text-3xl sm:text-4xl font-extrabold font-heading tracking-tight text-white mb-3"
          >
            {event.title}
          </h2>

          {event.description && (
            <p className="text-slate-200/90 text-sm sm:text-base leading-relaxed mb-6 whitespace-pre-line max-w-xl">
              {event.description}
            </p>
          )}

          <dl className="flex flex-col sm:flex-row sm:flex-wrap gap-3 text-sm font-semibold">
            <div className="flex items-center gap-2.5 bg-white/10 backdrop-blur-sm border border-white/15 px-4 py-2.5 rounded-xl">
              <dt>
                <Calendar className="w-4 h-4 text-gold-light" aria-hidden="true" />
                <span className="sr-only">Date</span>
              </dt>
              <dd className="text-white">{formatEventDate(event.date)}</dd>
            </div>
            {event.location && (
              <div className="flex items-center gap-2.5 bg-white/10 backdrop-blur-sm border border-white/15 px-4 py-2.5 rounded-xl">
                <dt>
                  <MapPin className="w-4 h-4 text-gold-light" aria-hidden="true" />
                  <span className="sr-only">Venue</span>
                </dt>
                <dd className="text-white">{event.location}</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="w-full lg:w-76 shrink-0 bg-white/5 backdrop-blur-md border border-white/15 rounded-2xl p-5 space-y-3 lg:text-center">
          {registration && (
            <p className="flex lg:justify-center items-center gap-2 text-sm font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 rounded-xl px-3 py-2">
              <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{getStatusMessage(registration)}</span>
            </p>
          )}

          {isOpen || registration ? (
            <button
              type="button"
              onClick={onRegister}
              className="w-full inline-flex items-center justify-center gap-2 bg-gold-light text-navy-950 font-bold text-base py-3.5 px-6 rounded-xl shadow-gold hover:bg-gold active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-4 focus-visible:ring-white"
            >
              <span>{registration ? 'View Registration' : 'Register Now'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <p className="font-semibold text-sm bg-white/10 rounded-xl px-4 py-3 text-slate-200">
              Registration is closed
            </p>
          )}

          {!isEventOver(event) && (
            <button
              type="button"
              onClick={onDonate}
              className="w-full inline-flex items-center justify-center gap-2 border border-white/35 bg-white/5 text-white font-semibold py-2.5 px-6 rounded-xl hover:bg-white/15 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-4 focus-visible:ring-white text-sm"
            >
              <Heart className="w-4 h-4 text-gold-light" aria-hidden="true" />
              <span>Support / Donate</span>
            </button>
          )}

          {isOpen && event.registration_deadline && (
            <p className="flex lg:justify-center items-center gap-1.5 text-xs text-slate-300 pt-1">
              <Clock className="w-3.5 h-3.5 shrink-0 text-gold-light" aria-hidden="true" />
              <span>Respond by {formatDateTime(event.registration_deadline)}</span>
            </p>
          )}
        </div>
      </div>
    </motion.section>
  );
};

export default EventAnnouncement;
