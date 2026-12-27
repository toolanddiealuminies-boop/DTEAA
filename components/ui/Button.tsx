import React, { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'gold'
  | 'outline'
  | 'outlineLight'
  | 'ghost'
  | 'danger'
  | 'default';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  type?: 'button' | 'submit' | 'reset';
  ariaLabel?: string;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-navy-900 text-white hover:bg-navy-800 shadow-sm hover:shadow-navy active:scale-[0.985] focus-visible:ring-accent',
  default:
    'bg-navy-900 text-white hover:bg-navy-800 shadow-sm hover:shadow-navy active:scale-[0.985] focus-visible:ring-accent',
  accent:
    'bg-accent text-white hover:bg-accent-hover shadow-sm hover:shadow-md active:scale-[0.985] focus-visible:ring-accent',
  gold:
    'bg-gold-light text-navy-950 hover:bg-gold shadow-gold active:scale-[0.985] focus-visible:ring-white',
  secondary:
    'bg-light-surface text-navy-900 border border-light-border hover:bg-slate-200/70 active:scale-[0.985] focus-visible:ring-accent',
  outline:
    'bg-transparent border border-navy-900/25 text-navy-900 hover:border-navy-900 hover:bg-navy-900/5 active:scale-[0.985] focus-visible:ring-accent',
  outlineLight:
    'bg-white/5 border border-white/40 text-white hover:bg-white/15 backdrop-blur-sm active:scale-[0.985] focus-visible:ring-white',
  ghost:
    'bg-transparent text-light-text-secondary hover:bg-light-surface hover:text-navy-900 active:scale-[0.985] focus-visible:ring-accent',
  danger:
    'bg-error-bg text-error-text border border-error-border hover:bg-red-100 active:scale-[0.985] focus-visible:ring-error',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-3.5 py-2 text-xs sm:text-sm min-h-[36px]',
  md: 'px-4.5 py-2.5 text-sm min-h-[42px]',
  lg: 'px-6 py-3.5 text-sm sm:text-base min-h-[48px]',
};

const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  onClick,
  disabled = false,
  loading = false,
  fullWidth = false,
  icon,
  iconRight,
  type = 'button',
  ariaLabel,
}) => {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      aria-label={ariaLabel}
      className={`
        inline-flex items-center justify-center gap-2 font-semibold rounded-xl
        transition-all duration-200 ease-out
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2
        disabled:opacity-55 disabled:cursor-not-allowed disabled:active:scale-100 disabled:shadow-none
        ${variantStyles[variant]}
        ${sizeStyles[size]}
        ${fullWidth ? 'w-full' : ''}
        ${className}
      `}
    >
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" aria-hidden="true" />
      ) : (
        icon && <span className="flex-shrink-0">{icon}</span>
      )}
      <span>{children}</span>
      {!loading && iconRight && <span className="flex-shrink-0">{iconRight}</span>}
    </button>
  );
};

export default Button;
