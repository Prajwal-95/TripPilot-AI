import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'elevated' | 'bordered' | 'flat';
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className = '', variant = 'elevated', children, ...props }, ref) => {
    const variants = {
      elevated: 'glass-card',
      bordered: 'bg-[var(--surface-raised)] backdrop-blur-md border border-[var(--border-soft)] rounded-xl shadow-subtle',
      flat: 'bg-[var(--surface-soft)] border border-[var(--border-subtle)] rounded-xl',
    };

    return (
      <div ref={ref} className={`${variants[variant]} ${className}`} {...props}>
        {children}
      </div>
    );
  }
);

Card.displayName = 'Card';


