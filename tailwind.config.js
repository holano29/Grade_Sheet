/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: 'rgb(var(--paper) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        accent: 'rgb(var(--accent) / <alpha-value>)',
        'accent-strong': 'rgb(var(--accent-strong) / <alpha-value>)',
        'on-accent': 'rgb(var(--on-accent) / <alpha-value>)',
        brass: 'rgb(var(--brass) / <alpha-value>)',
        band: 'rgb(var(--band) / <alpha-value>)',
        'accent-soft': 'rgb(var(--accent-soft) / <alpha-value>)',
        danger: 'rgb(var(--danger) / <alpha-value>)',
        warn: 'rgb(var(--warn) / <alpha-value>)',
        pass: 'rgb(var(--pass) / <alpha-value>)',
        sidebar: 'rgb(var(--sidebar) / <alpha-value>)',
        'sidebar-ink': 'rgb(var(--sidebar-ink) / <alpha-value>)',
        'sidebar-muted': 'rgb(var(--sidebar-muted) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['Inter', '"Segoe UI"', 'sans-serif'],
        display: ['Inter', '"Segoe UI"', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 0 rgb(var(--ink) / 0.04), 0 12px 32px rgb(var(--ink) / 0.08)',
      },
    },
  },
  plugins: [],
};
