import React from 'react';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'terracotta' | 'forest' | 'sage' | 'amber' | 'outline' | 'neutral';
  size?: 'sm' | 'md';
}

export const Badge: React.FC<BadgeProps> = ({
  className = '',
  variant = 'default',
  size = 'md',
  children,
  ...props
}) => {
  const baseStyles = 'inline-flex items-center font-medium select-none transition-colors';

  const variants = {
    default: 'bg-sand-200 text-ink-800 border border-sand-300',
    terracotta: 'bg-terracotta-500 text-white',
    forest: 'bg-forest-500 text-white',
    sage: 'bg-sage-50 text-forest-600 border border-forest-100',
    amber: 'bg-amber-50 text-amber-600 border border-amber-100',
    outline: 'border border-ink-300 text-ink-700 bg-transparent',
    neutral: 'bg-ink-100 text-ink-600 border border-ink-200',
  };

  const sizes = {
    sm: 'text-[11px] px-2 py-0.5 rounded-sm gap-1',
    md: 'text-xs px-2.5 py-0.5 rounded-md gap-1.5',
  };

  return (
    <span className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {children}
    </span>
  );
};

