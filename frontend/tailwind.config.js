/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  "#e6f7f8",
          100: "#b3e8eb",
          200: "#80d9de",
          300: "#4dcad1",
          400: "#1abbc4",
          500: "#1BAEB6",
          600: "#158e95",
          700: "#0f6e74",
          800: "#0a4e53",
          900: "#052e32",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
