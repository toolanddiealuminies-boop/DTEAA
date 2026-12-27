import React from 'react';

export type BadgeVariant = 'success' | 'warning' | 'error' | 'info' | 'gold' | 'navy' | 'default';

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

const variantStyles: Record<BadgeVariant, { container: string; dot: string }> = {
  success: {
    container: 'bg-success-bg text-success-text border-success-border',
    dot: 'bg-success',
  },
  warning: {
    container: 'bg-warning-bg text-warning-text border-warning-border',
    dot: 'bg-warning',
  },
  error: {
    container: 'bg-error-bg text-error-text border-error-border',
    dot: 'bg-error',
  },
  info: {
    container: 'bg-info-bg text-info-text border-info-border',
    dot: 'bg-accent',
  },
  gold: {
    container: 'bg-gold-soft text-gold-dark border-gold/40',
    dot: 'bg-gold',
  },
  navy: {
    container: 'bg-navy-900 text-white border-navy-700',
    dot: 'bg-gold-light',
  },
  default: {
    container: 'bg-light-surface text-light-text-secondary border-light-border',
    dot: 'bg-slate-400',
  },
};

const Badge: React.FC<BadgeProps> = ({ children, variant = 'default', dot = false, className = '' }) => {
  const styles = variantStyles[variant];
  return (
    <span
      className={`
        inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap
        ${styles.container}
        ${className}
      `}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${styles.dot}`} aria-hidden="true" />}
      {children}
    </span>
  );
};

export default Badge;
