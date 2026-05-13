/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}", "./public/index.html"],
  theme: {
    extend: {
      fontFamily: {
        heading: ['"Cabinet Grotesk"', '"IBM Plex Sans"', 'sans-serif'],
        sans: ['"IBM Plex Sans"', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        klein: "#002FA7",
        signal: "#FF2A2A",
        canary: "#FFD700",
        bubble: "#FF6BEB",
        leaf: "#00C853",
        sky: "#7DD3FC",
        mist: "#E5E5E5",
        lavender: "#C4B5FD",
      },
      boxShadow: {
        brut: "4px 4px 0 0 #000000",
        brutLg: "8px 8px 0 0 #000000",
        brutBlue: "4px 4px 0 0 #002FA7",
        brutDrag: "8px 8px 0 0 rgba(0,0,0,0.2)",
      },
    },
  },
  plugins: [],
};
