/** @type {import('tailwindcss').Config} */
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
        // Phase 5 §5.2 semantic tokens (values defined as CSS variables in globals.css)
        bg: "var(--bg)",
        surface: {
          DEFAULT: "var(--surface)",
          2: "var(--surface-2)",
        },
        primary: {
          DEFAULT: "var(--primary)",
          strong: "var(--primary-strong)",
          soft: "var(--primary-soft)",
        },
        // PREPForge accent (emerald teal — aliases primary)
        accent: {
          DEFAULT: "var(--accent)",
          strong: "var(--accent-strong)",
          soft: "var(--accent-soft)",
          ink: "var(--accent-ink)",
        },
        // Rare warm brand accent (hero CTA / streak highlights only)
        forge: { DEFAULT: "var(--forge)", soft: "var(--forge-soft)" },
        // Label color on saturated fills (primary/danger buttons, toasts)
        "fill-ink": "var(--fill-ink)",
        ink: "var(--text)",
        muted: "var(--muted)",
        success: { DEFAULT: "var(--success)", soft: "var(--success-soft)" },
        warning: { DEFAULT: "var(--warning)", soft: "var(--warning-soft)" },
        danger: { DEFAULT: "var(--danger)", soft: "var(--danger-soft)" },
        info: { DEFAULT: "var(--info)", soft: "var(--info-soft)" },
        line: "var(--border)",
      },
      borderRadius: {
        sm2: "var(--radius-sm)",
        md2: "var(--radius-md)",
        lg2: "var(--radius-lg)",
      },
      boxShadow: {
        // panel elevation + PD-2a D5 inset sheen (--glow-card) folded in
        low: "var(--shadow-low), var(--glow-card)",
        med: "var(--shadow-med), var(--glow-card)",
        glow: "var(--glow-primary)",
      },
      maxWidth: {
        content: "72rem",
      },
    },
  },
  plugins: [],
};

export default config;
