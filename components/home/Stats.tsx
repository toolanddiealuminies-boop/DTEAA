import React from 'react';
import { Users, Calendar, Award, HeartHandshake } from 'lucide-react';
import { AnimatedCounter, StaggerContainer, StaggerItem } from '../ui/MotionPrimitives';

const Stats: React.FC = () => {
  const stats = [
    {
      value: 1000,
      suffix: '+',
      label: 'Alumni Network',
      description: 'Graduates across India & abroad',
      icon: Users,
    },
    {
      value: 50,
      suffix: '+',
      label: 'Events & Reunions',
      description: 'Annual meets & technical forums',
      icon: Calendar,
    },
    {
      value: 100,
      suffix: '+',
      label: 'Industry Mentors',
      description: 'Guiding students & young alumni',
      icon: Award,
    },
    {
      value: 10,
      prefix: '₹',
      suffix: 'L+',
      label: 'Scholarships & Welfare',
      description: 'Supporting education & community',
      icon: HeartHandshake,
    },
  ];

  return (
    <section id="stats" className="relative py-12 sm:py-16 bg-white border-b border-light-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <StaggerContainer className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          {stats.map((stat) => (
            <StaggerItem key={stat.label}>
              <div className="group h-full rounded-2xl bg-light-bg border border-light-border/90 p-5 sm:p-6 hover:bg-white hover:shadow-card-hover hover:border-gold/40 transition-all duration-200 text-center sm:text-left">
                <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-navy-900/5 text-navy-900 group-hover:bg-gold-soft group-hover:text-gold-dark transition-colors mb-4">
                  <stat.icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="text-3xl sm:text-4xl font-extrabold font-heading text-navy-900 tracking-tight">
                  <AnimatedCounter
                    value={stat.value}
                    prefix={stat.prefix}
                    suffix={stat.suffix}
                  />
                </div>
                <div className="mt-1.5 text-sm font-bold text-navy-800">{stat.label}</div>
                <p className="mt-1 text-xs text-light-text-muted leading-snug">{stat.description}</p>
              </div>
            </StaggerItem>
          ))}
        </StaggerContainer>
      </div>
    </section>
  );
};

export default Stats;
