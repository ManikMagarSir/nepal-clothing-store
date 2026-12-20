import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fdf3f4',
          100: '#fbe4e7',
          200: '#f6cdd3',
          300: '#efa6b2',
          400: '#e5758a',
          500: '#d54a66',
          600: '#bf2f52',
          700: '#a02345',
          800: '#861f3e',
          900: '#731e3a',
        },
        sand: {
          50: '#faf8f5',
          100: '#f3efe8',
          200: '#e7dfd3',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
} satisfies Config;
