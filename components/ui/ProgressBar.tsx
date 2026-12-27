import React from 'react';
import { motion } from 'framer-motion';

interface ProgressBarProps {
  value: number;
  max?: number;
  showLabel?: boolean;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

const sizeStyles = {
  sm: 'h-1.5',
  md: 'h-2.5',
  lg: 'h-3',
};

const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  max = 100,
  showLabel = true,
  className = '',
  size = 'md',
}) => {
  const percentage = Math.min(Math.max((value / max) * 100, 0), 100);

  const getColorClass = () => {
    if (percentage >= 90) return 'bg-gradient-to-r from-success to-emerald-500';
    if (percentage >= 60) return 'bg-gradient-to-r from-navy-900 to-accent';
    if (percentage >= 30) return 'bg-gradient-to-r from-gold-dark to-gold-light';
    return 'bg-gradient-to-r from-amber-600 to-amber-400';
  };

  return (
    <div className={`w-full ${className}`}>
      <div
        role="progressbar"
        aria-valuenow={Math.round(percentage)}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`w-full bg-slate-200/80 rounded-full overflow-hidden ${sizeStyles[size]}`}
      >
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${percentage}%` }}
          transition={{ duration: 0.7, ease: [0.2, 0, 0, 1] }}
          className={`${getColorClass()} ${sizeStyles[size]} rounded-full`}
        />
      </div>
      {showLabel && (
        <div className="mt-1.5 flex items-center justify-end">
          <span className="text-xs font-bold text-navy-900 tabular-nums">{Math.round(percentage)}%</span>
        </div>
      )}
    </div>
  );
};

export default ProgressBar;
