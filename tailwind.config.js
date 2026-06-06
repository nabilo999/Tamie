/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      boxShadow: {
        soft: '0 16px 40px rgba(84, 69, 49, 0.08)',
      },
      colors: {
        planner: {
          cream: '#fbf6ec',
          ink: '#35313f',
          line: '#e8dfd1',
          mint: '#dff4e7',
          peach: '#f8dccb',
          blue: '#dfeafa',
          lemon: '#fff2b8',
          lilac: '#e9defb',
        },
      },
    },
  },
  plugins: [],
}
