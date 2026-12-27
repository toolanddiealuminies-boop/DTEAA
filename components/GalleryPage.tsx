import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, Calendar, MapPin, Camera } from 'lucide-react';
import Navbar from './home/Navbar';
import Footer from './home/Footer';
import { EASE_PREMIUM } from './ui/MotionPrimitives';

interface GalleryImage {
  id: string;
  src: string;
  title: string;
  description: string;
  date?: string;
  year: string;
  location?: string;
}

const galleryImages: GalleryImage[] = [
  {
    id: '1',
    src: '/events/Alumni_meetup_21_12_2025.jpeg',
    title: 'Alumni Meetup 2025',
    description:
      'Annual alumni gathering bringing together graduates from various batches to reconnect, share experiences, and strengthen our community bonds.',
    date: 'December 21, 2025',
    year: '2025',
    location: 'DTE Campus, Dindigul',
  },
  {
    id: '2',
    src: '/events/VKV_Meetup_21_12_2025.jpeg',
    title: 'VKV Sir Meetup',
    description: `VKV சார் அவர்களுடன் நீண்ட நேரம் உரையாடினோம். அவர் நம் முன்னாள் மாணவர் சங்கத்திற்கு (DTEAA) மிக முக்கியமான கருத்துகளை வழங்கினார். அவருடன் கழித்த ஒவ்வொரு விநாடியும் மிக மதிப்புடையதாக இருந்தது.
எங்கள் உரையாடல் 2 மணி நேரம் சென்றது
மிகுந்த நன்றி ஐயா.`,
    date: 'December 21, 2025',
    year: '2025',
    location: 'Dindigul',
  },
  {
    id: '3',
    src: '/events/Alumni_meetup_2023.jpeg',
    title: 'Alumni Meetup 2023',
    description: `Mr.Ramani Krishnan_ 1987 Batch
( MRV - Mahindra Research valley - Chennai ) 
( Vice President _ Manufacturing Engineering) has delivered excellent speech about current scenario and Experience gathered in last 35 years`,
    date: '2023',
    year: '2023',
    location: 'DTE Campus, Dindigul',
  },
  {
    id: '4',
    src: '/events/Independenace_day.jpeg',
    title: 'Independence Day Celebration',
    description: 'Commemorating Independence Day with flag hoisting ceremony and cultural programs at the campus.',
    date: 'August 15, 2024',
    year: '2024',
    location: 'DTE Campus',
  },
  {
    id: '5',
    src: '/events/Independenace_day_1.jpeg',
    title: 'Independence Day - Cultural Event',
    description: '',
    date: 'August 15, 2024',
    year: '2024',
    location: 'DTE Campus',
  },
  {
    id: '6',
    src: '/events/event_1.jpeg',
    title: 'Alumni Event',
    description:
      'A memorable event at Fusion 360 Mega Challege oragnized by CENTER FOR EXCELLENCE IN AUTOMOBILE TECHNOLOGY - Anna University.',
    date: 'March 23, 2023',
    year: '2023',
    location: 'DTE Campus',
  },
  {
    id: '7',
    src: '/events/Autocad_comp.jpeg',
    title: 'AutoCAD Competition',
    description:
      'FUSION 360 Competition on 2023 - ITE Students Awarded & Won Many prizes from All over Tamilnadu Polytechnic.',
    date: '2023',
    year: '2023',
    location: '',
  },
  {
    id: '8',
    src: '/events/Alumni_meetup_2017_1.jpeg',
    title: 'Alumni Meetup 2017',
    description: 'Annual alumni meetup event with distinguished alumni sharing their experiences and insights.',
    date: '2017',
    year: '2017',
    location: 'DTE Campus, Dindigul',
  },
  {
    id: '9',
    src: '/events/Alumni_meetup_2017_2.jpeg',
    title: 'Alumni Meetup 2017',
    description: `திரு. நீல கண்டன்,
திரு. குணசீலன் ஐயா அவர்களுக்குப் பிறகு 
மதிப்பிற்குரிய முன்னாள் முதல்வர் திரு 
V.K. வெங்கடேஸ்வரன் ஐயா
பணிக் காலத்தில் நம் பயிலகம் புதிய வளாகம் கட்டப் பட்டது.`,
    date: '2017',
    year: '2017',
    location: 'DTE Campus, Dindigul',
  },
  {
    id: '10',
    src: '/events/Alumni_meetup_2017_3.jpeg',
    title: 'Alumni Meetup 2017',
    description: 'Annual alumni meetup event 2017 - Group photo from the event',
    date: '2017',
    year: '2017',
    location: 'DTE Campus, Dindigul',
  },
  {
    id: '11',
    src: '/events/Alumni_meetup_2017_4.jpeg',
    title: 'Alumni Meetup 2017',
    description: 'Annual alumni meetup event 2017 - Group photo from the event',
    date: '2017',
    year: '2017',
    location: 'DTE Campus, Dindigul',
  },
];

interface GalleryPageProps {
  onBack: () => void;
  onViewAbout?: () => void;
  onLoginClick?: () => void;
  isLoggedIn?: boolean;
  userName?: string;
  inputUserName?: string;
  onLogout?: () => void;
  onDashboardClick?: () => void;
  isAdmin?: boolean;
  onAdminClick?: () => void;
}

const GalleryPage: React.FC<GalleryPageProps> = ({
  onBack,
  onViewAbout,
  onLoginClick,
  isLoggedIn,
  userName,
  onLogout,
  onDashboardClick,
  isAdmin,
  onAdminClick,
}) => {
  const [selectedYear, setSelectedYear] = useState<string>('All');
  const [selectedImage, setSelectedImage] = useState<GalleryImage | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  const years = useMemo(() => {
    const unique = Array.from(new Set(galleryImages.map((img) => img.year))).sort((a, b) => Number(b) - Number(a));
    return ['All', ...unique];
  }, []);

  const filteredImages = useMemo(
    () => (selectedYear === 'All' ? galleryImages : galleryImages.filter((img) => img.year === selectedYear)),
    [selectedYear]
  );

  const openLightbox = (image: GalleryImage, index: number) => {
    setSelectedImage(image);
    setCurrentIndex(index);
  };

  const closeLightbox = () => {
    setSelectedImage(null);
  };

  const goToPrevious = () => {
    const newIndex = currentIndex === 0 ? filteredImages.length - 1 : currentIndex - 1;
    setCurrentIndex(newIndex);
    setSelectedImage(filteredImages[newIndex]);
  };

  const goToNext = () => {
    const newIndex = currentIndex === filteredImages.length - 1 ? 0 : currentIndex + 1;
    setCurrentIndex(newIndex);
    setSelectedImage(filteredImages[newIndex]);
  };

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!selectedImage) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') goToPrevious();
      if (e.key === 'ArrowRight') goToNext();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedImage, currentIndex, filteredImages]);

  return (
    <div className="min-h-screen flex flex-col bg-light-bg text-light-text-primary">
      <Navbar
        onLoginClick={onLoginClick || (() => {})}
        onHomeClick={onBack}
        onViewGallery={() => {}}
        onViewAbout={onViewAbout}
        hideContact={false}
        activePage="gallery"
        isLoggedIn={isLoggedIn}
        userName={userName}
        onLogout={onLogout}
        onDashboardClick={onDashboardClick}
        isAdmin={isAdmin}
        onAdminClick={onAdminClick}
      />

      <main className="flex-grow pt-[76px]">
        {/* Editorial Gallery Header */}
        <section className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white py-14 sm:py-20">
          <div className="absolute inset-0 bg-grid-subtle opacity-30 pointer-events-none" aria-hidden="true" />
          <div className="relative max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gold/15 border border-gold/40 text-gold-light text-xs font-bold uppercase tracking-[0.12em] mb-5">
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Photo Archive • {galleryImages.length} Moments
            </span>
            <h1 className="text-3xl sm:text-5xl font-extrabold font-heading tracking-tight text-white">
              Memories &amp; Moments
            </h1>
            <p className="mt-4 text-slate-200/90 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
              Browse through our curated archive of reunions, campus celebrations, and technical achievements that
              define the DTEAA community.
            </p>
          </div>
          <div className="absolute bottom-0 inset-x-0 h-[3px] gold-hairline" aria-hidden="true" />
        </section>

        {/* Filter Bar & Grid */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="flex flex-wrap items-center justify-center gap-2 mb-10">
            {years.map((year) => {
              const active = selectedYear === year;
              const count =
                year === 'All' ? galleryImages.length : galleryImages.filter((i) => i.year === year).length;
              return (
                <button
                  key={year}
                  type="button"
                  onClick={() => setSelectedYear(year)}
                  className={`relative px-4 py-2 rounded-full text-sm font-semibold transition-all border ${
                    active
                      ? 'bg-navy-900 text-white border-navy-900 shadow-sm'
                      : 'bg-white text-light-text-secondary border-light-border hover:border-navy-900/30 hover:text-navy-900'
                  }`}
                >
                  <span>{year}</span>
                  <span
                    className={`ml-1.5 text-xs tabular-nums ${active ? 'text-gold-light' : 'text-light-text-muted'}`}
                  >
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            <AnimatePresence mode="popLayout">
              {filteredImages.map((image, index) => (
                <motion.button
                  layout
                  type="button"
                  key={image.id}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.2), ease: EASE_PREMIUM }}
                  className="group text-left bg-white rounded-2xl border border-light-border shadow-card hover:shadow-card-hover overflow-hidden transition-all duration-300 hover:-translate-y-1 flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  onClick={() => openLightbox(image, index)}
                >
                  <div className="relative overflow-hidden aspect-[16/10] w-full bg-navy-900">
                    <img
                      src={image.src}
                      alt={image.title}
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-108"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-navy-950/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                    <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-navy-900/90 text-gold-light text-[11px] font-bold opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                      View Photo
                    </span>
                  </div>
                  <div className="p-4 sm:p-5 flex-grow flex flex-col justify-between gap-2">
                    <h2 className="font-bold text-navy-900 font-heading text-base leading-snug">
                      {image.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-light-text-muted">
                      {image.date && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-gold-dark" aria-hidden="true" />
                          {image.date}
                        </span>
                      )}
                      {image.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                          {image.location}
                        </span>
                      )}
                    </div>
                  </div>
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        </section>
      </main>

      <Footer onViewAbout={onViewAbout} onViewGallery={() => {}} onHomeClick={onBack} />

      {/* Cinematic Lightbox Modal */}
      <AnimatePresence>
        {selectedImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-navy-950/95 backdrop-blur-md z-[100] flex items-center justify-center p-4"
            onClick={closeLightbox}
          >
            <button
              type="button"
              onClick={closeLightbox}
              aria-label="Close lightbox"
              className="absolute top-4 right-4 text-white/80 hover:text-white p-2.5 rounded-full bg-white/10 hover:bg-white/20 transition-colors z-50"
            >
              <X className="w-6 h-6" />
            </button>

            <button
              type="button"
              aria-label="Previous photo"
              onClick={(e) => {
                e.stopPropagation();
                goToPrevious();
              }}
              className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 text-white/85 hover:text-white p-2.5 sm:p-3 rounded-full bg-white/10 hover:bg-white/20 transition-colors z-50"
            >
              <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={(e) => {
                e.stopPropagation();
                goToNext();
              }}
              className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 text-white/85 hover:text-white p-2.5 sm:p-3 rounded-full bg-white/10 hover:bg-white/20 transition-colors z-50"
            >
              <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>

            <motion.div
              key={selectedImage.id}
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.25 }}
              className="max-w-5xl w-full flex flex-col lg:flex-row gap-6 items-center max-h-[90vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex-1 w-full flex items-center justify-center max-h-[60vh] lg:max-h-[80vh]">
                <img
                  src={selectedImage.src}
                  alt={selectedImage.title}
                  className="max-w-full max-h-[60vh] lg:max-h-[80vh] object-contain rounded-2xl shadow-2xl border border-white/10"
                />
              </div>

              <div className="w-full lg:w-80 shrink-0 bg-navy-900/90 backdrop-blur-md border border-white/15 rounded-2xl p-6 text-white">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-gold/20 border border-gold/40 text-gold-light text-xs font-bold mb-3">
                  {selectedImage.year}
                </span>
                <h2 className="text-xl font-bold font-heading mb-3">{selectedImage.title}</h2>
                {selectedImage.description && (
                  <p className="text-sm text-slate-200/90 leading-relaxed mb-5 whitespace-pre-line max-h-40 overflow-y-auto pr-1">
                    {selectedImage.description}
                  </p>
                )}

                <div className="space-y-2 text-xs text-slate-300">
                  {selectedImage.date && (
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-gold-light shrink-0" />
                      <span>{selectedImage.date}</span>
                    </div>
                  )}
                  {selectedImage.location && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-gold-light shrink-0" />
                      <span>{selectedImage.location}</span>
                    </div>
                  )}
                </div>

                <div className="mt-6 pt-4 border-t border-white/15 flex items-center justify-between text-xs text-slate-400">
                  <span>Use ← → keys to browse</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {currentIndex + 1} / {filteredImages.length}
                  </span>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default GalleryPage;
