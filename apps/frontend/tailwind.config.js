/** @type {import('tailwindcss').Config} */
const rgb = (name) => `rgb(var(${name}) / <alpha-value>)`;

const config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/features/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: {
          DEFAULT: rgb("--bg-rgb"),
          elevated: rgb("--bg-elevated-rgb"),
        },
        navbar: rgb("--navbar-rgb"),
        sidebar: rgb("--sidebar-rgb"),
        surface: {
          DEFAULT: rgb("--surface-rgb"),
          2: rgb("--surface-2-rgb"),
          3: rgb("--surface-3-rgb"),
        },
        primary: {
          DEFAULT: rgb("--primary-rgb"),
          strong: rgb("--primary-strong-rgb"),
          soft: "var(--primary-soft)",
        },
        accent: {
          DEFAULT: rgb("--accent-rgb"),
          strong: rgb("--accent-strong-rgb"),
          soft: "var(--accent-soft)",
          ink: "var(--accent-ink)",
        },
        // Neutralized legacy aliases — kept so existing class names stay monochrome.
        iris: {
          DEFAULT: rgb("--iris-rgb"),
          soft: "var(--iris-soft)",
        },
        forge: {
          DEFAULT: rgb("--forge-rgb"),
          soft: "var(--forge-soft)",
        },
        "fill-ink": rgb("--fill-ink-rgb"),
        ink: rgb("--text-rgb"),
        secondary: rgb("--secondary-rgb"),
        muted: {
          DEFAULT: rgb("--muted-rgb"),
          foreground: rgb("--muted-rgb"),
        },
        success: { DEFAULT: rgb("--success-rgb"), soft: "var(--success-soft)" },
        warning: { DEFAULT: rgb("--warning-rgb"), soft: "var(--warning-soft)" },
        danger: { DEFAULT: rgb("--danger-rgb"), soft: "var(--danger-soft)" },
        info: { DEFAULT: rgb("--info-rgb"), soft: "var(--info-soft)" },
        line: {
          DEFAULT: "var(--border)",
          subtle: "var(--border-subtle)",
          strong: "var(--border-strong)",
        },
      },
      fontFamily: {
        sans: [
          "Inter Variable",
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono Variable",
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
      borderRadius: {
        sm2: "var(--radius-sm)",
        md2: "var(--radius-md)",
        lg2: "var(--radius-lg)",
      },
      boxShadow: {
        low: "var(--shadow-low)",
        med: "var(--shadow-med)",
        high: "var(--shadow-high)",
        glow: "none",
        "glow-forge": "none",
      },
      maxWidth: {
        content: "76rem",
      },
      transitionTimingFunction: {
        spring: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
