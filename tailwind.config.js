/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./App.tsx",
    "./index.tsx",
    "./components/**/*.{js,ts,jsx,tsx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#071426',
          900: '#0B1F3A',
          800: '#132B4F',
          700: '#1D3B68',
          600: '#2A4E82',
        },
        primary: {
          DEFAULT: '#0B1F3A', // Deep Navy
          hover: '#132B4F',
          light: '#1D4ED8',
          disabled: '#94A3B8',
        },
        accent: {
          DEFAULT: '#1D4ED8', // Royal Blue
          hover: '#1E40AF',
          soft: '#EFF6FF',
        },
        secondary: {
          DEFAULT: '#1D4ED8', // Alias to Royal Blue for compatibility
          hover: '#1E40AF',
        },
        gold: {
          DEFAULT: '#C89B3C', // Heritage Gold
          light: '#E5B94E',
          dark: '#8C651C', // WCAG AA on light backgrounds
          soft: '#FBF6E9',
        },
        dark: {
          bg: '#071426',
          card: '#0B1F3A',
          border: '#1D3B68',
          text: {
            primary: '#F1F5F9',
            secondary: '#CBD5E1',
          },
        },
        light: {
          bg: '#F8F9FB', // Ivory Off-White
          surface: '#F1F4F8',
          card: '#FFFFFF',
          border: '#E2E8F0',
          text: {
            primary: '#0F172A',
            secondary: '#475569',
            muted: '#64748B',
          },
        },
        success: {
          DEFAULT: '#047F59',
          light: '#047F59',
          dark: '#10B981',
          bg: '#ECFDF5',
          border: '#A7F3D0',
          text: '#065F46',
        },
        warning: {
          DEFAULT: '#A95C05',
          light: '#D97706',
          dark: '#F59E0B',
          bg: '#FFFBEB',
          border: '#FDE68A',
          text: '#92400E',
        },
        error: {
          DEFAULT: '#D82525',
          light: '#DC2626',
          dark: '#F87171',
          bg: '#FEF2F2',
          border: '#FECACA',
          text: '#991B1B',
        },
        info: {
          DEFAULT: '#1D4ED8',
          bg: '#EFF6FF',
          border: '#BFDBFE',
          text: '#1E3A8A',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        heading: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(11, 31, 58, 0.05), 0 4px 16px -4px rgba(11, 31, 58, 0.06)',
        'card-hover': '0 12px 32px -8px rgba(11, 31, 58, 0.14), 0 2px 8px rgba(11, 31, 58, 0.04)',
        navy: '0 14px 36px -10px rgba(11, 31, 58, 0.34)',
        gold: '0 10px 28px -8px rgba(200, 155, 60, 0.42)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-right': {
          '0%': { opacity: '0', transform: 'translateX(24px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        'pulse-slow': {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.88', transform: 'scale(1.04)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.8s ease-in-out infinite',
        'fade-in': 'fade-in 0.35s ease-out both',
        'slide-in-right': 'slide-in-right 0.35s cubic-bezier(0.2, 0, 0, 1) both',
        'pulse-slow': 'pulse-slow 3s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
