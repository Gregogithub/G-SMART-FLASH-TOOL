/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef9ff',
          100: '#d8f1ff',
          200: '#b9e7ff',
          300: '#89d9ff',
          400: '#52c1ff',
          500: '#2aa2ff',
          600: '#1382f5',
          700: '#0c6be1',
          800: '#1156b6',
          900: '#144b8f',
          950: '#112f57',
        },
        surface: {
          950: '#080c14',
          900: '#0d1320',
          850: '#111827',
          800: '#161f30',
          700: '#1e293b',
          600: '#293548',
        },
      },
      fontFamily: {
        sans: ['"Segoe UI"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Cascadia Code"', '"JetBrains Mono"', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
