import React, { ReactNode } from 'react';

type CardVariant = 'default' | 'elevated' | 'navy' | 'bordered' | 'soft';

interface CardProps {
  children: ReactNode;
  className?: string;
  highlighted?: boolean;
  interactive?: boolean;
  variant?: CardVariant;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const variantClasses: Record<CardVariant, string> = {
  default: 'bg-light-card border border-light-border shadow-card',
  elevated: 'bg-light-card border border-light-border/80 shadow-card-hover',
  bordered: 'bg-light-card border border-light-border',
  soft: 'bg-light-surface border border-light-border/70',
  navy: 'bg-gradient-to-br from-navy-900 to-navy-950 text-white border border-navy-700/60 shadow-navy',
};

const paddingClasses = {
  none: 'p-0',
  sm: 'p-4 sm:p-5',
  md: 'p-6',
  lg: 'p-6 sm:p-8',
};

const Card: React.FC<CardProps> = ({
  children,
  className = '',
  highlighted = false,
  interactive = false,
  variant = 'default',
  padding = 'md',
}) => {
  return (
    <div
      className={`
        rounded-2xl transition-all duration-200 ease-out
        ${variantClasses[variant]}
        ${highlighted ? 'border-gold/70 ring-1 ring-gold/30 shadow-card-hover' : ''}
        ${interactive ? 'hover:shadow-card-hover hover:-translate-y-0.5 hover:border-navy-900/20' : ''}
        ${paddingClasses[padding]}
        ${className}
      `}
    >
      {children}
    </div>
  );
};

export default Card;
