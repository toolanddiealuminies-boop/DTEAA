import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Calendar } from 'lucide-react';
import { SectionHeading } from '../ui';
import { EASE_PREMIUM } from '../ui/MotionPrimitives';

interface GalleryProps {
  onViewGallery?: () => void;
}

const previewPhotos = [
  { src: '/events/Alumni_meetup_21_12_2025.jpeg', title: 'Alumni Meetup 2025', year: '2025' },
  { src: '/events/VKV_Meetup_21_12_2025.jpeg', title: 'VKV Sir Meetup', year: '2025' },
  { src: '/events/Alumni_meetup_2023.jpeg', title: 'Alumni Meetup 2023', year: '2023' },
  { src: '/events/Independenace_day.jpeg', title: 'Independence Day Celebration', year: '2024' },
  { src: '/events/Independenace_day_1.jpeg', title: 'Campus Cultural Event', year: '2024' },
  { src: '/events/event_1.jpeg', title: 'Fusion 360 Mega Challenge', year: '2023' },
];

const Gallery: React.FC<GalleryProps> = ({ onViewGallery }) => {
  return (
    <section id="gallery" className="py-20 sm:py-24 bg-light-bg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Campus & Reunions"
          title="Memories & Moments"
          subtitle="Snapshots from our annual reunions, campus celebrations, and technical milestones across the years."
          className="mb-14"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
          {previewPhotos.map((photo, index) => (
            <motion.button
              key={photo.src}
              type="button"
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.45, delay: index * 0.06, ease: EASE_PREMIUM }}
              onClick={onViewGallery}
              className="group relative overflow-hidden rounded-2xl bg-navy-900 shadow-card hover:shadow-card-hover aspect-[16/10] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
            >
              <img
                src={photo.src}
                alt={photo.title}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-108"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-navy-950/90 via-navy-950/20 to-transparent opacity-80 group-hover:opacity-95 transition-opacity duration-300" />
              <div className="absolute top-3.5 right-3.5 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-sm text-navy-900 text-[11px] font-bold inline-flex items-center gap-1 shadow-sm">
                <Calendar className="w-3 h-3 text-gold-dark" aria-hidden="true" />
                {photo.year}
              </div>
              <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-5 flex items-end justify-between gap-2">
                <h3 className="text-white font-bold text-base font-heading leading-snug">
                  {photo.title}
                </h3>
                <span className="w-8 h-8 rounded-full bg-gold-light text-navy-950 flex items-center justify-center shrink-0 translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-300">
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </span>
              </div>
            </motion.button>
          ))}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.45, delay: 0.2 }}
          className="text-center mt-12"
        >
          <button
            type="button"
            onClick={onViewGallery}
            className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-navy-900 text-white font-semibold text-sm sm:text-base shadow-sm hover:bg-navy-800 hover:shadow-navy active:scale-[0.98] transition-all"
          >
            <span>Explore Full Gallery</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </motion.div>
      </div>
    </section>
  );
};

export default Gallery;
