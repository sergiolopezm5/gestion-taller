/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter Variable', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        lg: 'var(--control-radius)',
        md: 'calc(var(--control-radius) - 2px)',
        sm: 'calc(var(--control-radius) - 4px)',
        xl: 'var(--surface-radius)',
        surface: 'var(--surface-radius)',
        control: 'var(--control-radius)',
      },
      boxShadow: {
        control: 'var(--shadow-control)',
        card: 'var(--shadow-card)',
        focus: 'var(--shadow-focus)',
      },
      colors: {
        background: 'hsl(var(--background) / <alpha-value>)',
        foreground: 'hsl(var(--foreground) / <alpha-value>)',
        sidebar: 'hsl(var(--sidebar) / <alpha-value>)',
        brand: {
          DEFAULT: 'hsl(var(--brand) / <alpha-value>)',
          foreground: 'hsl(var(--brand-foreground) / <alpha-value>)',
        },
        cta: {
          DEFAULT: 'hsl(var(--cta) / <alpha-value>)',
          foreground: 'hsl(var(--cta-foreground) / <alpha-value>)',
          hover: 'hsl(var(--cta-hover) / <alpha-value>)',
          active: 'hsl(var(--cta-active) / <alpha-value>)',
        },
        info: {
          DEFAULT: 'hsl(var(--info) / <alpha-value>)',
          foreground: 'hsl(var(--info-foreground) / <alpha-value>)',
        },
        success: {
          DEFAULT: 'hsl(var(--success) / <alpha-value>)',
          foreground: 'hsl(var(--success-foreground) / <alpha-value>)',
        },
        warning: {
          DEFAULT: 'hsl(var(--warning) / <alpha-value>)',
          foreground: 'hsl(var(--warning-foreground) / <alpha-value>)',
        },
        card: {
          DEFAULT: 'hsl(var(--card) / <alpha-value>)',
          foreground: 'hsl(var(--card-foreground) / <alpha-value>)',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover) / <alpha-value>)',
          foreground: 'hsl(var(--popover-foreground) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary) / <alpha-value>)',
          foreground: 'hsl(var(--primary-foreground) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary) / <alpha-value>)',
          foreground: 'hsl(var(--secondary-foreground) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted) / <alpha-value>)',
          foreground: 'hsl(var(--muted-foreground) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent) / <alpha-value>)',
          foreground: 'hsl(var(--accent-foreground) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive) / <alpha-value>)',
          foreground: 'hsl(var(--destructive-foreground) / <alpha-value>)',
        },
        tag: {
          1: {
            DEFAULT: 'hsl(var(--tag-1) / <alpha-value>)',
            foreground: 'hsl(var(--tag-1-foreground) / <alpha-value>)',
            border: 'hsl(var(--tag-1-border) / <alpha-value>)',
          },
          2: {
            DEFAULT: 'hsl(var(--tag-2) / <alpha-value>)',
            foreground: 'hsl(var(--tag-2-foreground) / <alpha-value>)',
            border: 'hsl(var(--tag-2-border) / <alpha-value>)',
          },
          3: {
            DEFAULT: 'hsl(var(--tag-3) / <alpha-value>)',
            foreground: 'hsl(var(--tag-3-foreground) / <alpha-value>)',
            border: 'hsl(var(--tag-3-border) / <alpha-value>)',
          },
          4: {
            DEFAULT: 'hsl(var(--tag-4) / <alpha-value>)',
            foreground: 'hsl(var(--tag-4-foreground) / <alpha-value>)',
            border: 'hsl(var(--tag-4-border) / <alpha-value>)',
          },
          5: {
            DEFAULT: 'hsl(var(--tag-5) / <alpha-value>)',
            foreground: 'hsl(var(--tag-5-foreground) / <alpha-value>)',
            border: 'hsl(var(--tag-5-border) / <alpha-value>)',
          },
          6: {
            DEFAULT: 'hsl(var(--tag-6) / <alpha-value>)',
            foreground: 'hsl(var(--tag-6-foreground) / <alpha-value>)',
            border: 'hsl(var(--tag-6-border) / <alpha-value>)',
          },
          7: {
            DEFAULT: 'hsl(var(--tag-7) / <alpha-value>)',
            foreground: 'hsl(var(--tag-7-foreground) / <alpha-value>)',
            border: 'hsl(var(--tag-7-border) / <alpha-value>)',
          },
          8: {
            DEFAULT: 'hsl(var(--tag-8) / <alpha-value>)',
            foreground: 'hsl(var(--tag-8-foreground) / <alpha-value>)',
            border: 'hsl(var(--tag-8-border) / <alpha-value>)',
          },
        },
        border: 'hsl(var(--border) / <alpha-value>)',
        input: 'hsl(var(--input) / <alpha-value>)',
        ring: 'hsl(var(--ring) / <alpha-value>)',
        chart: {
          1: 'hsl(var(--chart-1) / <alpha-value>)',
          2: 'hsl(var(--chart-2) / <alpha-value>)',
          3: 'hsl(var(--chart-3) / <alpha-value>)',
          4: 'hsl(var(--chart-4) / <alpha-value>)',
          5: 'hsl(var(--chart-5) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
}
