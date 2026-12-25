import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        fondo: '#F6F5F1',
        verde: {
          oscuro: '#0A2E1C',
          DEFAULT: '#125C30',
        },
        dorado: '#E8C44A',
        tinta: '#18181B',
        secundario: '#52525B',
        panel: '#E7EFE8',
      },
      maxWidth: {
        sitio: '1120px',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        poppins: ['var(--font-poppins)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
} satisfies Config;
