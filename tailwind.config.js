/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      /* ── Color Tokens ──────────────────────────────────────────────────── */
      colors: {
        /* Fresh Steel palette — direct token utilities (bg-fs-accent, text-fs-ink, etc.) */
        fs: {
          bg: 'var(--fs-bg)',
          surface: 'var(--fs-surface)',
          'surface-2': 'var(--fs-surface-2)',
          ink: 'var(--fs-ink)',
          muted: 'var(--fs-muted)',
          primary: 'var(--fs-primary)',
          accent: 'var(--fs-accent)',
          'accent-2': 'var(--fs-accent-2)',
          'accent-text': 'var(--fs-accent-text)',
          link: 'var(--fs-link)',
          edge: 'var(--fs-edge)',
          panel: 'var(--fs-panel)',
          heading: 'var(--fs-heading)',
          signal: 'var(--fs-signal)',
          warn: 'var(--fs-warn)',
          steel: 'var(--fs-steel)',
          plate: 'var(--fs-plate)',
          rubber: 'var(--fs-rubber)',
        },

        primary: 'var(--color-primary)',
        'primary-hover': 'var(--color-primary-hover)',

        accent: {
          dashboard: 'var(--accent-dashboard)',
          workout: 'var(--accent-workout)',
          nutrition: 'var(--accent-nutrition)',
          history: 'var(--accent-history)',
          progress: 'var(--accent-progress)',
          templates: 'var(--accent-templates)',
          settings: 'var(--accent-settings)',
          current: 'var(--accent-current)',
        },

        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        error: 'var(--color-error)',

        'text-secondary': 'var(--color-text-secondary)',
        'text-muted': 'var(--color-text-muted)',

        surface: {
          DEFAULT: 'var(--color-surface)',
          elevated: 'var(--color-surface-elevated)',
          input: 'var(--color-surface-input)',
          hover: 'var(--color-surface-hover)',
        },

        bone: {
          DEFAULT: 'var(--bone)',
          deep: 'var(--bone-deep)',
          faint: 'var(--bone-faint)',
        },
        navy: {
          DEFAULT: 'var(--navy)',
          deep: 'var(--navy-deep)',
          light: 'var(--navy-light)',
        },
        mustard: {
          DEFAULT: 'var(--mustard)',
          dark: 'var(--mustard-dark)',
        },
        ink: 'var(--ink)',
        stone: {
          DEFAULT: 'var(--stone)',
          light: 'var(--stone-light)',
        },

        'label-secondary': 'var(--label-secondary)',
        'label-tertiary': 'var(--label-tertiary)',
        separator: 'var(--bone-deep)',

        'success-muted': 'var(--color-success-muted)',
        'warning-muted': 'var(--color-warning-muted)',
        'error-muted': 'var(--color-error-muted)',

        gray: {
          100: 'var(--gray-100)',
          200: 'var(--gray-200)',
          300: 'var(--gray-300)',
          400: 'var(--gray-400)',
          500: 'var(--gray-500)',
          600: 'var(--gray-600)',
          700: 'var(--gray-700)',
          800: 'var(--gray-800)',
          900: 'var(--gray-900)',
        },
      },

      /* ── Typography ────────────────────────────────────────────────────── */
      fontFamily: {
        sans: ['Assistant', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Bricolage Grotesque', 'Assistant', 'Impact', 'sans-serif'],
        condensed: ['Bricolage Grotesque', 'Assistant', 'Impact', 'sans-serif'],
        mono: ['IBM Plex Mono', 'Assistant', 'ui-monospace', 'monospace'],
        hebrew: ['Assistant', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['0.625rem', { lineHeight: '1.4' }],
        caption: ['0.625rem', { lineHeight: '1.4' }],
        label: ['0.6875rem', { lineHeight: '1.4' }],
        sm: ['0.8125rem', { lineHeight: '1.5' }],
        base: ['0.9375rem', { lineHeight: '1.55' }],
        lg: ['1.0625rem', { lineHeight: '1.55' }],
        headline: ['1.125rem', { lineHeight: '1.2' }],
        title: ['1.25rem', { lineHeight: '1.1' }],
        'display-sm': ['1.5rem', { lineHeight: '1' }],
        display: ['2.25rem', { lineHeight: '0.95' }],
        'display-lg': ['3rem', { lineHeight: '0.9' }],
        'display-xl': ['5.5rem', { lineHeight: '0.85' }],
        'display-hero': ['7.5rem', { lineHeight: '0.82' }],
        '7xl': ['4.5rem', { lineHeight: '1' }],
        '8xl': ['6rem', { lineHeight: '1' }],
        '9xl': ['8rem', { lineHeight: '1' }],
      },
      letterSpacing: {
        tighter: '-0.04em',
        tight: '-0.02em',
        normal: '0',
        wide: '0.05em',
        wider: '0.1em',
        widest: '0.15em',
        editorial: '0.08em',
        label: '0.18em',
        ribbon: '0.22em',
      },

      /* ── Border Radius (bound to tokens.css single source of truth) ────── */
      borderRadius: {
        none: 'var(--radius-none)',
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        '2xl': 'var(--radius-2xl)',
        '3xl': '32px',
        '4xl': '40px',
        full: 'var(--radius-full)',
        pill: 'var(--radius-full)',
      },

      /* ── Shadows (bound to tokens.css so light/dark swap automatically) ── */
      boxShadow: {
        card: 'var(--shadow-card)',
        elevated: 'var(--shadow-elevated)',
        navy: 'var(--shadow-navy)',
        glow: 'var(--shadow-glow-accent)',
        'glow-sm': 'var(--shadow-card)',
        inner: 'var(--shadow-inner)',
        button: 'var(--shadow-button)',
        'button-hover': 'var(--shadow-button-hover)',
        /* Premium tokens — map to CSS vars so dark mode auto-swaps */
        'glow-accent': 'var(--shadow-glow-accent)',
        'glow-signal': 'var(--shadow-glow-signal)',
        deep: 'var(--shadow-deep)',
        lift: 'var(--shadow-lift)',
        glass: 'var(--shadow-glass)',
      },

      /* ── Backdrop Blur ───────────────────────────────────────────────── */
      backdropBlur: {
        xs: '4px',
        sm: '8px',
        md: '12px',
        lg: '16px',
        xl: '20px',
        '2xl': '24px',
        '3xl': '40px',
      },

      /* ── Animation ────────────────────────────────────────────────────── */
      animation: {
        shimmer: 'shimmer 1.8s ease-in-out infinite',
        'spin-slow': 'spin 3s linear infinite',
        'slide-up': 'slideUp 250ms cubic-bezier(0.16, 1, 0.3, 1)',
        'fade-in': 'fadeIn 300ms cubic-bezier(0.25, 0.46, 0.45, 0.94)',
        'chapter-reveal': 'chapterReveal 500ms cubic-bezier(0.16, 1, 0.3, 1)',
      },

      /* ── Keyframes ────────────────────────────────────────────────────── */
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% center' },
          '100%': { backgroundPosition: '200% center' },
        },
        spin: {
          to: { transform: 'rotate(360deg)' },
        },
        slideUp: {
          '0%': { transform: 'translateY(16px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        chapterReveal: {
          '0%': { clipPath: 'inset(0 100% 0 0)' },
          '100%': { clipPath: 'inset(0 0 0 0)' },
        },
      },

      /* ── Spacing ──────────────────────────────────────────────────────── */
      spacing: {
        4.5: '18px',
        13: '52px',
        15: '60px',
        18: '72px',
        22: '88px',
        26: '104px',
        30: '120px',
        34: '136px',
      },

      /* ── Transition Timing (bound to tokens.css single source of truth) ── */
      transitionTimingFunction: {
        'spring-bounce': 'var(--ease-spring-bounce)',
        'spring-smooth': 'var(--ease-spring-smooth)',
        'spring-snappy': 'var(--ease-spring-snappy)',
        'spring-soft': 'var(--ease-spring-soft)',
        editorial: 'var(--ease-editorial)',
        premium: 'var(--ease-premium)',
        'premium-bouncy': 'var(--ease-spring-bouncy)',
      },

      transitionDuration: {
        0: '0ms',
        75: '75ms',
        100: '100ms',
        150: '150ms',
        200: '200ms',
        300: '300ms',
        500: '500ms',
        480: '480ms',
        540: '540ms',
      },

      /* ── Z-Index ────────────────────────────────────────────────────── */
      zIndex: {
        base: '0',
        sticky: '100',
        nav: '200',
        dropdown: '300',
        overlay: '1000',
        modal: '1100',
        toast: '1500',
        'error-boundary': '1600',
        splash: '2000',
      },
    },
  },
  plugins: [],
};
