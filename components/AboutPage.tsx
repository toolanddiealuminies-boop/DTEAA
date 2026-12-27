import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Target,
  Users,
  Phone,
  Mail,
  GraduationCap,
  Heart,
  Award,
  Briefcase,
  Shield,
  HandHeart,
  CheckCircle2,
  X,
  ZoomIn,
} from 'lucide-react';
import Navbar from './home/Navbar';
import Footer from './home/Footer';
import { SectionHeading, StaggerContainer, StaggerItem } from './ui';
import { EASE_PREMIUM } from './ui/MotionPrimitives';

interface AboutPageProps {
  onBack: () => void;
  onViewGallery?: () => void;
  onLoginClick?: () => void;
  isLoggedIn?: boolean;
  userName?: string;
  onLogout?: () => void;
  onDashboardClick?: () => void;
  isAdmin?: boolean;
  onAdminClick?: () => void;
}

const AboutPage: React.FC<AboutPageProps> = ({
  onBack,
  onViewGallery,
  onLoginClick,
  isLoggedIn,
  userName,
  onLogout,
  onDashboardClick,
  isAdmin,
  onAdminClick,
}) => {
  const [certOpen, setCertOpen] = useState(false);

  const objectives = [
    { icon: Users, text: 'To create a strong and continuous connection between alumni, faculty, and current students.' },
    { icon: GraduationCap, text: 'To support education, career development, and personal growth of members.' },
    { icon: HandHeart, text: 'To encourage networking and collaboration among alumni through events and activities.' },
    { icon: Award, text: 'To involve alumni in academic development, technical learning, and mentoring programs.' },
    { icon: Briefcase, text: 'To provide scholarships, awards, career guidance, and job-related support to students.' },
    { icon: Heart, text: 'To promote social welfare activities and community service among alumni.' },
    { icon: Shield, text: 'To offer medical support, insurance awareness, and health-related assistance to members.' },
    { icon: Users, text: 'To support alumni and their families during emergency or difficult situations.' },
  ];

  const contributions = [
    'Share professional knowledge and industry experience',
    'Mentor students and young alumni',
    'Participate in events, workshops, and alumni meets',
    'Support institutional and community development initiatives',
  ];

  const contacts = [
    { name: 'V. Manikandan', role: 'President', phone: '90436 72733' },
    { name: 'D. Vijaykumar', role: 'Vice President', phone: '88660 63226' },
    { name: 'S. Kannan', role: 'General Secretary', phone: '98944 83859' },
    { name: 'B. Duraikannan', role: 'Treasurer', phone: '98945 25599' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-light-bg text-light-text-primary">
      <Navbar
        onLoginClick={onLoginClick || (() => {})}
        onHomeClick={onBack}
        onViewGallery={onViewGallery}
        onViewAbout={() => {}}
        hideContact={false}
        activePage="about"
        isLoggedIn={isLoggedIn}
        userName={userName}
        onLogout={onLogout}
        onDashboardClick={onDashboardClick}
        isAdmin={isAdmin}
        onAdminClick={onAdminClick}
      />

      <main className="flex-grow pt-[76px]">
        {/* Heritage Hero Header */}
        <section className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white py-16 sm:py-24">
          <div className="absolute inset-0 bg-grid-subtle opacity-30 pointer-events-none" aria-hidden="true" />
          <div
            className="pointer-events-none absolute -top-20 right-0 w-96 h-96 rounded-full bg-gold/15 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: EASE_PREMIUM }}
            >
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gold/15 border border-gold/40 text-gold-light text-xs font-bold uppercase tracking-[0.12em] mb-6">
                <Award className="w-3.5 h-3.5" aria-hidden="true" />
                Registration No: SRG/DINDUGUL/56/2025
              </span>
              <h1 className="text-3xl sm:text-5xl font-extrabold font-heading tracking-tight leading-tight text-white">
                Dindigul Tool Engineering
                <span className="block text-transparent bg-clip-text bg-gradient-to-r from-gold-light to-amber-200 mt-1">
                  Alumni Association (DTEAA)
                </span>
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-200/90 max-w-2xl mx-auto leading-relaxed">
                Uniting graduates through the Dindigul Tool Engineering Alumni Association under one shared vision — strengthening
                lifelong fellowship, engineering excellence, and community welfare.
              </p>
              <div className="mt-6 inline-block px-5 py-2 rounded-full bg-white/10 border border-white/20 text-gold-light font-semibold tracking-wide text-sm">
                DTEAA – Grow Together
              </div>
            </motion.div>
          </div>
          <div className="absolute bottom-0 inset-x-0 h-[3px] gold-hairline" aria-hidden="true" />
        </section>

        {/* Official Certificate + About Narrative */}
        <section className="py-16 sm:py-20 bg-white border-b border-light-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Narrative */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.55 }}
                className="lg:col-span-6 space-y-5"
              >
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gold-soft border border-gold/30 text-gold-dark text-xs font-bold uppercase tracking-[0.12em]">
                  <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
                  Our Heritage
                </span>
                <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 font-heading leading-tight">
                  About DTEAA
                </h2>
                <div className="h-1 w-16 rounded-full bg-gold" />
                <p className="text-base sm:text-lg text-light-text-secondary leading-relaxed">
                  The Dindigul Tool Engineering Alumni Association (DTEAA) is formed to connect former students of
                  Dindigul Tool Engineering and strengthen lifelong relationships among alumni, faculty, and current
                  students.
                </p>
                <p className="text-base sm:text-lg text-light-text-secondary leading-relaxed">
                  Our association works to support education, career growth, and social well-being through active
                  alumni participation across India and overseas.
                </p>
                <div className="pt-2 flex flex-wrap gap-3">
                  <div className="px-4 py-2.5 rounded-xl bg-light-bg border border-light-border">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-light-text-muted">Legal Status</p>
                    <p className="text-sm font-bold text-navy-900 mt-0.5">Registered Society</p>
                  </div>
                  <div className="px-4 py-2.5 rounded-xl bg-light-bg border border-light-border">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-light-text-muted">Reg. Number</p>
                    <p className="text-sm font-mono font-bold text-navy-900 mt-0.5">SRG/DINDUGUL/56/2025</p>
                  </div>
                </div>
              </motion.div>

              {/* Framed Registration Certificate */}
              <motion.div
                initial={{ opacity: 0, scale: 0.97 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.55 }}
                className="lg:col-span-6"
              >
                <div className="relative rounded-3xl bg-light-bg p-3 sm:p-4 border border-gold/40 shadow-card-hover">
                  <button
                    type="button"
                    onClick={() => setCertOpen(true)}
                    className="group relative block w-full overflow-hidden rounded-2xl border border-light-border bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <img
                      src="/about/Registration.jpeg"
                      alt="DTEAA Registration Certificate"
                      className="w-full h-auto object-contain transition-transform duration-500 group-hover:scale-[1.02]"
                    />
                    <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-navy-900/90 text-white text-xs font-semibold opacity-95 group-hover:bg-navy-900 transition-colors shadow-md">
                      <ZoomIn className="w-3.5 h-3.5 text-gold-light" aria-hidden="true" />
                      Enlarge Certificate
                    </span>
                  </button>
                  <p className="mt-3 text-center text-xs font-medium text-light-text-muted">
                    Official Certificate of Registration — DTEAA
                  </p>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Vision & Objectives */}
        <section className="py-16 sm:py-20 bg-light-bg bg-grid-light">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <SectionHeading
              eyebrow="Purpose"
              title="Our Vision & Objectives"
              subtitle="Eight core commitments guiding our alumni initiatives, academic support, and member welfare."
              className="mb-12"
            />

            <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 max-w-5xl mx-auto">
              {objectives.map((obj, index) => (
                <StaggerItem key={index}>
                  <div className="h-full flex items-start gap-4 p-5 sm:p-6 bg-white rounded-2xl border border-light-border shadow-card hover:shadow-card-hover hover:border-gold/40 transition-all duration-200">
                    <div className="w-11 h-11 rounded-xl bg-accent-soft border border-accent/15 flex items-center justify-center shrink-0 text-accent">
                      <obj.icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <p className="text-sm sm:text-[15px] text-light-text-secondary leading-relaxed">
                      {obj.text}
                    </p>
                  </div>
                </StaggerItem>
              ))}
            </StaggerContainer>
          </div>
        </section>

        {/* How Alumni Can Contribute */}
        <section className="py-16 sm:py-20 bg-white border-y border-light-border">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <SectionHeading
              eyebrow="Get Involved"
              title="How Alumni Can Contribute"
              subtitle="Every alumnus brings valuable experience that helps elevate our institution and fellow members."
              className="mb-12"
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
              {contributions.map((item, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.08 }}
                  className="flex items-center gap-3.5 p-5 rounded-2xl bg-gradient-to-br from-navy-900 to-navy-800 text-white shadow-sm border border-navy-700/60"
                >
                  <CheckCircle2 className="w-5 h-5 text-gold-light shrink-0" aria-hidden="true" />
                  <p className="text-sm sm:text-[15px] font-medium leading-snug">{item}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Contact Information */}
        <section className="py-16 sm:py-20 bg-light-bg">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <SectionHeading
              eyebrow="Leadership Directory"
              title="Contact Information"
              subtitle="Reach out directly to our Executive Committee office bearers for membership, events, or partnerships."
              className="mb-12"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {contacts.map((contact, index) => (
                <motion.div
                  key={contact.name}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.07 }}
                  className="bg-white rounded-2xl border border-light-border p-6 shadow-card hover:shadow-card-hover hover:border-gold/40 transition-all duration-200 flex flex-col justify-between gap-4"
                >
                  <div>
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-gold-soft border border-gold/30 text-gold-dark text-xs font-bold mb-2">
                      {contact.role}
                    </span>
                    <h3 className="text-lg font-bold text-navy-900 font-heading">{contact.name}</h3>
                  </div>
                  <a
                    href={`tel:+91${contact.phone.replace(/\s/g, '')}`}
                    className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-light-bg border border-light-border text-sm font-semibold text-navy-900 hover:bg-navy-900 hover:text-white hover:border-navy-900 transition-all w-fit tabular-nums"
                  >
                    <Phone className="w-4 h-4" aria-hidden="true" />
                    <span>+91 {contact.phone}</span>
                  </a>
                </motion.div>
              ))}
            </div>

            <div className="mt-10 text-center">
              <a
                href="mailto:contact@dteaa.com"
                className="inline-flex items-center gap-3 px-7 py-4 rounded-2xl bg-navy-900 text-white font-semibold shadow-navy hover:bg-navy-800 transition-all"
              >
                <Mail className="w-5 h-5 text-gold-light" aria-hidden="true" />
                <span>contact@dteaa.com</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      <Footer onViewAbout={() => {}} onViewGallery={onViewGallery} onHomeClick={onBack} />

      {/* Certificate Lightbox */}
      <AnimatePresence>
        {certOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCertOpen(false)}
            className="fixed inset-0 z-[100] bg-navy-950/92 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setCertOpen(false)}
              aria-label="Close certificate preview"
              className="absolute top-4 right-4 p-2.5 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
            <motion.img
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              src="/about/Registration.jpeg"
              alt="DTEAA Registration Certificate"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[88vh] max-w-full rounded-xl shadow-2xl border border-white/15 bg-white"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AboutPage;
