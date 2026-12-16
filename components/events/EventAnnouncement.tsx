import React from 'react';
import { Calendar, CheckCircle, Clock, Heart, MapPin } from 'lucide-react';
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
    <section
      aria-labelledby="event-announcement-title"
      className={`relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#003366] to-[#004080] text-white shadow-xl ${className}`}
    >
      {event.banner_url && (
        <img
          src={event.banner_url}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-20"
        />
      )}
      <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-8 p-6 sm:p-10">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold text-[#FFC833] mb-2">
            Dindigul Tool Engineering Alumni Association (DTEAA)
          </p>
          <h2 id="event-announcement-title" className="text-3xl sm:text-4xl font-bold mb-3">
            {event.title}
          </h2>
          {event.description && (
            <p className="text-blue-100 text-base sm:text-lg mb-6 whitespace-pre-line">{event.description}</p>
          )}
          <dl className="flex flex-col sm:flex-row sm:flex-wrap gap-3 font-semibold">
            <div className="flex items-center gap-2 bg-white/10 px-4 py-3 rounded-lg">
              <dt>
                <Calendar className="w-5 h-5 text-[#FFC833]" aria-hidden="true" />
                <span className="sr-only">Date</span>
              </dt>
              <dd>{formatEventDate(event.date)}</dd>
            </div>
            {event.location && (
              <div className="flex items-center gap-2 bg-white/10 px-4 py-3 rounded-lg">
                <dt>
                  <MapPin className="w-5 h-5 text-[#FFC833]" aria-hidden="true" />
                  <span className="sr-only">Venue</span>
                </dt>
                <dd>{event.location}</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="w-full lg:w-72 shrink-0 space-y-3 lg:text-center">
          {registration && (
            <p className="flex lg:justify-center items-center gap-2 font-semibold">
              <CheckCircle className="w-5 h-5 text-[#FFC833] shrink-0" aria-hidden="true" />
              {getStatusMessage(registration)}
            </p>
          )}
          {isOpen || registration ? (
            <button
              type="button"
              onClick={onRegister}
              className="w-full bg-[#E7A700] text-[#003366] font-bold text-lg py-3 px-6 rounded-lg shadow-lg hover:bg-[#FFC833] transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-white"
            >
              {registration ? 'View Registration' : 'Register Now'}
            </button>
          ) : (
            <p className="font-semibold bg-white/10 rounded-lg px-4 py-3">Registration is closed</p>
          )}
          {!isEventOver(event) && (
            <button
              type="button"
              onClick={onDonate}
              className="w-full flex items-center justify-center gap-2 border-2 border-white/60 font-bold py-2.5 px-6 rounded-lg hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-white"
            >
              <Heart className="w-5 h-5" aria-hidden="true" />
              Donate
            </button>
          )}
          {isOpen && event.registration_deadline && (
            <p className="flex lg:justify-center items-center gap-2 text-sm text-blue-100">
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              Respond by {formatDateTime(event.registration_deadline)}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};

export default EventAnnouncement;
