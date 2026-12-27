import React from 'react';
import { Calendar, MapPin, Sparkles, ArrowRight } from 'lucide-react';

interface EventBannerProps {
  onActionClick?: () => void;
}

const EventBanner: React.FC<EventBannerProps> = ({ onActionClick }) => {
  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-navy-950 text-white py-10 px-6 sm:px-10 mx-4 my-8 shadow-navy border border-navy-700/60">
      <div className="absolute inset-0 bg-grid-subtle opacity-30 pointer-events-none" aria-hidden="true" />
      <div className="relative max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-8">
        <div className="text-center md:text-left">
          <div className="inline-flex items-center gap-1.5 bg-gold/15 border border-gold/40 text-gold-light text-xs font-bold px-3 py-1 rounded-full mb-3 uppercase tracking-[0.12em]">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Upcoming Major Event
          </div>
          <h2 className="text-3xl md:text-4xl font-extrabold font-heading mb-3">Alumni Meet 2026</h2>
          <p className="text-slate-200/90 max-w-xl text-base sm:text-lg mb-6">
            Join us for a day of nostalgia, networking, and celebration. Reconnect with old friends and make new memories.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center md:justify-start gap-3 text-sm font-semibold">
            <div className="flex items-center gap-2 bg-white/10 border border-white/15 px-4 py-2.5 rounded-xl backdrop-blur-sm">
              <Calendar className="w-4 h-4 text-gold-light" aria-hidden="true" />
              <span>January 25, 2026</span>
            </div>
            <div className="flex items-center gap-2 bg-white/10 border border-white/15 px-4 py-2.5 rounded-xl backdrop-blur-sm">
              <MapPin className="w-4 h-4 text-gold-light" aria-hidden="true" />
              <span>Dindigul Tool Engineering Alumni Association</span>
            </div>
          </div>
        </div>

        <div className="bg-white/5 p-6 rounded-2xl border border-white/15 backdrop-blur-md max-w-sm w-full text-center">
          <h3 className="text-xl font-bold font-heading mb-2">Register Today</h3>
          <p className="text-sm text-slate-300 mb-5">Alumni can register specifically for this event.</p>
          <button
            type="button"
            onClick={onActionClick}
            className="w-full inline-flex items-center justify-center gap-2 bg-gold-light text-navy-950 font-bold py-3.5 px-6 rounded-xl shadow-gold hover:bg-gold active:scale-[0.98] transition-all"
          >
            <span>Mark Your Calendar</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <p className="text-xs text-slate-400 mt-3">* Registration details inside dashboard</p>
        </div>
      </div>
    </section>
  );
};

export default EventBanner;
