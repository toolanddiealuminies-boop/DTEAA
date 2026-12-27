import React from 'react';
import { Facebook, Twitter, Linkedin, Instagram, Mail, Phone, MapPin, Award, ArrowUpRight } from 'lucide-react';

interface FooterProps {
  onViewAbout?: () => void;
  onViewGallery?: () => void;
  onHomeClick?: () => void;
}

const Footer: React.FC<FooterProps> = ({ onViewAbout, onViewGallery, onHomeClick }) => {
  return (
    <footer
      id="footer"
      className="relative bg-navy-950 text-slate-300 border-t-2 border-gold/70 overflow-hidden"
    >
      {/* Subtle architectural background glow */}
      <div
        className="pointer-events-none absolute -top-24 right-0 w-96 h-96 rounded-full bg-accent/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-0 left-0 w-80 h-80 rounded-full bg-gold/5 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-10">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8 pb-12 border-b border-navy-800/80">
          {/* Brand column */}
          <div className="lg:col-span-5 space-y-5">
            <div className="flex items-center gap-3.5">
              <img
                src="/dteaa_logo_light.png"
                alt="DTEAA Crest"
                className="w-12 h-12 rounded-full object-cover ring-2 ring-gold/60 bg-white p-0.5"
              />
              <div>
                <span className="block text-xl font-extrabold text-white font-heading tracking-tight">
                  DTEAA
                </span>
                <span className="block text-xs text-gold-light font-semibold tracking-wider uppercase">
                  Grow Together
                </span>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-300/90 max-w-md">
              The official Dindigul Tool Engineering Alumni Association, Tamil Nadu.
              Connecting engineers across generations through mentorship, reunions, scholarships, and lifelong fellowship.
            </p>

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-navy-900 border border-navy-700/80 text-xs font-medium text-slate-200">
              <Award className="w-3.5 h-3.5 text-gold-light shrink-0" aria-hidden="true" />
              <span>Reg. No:</span>
              <span className="font-mono font-semibold text-gold-light">SRG/DINDUGUL/56/2025</span>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              {[
                { Icon: Facebook, label: 'Facebook' },
                { Icon: Twitter, label: 'Twitter' },
                { Icon: Linkedin, label: 'LinkedIn' },
                { Icon: Instagram, label: 'Instagram' },
              ].map(({ Icon, label }) => (
                <a
                  key={label}
                  href="#"
                  aria-label={label}
                  onClick={(e) => e.preventDefault()}
                  className="w-9 h-9 rounded-lg bg-navy-900 border border-navy-700/70 flex items-center justify-center text-slate-300 hover:bg-gold hover:border-gold hover:text-navy-950 transition-all duration-200"
                >
                  <Icon className="w-4 h-4" />
                </a>
              ))}
            </div>
          </div>

          {/* Quick Links */}
          <div className="lg:col-span-3">
            <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-gold-light mb-5">
              Association
            </h4>
            <ul className="space-y-3 text-sm">
              <li>
                {onHomeClick ? (
                  <button
                    type="button"
                    onClick={onHomeClick}
                    className="text-slate-300 hover:text-white transition-colors"
                  >
                    Home
                  </button>
                ) : (
                  <a href="/" className="text-slate-300 hover:text-white transition-colors">
                    Home
                  </a>
                )}
              </li>
              <li>
                {onViewAbout ? (
                  <button
                    type="button"
                    onClick={onViewAbout}
                    className="text-slate-300 hover:text-white transition-colors"
                  >
                    About DTEAA
                  </button>
                ) : (
                  <a href="/about" className="text-slate-300 hover:text-white transition-colors">
                    About DTEAA
                  </a>
                )}
              </li>
              <li>
                {onViewGallery ? (
                  <button
                    type="button"
                    onClick={onViewGallery}
                    className="text-slate-300 hover:text-white transition-colors"
                  >
                    Photo Gallery
                  </button>
                ) : (
                  <a href="/gallery" className="text-slate-300 hover:text-white transition-colors">
                    Photo Gallery
                  </a>
                )}
              </li>
              <li>
                <a
                  href="/sponsor-us"
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-gold-light transition-colors"
                >
                  Sponsor an Event
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div className="lg:col-span-4">
            <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-gold-light mb-5">
              Registered Office
            </h4>
            <ul className="space-y-4 text-sm">
              <li className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-gold-light mt-1 shrink-0" aria-hidden="true" />
                <span className="leading-relaxed text-slate-300/90">
                  43/16, Balasubramaniam Oil Mill Compound, Natham Road, Adianoothu, Dindigul - 624003
                </span>
              </li>
              <li className="flex items-center gap-3">
                <Phone className="w-4 h-4 text-gold-light shrink-0" aria-hidden="true" />
                <a
                  href="tel:+919043672733"
                  className="text-slate-200 hover:text-gold-light transition-colors tabular-nums"
                >
                  +91 90436 72733
                </a>
              </li>
              <li className="flex items-center gap-3">
                <Mail className="w-4 h-4 text-gold-light shrink-0" aria-hidden="true" />
                <a
                  href="mailto:contact@dteaa.com"
                  className="text-slate-200 hover:text-gold-light transition-colors"
                >
                  contact@dteaa.com
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p>
            &copy; {new Date().getFullYear()} Dindigul Tool Engineering Alumni Association (DTEAA). All rights reserved.
          </p>
          <p className="text-slate-500">
            Dindigul Tool Engineering Alumni Association, Tamil Nadu
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
