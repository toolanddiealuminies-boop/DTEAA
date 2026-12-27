import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Heart, X } from 'lucide-react';

interface SponsorPromoPopupProps {
  isOpen: boolean;
  onClose: () => void;
  onSponsorClick: () => void;
}

const SponsorPromoPopup: React.FC<SponsorPromoPopupProps> = ({ isOpen, onClose, onSponsorClick }) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 40, scale: 0.95 }}
          transition={{ type: 'spring', damping: 22, stiffness: 300 }}
          className="fixed bottom-4 right-4 left-4 sm:left-auto z-[60] max-w-sm"
        >
          <div className="bg-white rounded-2xl shadow-card-hover border border-gold/45 overflow-hidden relative">
            <div className="h-1 bg-gradient-to-r from-navy-900 via-gold to-navy-900" />
            <div className="p-5 relative">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close sponsorship prompt"
                className="absolute top-3 right-3 text-light-text-muted hover:text-navy-900 p-1.5 rounded-lg hover:bg-light-surface transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex gap-3.5">
                <div className="flex-shrink-0">
                  <div className="w-11 h-11 bg-gold-soft border border-gold/35 text-gold-dark rounded-xl flex items-center justify-center">
                    <Heart className="w-5 h-5" />
                  </div>
                </div>
                <div className="pr-4">
                  <h4 className="font-bold text-navy-900 font-heading text-base leading-tight mb-1">
                    Support Your Alma Mater
                  </h4>
                  <p className="text-xs sm:text-sm text-light-text-secondary mb-4 leading-relaxed">
                    Help make the Alumni Meet unforgettable! Your sponsorship drives our community forward.
                  </p>
                  <button
                    type="button"
                    onClick={onSponsorClick}
                    className="w-full py-2.5 px-4 bg-navy-900 hover:bg-navy-800 text-white font-semibold rounded-xl shadow-sm transition-all active:scale-[0.98] text-sm"
                  >
                    Sponsor the Event
                  </button>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default SponsorPromoPopup;
