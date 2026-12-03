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
        // Travel Marga brand tokens — cool, high-contrast, restrained.
        marga: {
          canvas: '#FAFAFA',
          surface: '#FFFFFF',
          line: '#E2E8F0',
          navy: '#1E293B',
          teal: '#0D9488',
          'teal-soft': '#F0FDFA',
          coral: '#E85D44',
          'coral-dark': '#D24E36',
          muted: '#64748B',
        },
        canvas: '#FAF7F2',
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
        forest: {
          50: '#E7F4F1',
          100: '#CDEBE4',
          200: '#9EDBD0',
          300: '#5FC8B9',
          400: '#14B8A6',
          500: '#0F766E',
          600: '#0B5D57',
          700: '#0A4B46',
          800: '#083B37',
        },
        terracotta: {
          50: '#FCF0EA',
          100: '#F5D9CD',
          200: '#EEBDA9',
          300: '#E99B7F',
          400: '#E06D44',
          450: '#D4623B',
          500: '#C85A32',
          600: '#A94825',
          700: '#87371D',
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
        // Warning shades reuse the terracotta family so the palette stays
        // strictly brand-coloured rather than introducing a fourth hue.
        amber: {
          50: '#FCF0EA',
          100: '#F5D9CD',
          500: '#C85A32',
          600: '#A94825',
        },
        sage: {
          50: '#E7F4F1',
        },
        border: {
          subtle: '#ECE5D8',
          soft: '#E2D9C8',
          accent: '#F3ECE0',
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
