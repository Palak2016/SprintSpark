/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#f2f7f9',
          100: '#eaf2f6',
          200: '#cfe1ea',
          300: '#a6c6d6',
          400: '#78a6bc',
          500: '#4f88a1',
          600: '#387c99',
          700: '#2f6b84', // primary mineral steel-blue accent
          800: '#26586e',
          900: '#1f485a',
          950: '#15313d',
        },
        charcoal: {
          50: '#f7f8fa',
          100: '#f1f3f6',
          200: '#e1e5eb',
          300: '#cbd1da',
          400: '#9aa2af',
          500: '#687180',
          600: '#4e5664',
          700: '#343a45',
          800: '#1e2229',
          900: '#14171c',
          950: '#0e1013',
        },
        sage: {
          50: '#f7f8fa',
          100: '#f1f3f6',
          200: '#e1e5eb',
          300: '#cbd1da',
          400: '#9aa2af',
          500: '#687180',
        },
        offwhite: '#f6f7f9',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      boxShadow: {
        'subtle': '0 1px 2px 0 rgba(16, 20, 26, 0.04)',
        'card': '0 1px 3px 0 rgba(16, 20, 26, 0.05), 0 1px 2px -1px rgba(16, 20, 26, 0.03)',
        'popover': '0 8px 24px -4px rgba(16, 20, 26, 0.08), 0 2px 6px -2px rgba(16, 20, 26, 0.04)',
      },
    },
  },
  plugins: [],
};
