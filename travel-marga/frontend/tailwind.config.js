/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Travel Marga coastal palette — Deep Ocean Navy canvas, Marine Slate
        // cards, Ocean Blue accents, Sandy Beach highlights, Emerald nature
        // states, and Coral sunset CTAs.
        marga: {
          canvas: '#081B2D',
          surface: '#0F314D',
          line: 'rgba(125, 211, 252, 0.16)',
          navy: '#0B253C',
          teal: '#0284C7',
          'teal-soft': '#082F49',
          coral: '#F43F5E',
          'coral-dark': '#E11D48',
          muted: '#A9C1D6',
        },
        canvas: '#081B2D',
        // Ocean Blue — primary interactive accent (links, active tabs, routes).
        ocean: {
          50: '#F0F9FF',
          100: '#E0F2FE',
          200: '#BAE6FD',
          300: '#7DD3FC',
          400: '#38BDF8',
          500: '#0EA5E9',
          600: '#0284C7',
          700: '#0369A1',
          800: '#075985',
          900: '#0C4A6E',
          950: '#082F49',
        },
        // Emerald Green — nature, safety & verified states.
        emerald: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          200: '#A7F3D0',
          300: '#6EE7B7',
          400: '#34D399',
          500: '#10B981',
          600: '#059669',
          700: '#047857',
          800: '#065F46',
          900: '#064E3B',
        },
        // Coral / Sunset Red — primary CTAs, urgency & highlights.
        coral: {
          50: '#FFF1F2',
          100: '#FFE4E6',
          200: '#FECDD3',
          300: '#FDA4AF',
          400: '#FB7185',
          500: '#F43F5E',
          600: '#E11D48',
          700: '#BE123C',
          800: '#9F1239',
          900: '#881337',
        },
        sand: {
          25: '#FFFDF9',
          50: '#FAF7F2',
          100: '#F4EFE7',
          200: '#EDE5D9',
          300: '#E1D6C7',
          400: '#CBBBA7',
          500: '#A99782',
          600: '#7F705F',
        },
        // forest is an alias of emerald so legacy ``forest-*`` utilities render
        // as coastal emerald without touching every component.
        forest: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          200: '#A7F3D0',
          300: '#6EE7B7',
          400: '#34D399',
          500: '#10B981',
          600: '#059669',
          700: '#047857',
          800: '#065F46',
        },
        // terracotta is an alias of coral so legacy ``terracotta-*`` utilities
        // (buttons, badges) render as coastal coral.
        terracotta: {
          50: '#FFF1F2',
          100: '#FFE4E6',
          200: '#FECDD3',
          300: '#FDA4AF',
          400: '#FB7185',
          450: '#F43F5E',
          500: '#F43F5E',
          600: '#E11D48',
          700: '#BE123C',
        },
        ink: {
          50: '#F7F3ED',
          950: '#0B0A09',
          925: '#181615',
          900: '#1E1B18',
          850: '#26221F',
          800: '#302B27',
          700: '#464038',
          650: '#5F564D',
          600: '#6B6258',
          500: '#857B70',
          400: '#A99F94',
          300: '#D3CBC0',
          200: '#DFD8CD',
          100: '#EFEAE2',
        },
        // Warning shades reuse the coral family so the palette stays strictly
        // brand-coloured rather than introducing a fourth hue.
        amber: {
          50: '#FFF1F2',
          100: '#FFE4E6',
          500: '#F43F5E',
          600: '#E11D48',
        },
        sage: {
          50: '#ECFDF5',
        },
        border: {
          subtle: 'rgba(125, 211, 252, 0.16)',
          soft: 'rgba(125, 211, 252, 0.24)',
          accent: 'rgba(247, 235, 213, 0.22)',
        },
      },
      fontFamily: {
        serif: ['Playfair Display', 'Georgia', 'Cambria', 'serif'],
        sans: ['Plus Jakarta Sans', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        'subtle': '0 1px 3px 0 rgba(28, 25, 23, 0.05), 0 1px 2px -1px rgba(28, 25, 23, 0.05)',
        'elevated': '0 4px 12px 0 rgba(28, 25, 23, 0.08), 0 2px 4px -2px rgba(28, 25, 23, 0.04)',
        'card': '0 16px 36px rgba(28, 25, 23, 0.06)',
        'drawer': '0 20px 25px -5px rgba(28, 25, 23, 0.15), 0 8px 10px -6px rgba(28, 25, 23, 0.1)',
      },
      borderRadius: {
        'sm': '4px',
        'md': '8px',
        'lg': '12px',
        'xl': '16px',
        '2xl': '24px',
        'full': '9999px',
      },
      animation: {
        'slide-up': 'slideUp 0.3s ease-out forwards',
        'fade-in': 'fadeIn 0.2s ease-out forwards',
      },
      keyframes: {
        slideUp: {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};
