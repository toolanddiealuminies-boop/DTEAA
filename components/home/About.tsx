import React from 'react';
import { Users, Calendar, Award, ArrowUpRight, Compass } from 'lucide-react';
import { SectionHeading, StaggerContainer, StaggerItem } from '../ui';

interface AboutProps {
  onViewAbout?: () => void;
}

const About: React.FC<AboutProps> = ({ onViewAbout }) => {
  const features = [
    {
      icon: Users,
      accent: 'navy',
      eyebrow: '01 / Community',
      title: 'Strong Lifelong Network',
      description:
        'Reconnect with batchmates, faculty, and senior engineering leaders spread across manufacturing hubs in India and worldwide.',
    },
    {
      icon: Calendar,
      accent: 'gold',
      eyebrow: '02 / Gatherings',
      title: 'Signature Reunions & Events',
      description:
        'Participate in annual alumni meets, campus visits, industry workshops, and regional chapter networking sessions.',
    },
    {
      icon: Award,
      accent: 'royal',
      eyebrow: '03 / Impact',
      title: 'Career Growth & Mentorship',
      description:
        'Empower current students and fellow alumni through technical mentoring, career guidance, scholarships, and community welfare.',
    },
  ];

  const iconWrap: Record<string, string> = {
    navy: 'bg-navy-900 text-white shadow-navy',
    gold: 'bg-gold-soft text-gold-dark border border-gold/40',
    royal: 'bg-accent-soft text-accent border border-accent/20',
  };

  return (
    <section id="about" className="relative py-20 sm:py-24 bg-light-bg bg-grid-light">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Our Pillars"
          title="Why Join DTEAA?"
          subtitle="Built on the shared heritage of the Dindigul Tool Engineering Alumni Association — advancing camaraderie, career excellence, and social responsibility."
          className="mb-14"
        />

        <StaggerContainer className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {features.map((feature) => (
            <StaggerItem key={feature.title}>
              <div className="group h-full flex flex-col p-7 sm:p-8 rounded-2xl bg-white border border-light-border shadow-card hover:shadow-card-hover hover:-translate-y-1 hover:border-navy-900/20 transition-all duration-300">
                <div className="flex items-center justify-between mb-6">
                  <div
                    className={`w-13 h-13 rounded-2xl flex items-center justify-center transition-transform duration-300 group-hover:scale-105 ${iconWrap[feature.accent]}`}
                  >
                    <feature.icon className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <span className="text-xs font-bold tracking-[0.1em] text-light-text-muted font-mono">
                    {feature.eyebrow}
                  </span>
                </div>

                <h3 className="text-xl font-bold text-navy-900 mb-3 font-heading">
                  {feature.title}
                </h3>
                <p className="text-sm sm:text-[15px] text-light-text-secondary leading-relaxed flex-grow">
                  {feature.description}
                </p>

                {onViewAbout && (
                  <button
                    type="button"
                    onClick={onViewAbout}
                    className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:text-navy-900 transition-colors w-fit"
                  >
                    <span>Learn more</span>
                    <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </StaggerItem>
          ))}
        </StaggerContainer>

        {/* Subtle institutional narrative strip */}
        {onViewAbout && (
          <div className="mt-10 rounded-2xl bg-white border border-light-border shadow-card p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-gold-soft border border-gold/30 flex items-center justify-center shrink-0 mt-0.5">
                <Compass className="w-5 h-5 text-gold-dark" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-navy-900 font-heading">
                  Officially Registered Alumni Body
                </h3>
                <p className="text-sm text-light-text-secondary mt-1 max-w-2xl leading-relaxed">
                  Registered under Reg. No. <span className="font-mono font-semibold text-navy-900">SRG/DINDUGUL/56/2025</span>,
                  DTEAA actively promotes academic collaboration, industry mentoring, and member welfare initiatives.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onViewAbout}
              className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-navy-900/20 text-navy-900 font-semibold text-sm hover:bg-navy-900 hover:text-white transition-all"
            >
              <span>About Our Mission</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
};

export default About;
