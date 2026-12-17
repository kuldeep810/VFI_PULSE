/** @type {import('tailwindcss').Config} */
// Design tokens taken from the VFI Pulse prototype.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ivory: { DEFAULT: '#FAF8F4', 50: '#FDFCFA', 100: '#F6F3EE' },
        ink: { DEFAULT: '#1F1E1C', 700: '#3A3835', 500: '#6B6862', 400: '#8E8A83', 300: '#B5B0A8' },
        stone: { line: '#E6E1D9', soft: '#F1EDE6' },
        accent: { DEFAULT: '#2F56A6', 50: '#EEF2FA', 600: '#264A91' },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(31,30,28,.04), 0 1px 1px rgba(31,30,28,.02)',
        pop: '0 12px 32px -8px rgba(31,30,28,.18), 0 2px 6px rgba(31,30,28,.06)',
      },
      keyframes: {
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        rise: { '0%': { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
      },
      animation: { fade: 'fadeIn .15s ease-out', rise: 'rise .18s ease-out' },
    },
  },
  plugins: [],
};
