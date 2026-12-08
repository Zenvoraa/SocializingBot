/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/app/**/*.{js,jsx}',
    './src/components/**/*.{js,jsx}',
    './src/hooks/**/*.{js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        surface: {
          950: '#090b10',
          900: '#0f131c',
          800: '#161c29',
          700: '#1f2738',
        },
      },
    },
  },
  plugins: [],
};
