import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        navy: {
          DEFAULT: '#1e3a5f',
          dark: '#14283f',
          light: '#2b4f7e',
          projector: '#0f2540',
        },
      },
    },
  },
  plugins: [],
};

export default config;
