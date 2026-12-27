import React, { useRef } from 'react';
import { motion, useScroll, useTransform, useReducedMotion } from 'framer-motion';
import { ArrowRight, Users, ShieldCheck, GraduationCap } from 'lucide-react';
import { EASE_PREMIUM } from '../ui/MotionPrimitives';

interface HeroProps {
  onJoinClick: () => void;
  onLearnMoreClick?: () => void;
}

const Hero: React.FC<HeroProps> = ({ onJoinClick, onLearnMoreClick }) => {
  const heroRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const bgY = useTransform(scrollYProgress, [0, 1], ['0%', '18%']);

  return (
    <section
      ref={heroRef}
      className="relative w-full overflow-hidden bg-navy-950 text-white"
    >
      {/* Background institutional photograph with subtle parallax */}
      <motion.div
        style={prefersReduced ? undefined : { y: bgY }}
        className="absolute inset-0 -top-6 -bottom-6"
        aria-hidden="true"
      >
        <img
          src="/events/Alumni_meetup_21_12_2025.jpeg"
          alt=""
          className="w-full h-full object-cover object-center opacity-22"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-navy-950/95 via-navy-900/90 to-navy-800/80" />
        <div className="absolute inset-0 bg-grid-subtle opacity-30" />
      </motion.div>

      {/* Ambient decorative glows */}
      <div
        className="pointer-events-none absolute -top-28 -left-24 w-[420px] h-[420px] rounded-full bg-accent/20 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 right-0 w-[460px] h-[460px] rounded-full bg-gold/15 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24 lg:py-28 text-center">
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: EASE_PREMIUM }}
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gold/15 border border-gold/40 text-gold-light text-xs font-bold uppercase tracking-[0.12em] mb-6"
        >
          <GraduationCap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Dindigul Tool Engineering Alumni Association</span>
        </motion.div>

        <motion.h1
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.08, ease: EASE_PREMIUM }}
          className="text-4xl sm:text-5xl lg:text-[62px] font-extrabold font-heading leading-[1.08] tracking-tight text-white"
        >
          Connect. Network.{' '}
          <span className="block mt-1 text-transparent bg-clip-text bg-gradient-to-r from-gold-light via-amber-200 to-gold">
            Grow Together.
          </span>
        </motion.h1>

        <motion.p
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.16, ease: EASE_PREMIUM }}
          className="mt-6 text-base sm:text-lg text-slate-200/90 leading-relaxed max-w-2xl mx-auto"
        >
          The official global community of Dindigul Tool Engineering Alumni Association (DTEAA) — uniting engineers,
          mentors, entrepreneurs, and leaders to strengthen lifelong bonds and empower the next generation.
        </motion.p>

        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.24, ease: EASE_PREMIUM }}
          className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4"
        >
          <button
            type="button"
            onClick={onJoinClick}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-4 rounded-xl bg-gold-light text-navy-950 font-bold text-base shadow-gold hover:bg-gold active:scale-[0.98] transition-all"
          >
            <span>Join Alumni Community</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onLearnMoreClick}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-4 rounded-xl bg-white/8 border border-white/30 text-white font-semibold text-base hover:bg-white/16 backdrop-blur-sm active:scale-[0.98] transition-all"
          >
            <span>Explore Our Heritage</span>
          </button>
        </motion.div>

        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.36 }}
          className="mt-10 pt-6 border-t border-white/12 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-slate-300"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-gold-light" aria-hidden="true" />
            Registered Association • SRG/DINDUGUL/56/2025
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Users className="w-4 h-4 text-gold-light" aria-hidden="true" />
            Batches Across India &amp; Overseas
          </span>
        </motion.div>
      </div>

      {/* Bottom gold hairline */}
      <div className="h-[3px] w-full gold-hairline" aria-hidden="true" />
    </section>
  );
};

export default Hero;
