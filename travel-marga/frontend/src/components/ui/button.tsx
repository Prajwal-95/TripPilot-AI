import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'terracotta' | 'amber';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = '', variant = 'primary', size = 'md', isLoading = false, children, disabled, ...props }, ref) => {
    const baseStyles =
      'inline-flex items-center justify-center font-medium border transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8832] focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none select-none rounded-xl';

    const variants = {
      primary: 'bg-[#FF8832] text-white border-[#E8741F] hover:bg-[#E8741F] active:bg-[#C25E12] shadow-subtle',
      secondary: 'bg-[#15803D] text-white border-[#116B33] hover:bg-[#116B33] active:bg-[#0E5529] shadow-subtle',
      outline: 'bg-white border-[#D8D8DE] text-ink-900 hover:border-[#FF8832] hover:text-[#E8741F] hover:bg-[#FFF4EA]',
      ghost: 'bg-transparent border-transparent text-ink-600 hover:bg-[#F6F7F9] hover:text-ink-900 hover:border-[#E8E8EC]',
      terracotta: 'bg-[#FF8832] text-white border-[#E8741F] hover:bg-[#E8741F] active:bg-[#C25E12] shadow-subtle',
      amber: 'bg-[#FF8832] text-white border-[#E8741F] hover:bg-[#E8741F] active:bg-[#C25E12] shadow-subtle',
    };

    const sizes = {
      sm: 'text-xs px-3 py-1.5 gap-1.5',
      md: 'text-sm px-4 py-2 gap-2',
      lg: 'text-base px-6 py-3 gap-2.5',
      icon: 'p-1.5 rounded-md aspect-square',
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
        {...props}
      >
        {isLoading && (
          <svg className="animate-spin -ml-0.5 mr-1.5 h-3.5 w-3.5" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';

