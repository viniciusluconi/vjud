const animate = require("tailwindcss-animate")
const typography = require("@tailwindcss/typography")
const plugin = require("tailwindcss/plugin")
const defaultTheme = require("tailwindcss/defaultTheme")

// Apple's emoji where the system has them, as on WhatsApp, and Google's everywhere else: the system's or the
// ones that come with the app (static/public/static/fonts.css). They go before the system's text fonts, which
// draw some emoji as plain symbols.
const EMOJI_FONTS = ['"Apple Color Emoji"', '"Noto Color Emoji"', '"Noto Color Emoji Web"', '"Segoe UI Emoji"']

const canHover = plugin(({ addVariant }) => addVariant("can-hover", "@media (hover: hover) and (pointer: fine)"))

/** @type {import('tailwindcss').Config} */
module.exports = {
  mode: 'jit',
  darkMode: "class",
  safelist: ["dark", "animate-fade-in"],
  prefix: "",

  content: [
    './apps/main/src/**/*.{js,ts,vue}',
    './apps/widget/src/**/*.{js,ts,vue}',
    './shared-ui/**/*.{js,ts,vue}',
  ],

  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        '2xl': '1400px'
      }
    },
    extend: {
      fontFamily: {
        sans: ['Roboto Variable', 'Roboto', ...EMOJI_FONTS, ...defaultTheme.fontFamily.sans],
        emoji: [...EMOJI_FONTS, 'sans-serif']
      },
      height: {
        screen: '100dvh'
      },
      minHeight: {
        screen: '100dvh'
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        outline: 'var(--outline)',
        ring: 'hsl(var(--ring))',
        dimmer: 'var(--dimmer)',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        'foreground-lighter': 'hsl(var(--foreground-lighter))',
        rail: 'hsl(var(--rail-background))',
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))'
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
          text: 'hsl(var(--primary-text))'
        },
        // WhatsApp's green: the name of the app, the time of what is unread, a switch that is on, the drawings.
        brand: 'hsl(var(--brand))',
        // The count of what was not read.
        unread: {
          DEFAULT: 'hsl(var(--unread))',
          foreground: 'hsl(var(--unread-foreground))'
        },
        // The blue of a conversation: the button that sends.
        'chat-accent': {
          DEFAULT: 'var(--chat-accent)',
          foreground: 'var(--chat-accent-foreground)'
        },
        tonal: {
          DEFAULT: 'hsl(var(--tonal))',
          foreground: 'hsl(var(--tonal-foreground))'
        },
        disabled: {
          DEFAULT: 'hsl(var(--disabled))',
          foreground: 'hsl(var(--disabled-foreground))'
        },
        inverse: {
          DEFAULT: 'hsl(var(--inverse))',
          foreground: 'hsl(var(--inverse-foreground))'
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))'
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
          text: 'hsl(var(--destructive-text))',
          // What a notice of trouble is written over.
          soft: 'hsl(var(--destructive-soft))'
        },
        success: {
          DEFAULT: 'hsl(var(--success))',
          foreground: 'hsl(var(--success-foreground))',
          text: 'hsl(var(--success-text))',
          soft: 'hsl(var(--success-soft))'
        },
        warning: {
          DEFAULT: 'hsl(var(--warning))',
          foreground: 'hsl(var(--warning-foreground))',
          text: 'hsl(var(--warning-text))',
          soft: 'hsl(var(--warning-soft))'
        },
        link: 'hsl(var(--link))',
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))'
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))'
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))'
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))'
        },
        private: 'hsl(var(--private))',
        canvas: 'hsl(var(--canvas))'
      },
      // WhatsApp fills with one shade and writes with another, darker on white. So text-primary, text-success,
      // text-destructive and text-warning are the readable shade, while bg-, border-, ring- and fill- keep the fill's.
      textColor: {
        primary: { DEFAULT: 'hsl(var(--primary-text))' },
        success: { DEFAULT: 'hsl(var(--success-text))' },
        destructive: { DEFAULT: 'hsl(var(--destructive-text))' },
        warning: { DEFAULT: 'hsl(var(--warning-text))' }
      },
      borderRadius: {
        xl: 'calc(var(--radius) + 4px)',
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)'
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
        drawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
        // WhatsApp Web's own curves: a menu, a dialog coming and going, a screen pushed over another, a pressed button.
        menu: 'cubic-bezier(0.17, 0.17, 0, 1)',
        dialog: 'cubic-bezier(0.19, 0.73, 0.28, 1)',
        leave: 'cubic-bezier(0.69, 0, 0.79, 0.14)',
        push: 'cubic-bezier(0.1, 0.82, 0.25, 1)',
        press: 'cubic-bezier(0.31, 0.94, 0.34, 1)',
        'press-filled': 'cubic-bezier(0.2, 0, 0, 1)',
        // What the pointer reveals in a bubble, and the panel that slides in at the right.
        reveal: 'cubic-bezier(0.14, 0.62, 0.33, 0.9)',
        panel: 'cubic-bezier(0.25, 0.1, 0.25, 1)'
      },
      transitionDuration: {
        120: '120ms'
      },
      boxShadow: {
        // WhatsApp Web's shadows: a menu, a dialog, a floating panel (emoji, calendar), a tooltip.
        menu: '0 12px 16px -4px rgb(10 10 10 / 0.1)',
        dialog: '0 2px 18px rgb(0 0 0 / 0.26), 0 8px 10px rgb(0 0 0 / 0.1)',
        panel: '0 2px 5px rgb(11 20 26 / 0.26), 0 2px 10px rgb(11 20 26 / 0.16)',
        tooltip: '0 0 20px rgb(0 0 0 / 0.2), 0 1px 0 rgb(0 0 0 / 0.04)',
        // The conversation's: under its header, around the composer, and around a round button over it.
        header: '0 1px 4px rgb(10 10 10 / 0.12)',
        composer: '0 1px 6px rgb(0 0 0 / 0.12)',
        float: '0 1px 1px rgb(10 10 10 / 0.06), 0 2px 5px rgb(10 10 10 / 0.2)',
        // The line of a field in use: with its 1px border, 1.6px.
        field: 'inset 0 0 0 0.6px hsl(var(--primary))'
      },
      letterSpacing: {
        label: '0.16px'
      },
      keyframes: {
        // The variables are what prefers-reduced-motion turns off in main.scss, leaving the fade.
        'menu-in': {
          '0%': {
            opacity: '0',
            translate: '0 var(--menu-shift, -8px)',
            scale: 'var(--menu-scale, 0.95)'
          },
          '50%': { translate: '0 0', scale: 'var(--menu-overshoot, 1.01)' },
          '100%': { opacity: '1', translate: '0 0', scale: '1' }
        },
        'menu-out': {
          from: { opacity: '1' },
          to: { opacity: '0' }
        },
        'dialog-in': {
          from: { scale: 'var(--dialog-scale, 0)' },
          to: { scale: '1' }
        },
        'dialog-content-in': {
          '0%, 40%': { opacity: '0' },
          '100%': { opacity: '1' }
        },
        'spinner-dash': {
          '0%': { strokeDasharray: '1 150', strokeDashoffset: '0' },
          '50%': { strokeDasharray: '90 150', strokeDashoffset: '-35' },
          '100%': { strokeDasharray: '90 150', strokeDashoffset: '-124' }
        },
        'dot-flashing': {
          '0%': { opacity: '0.2' },
          '100%': { opacity: '1' },
        },
        'accordion-down': {
          from: {
            height: 0
          },
          to: {
            height: 'var(--radix-accordion-content-height)'
          }
        },
        shake: {
          '0%': { transform: 'translateX(0)' },
          '15%': { transform: 'translateX(-5px)' },
          '25%': { transform: 'translateX(5px)' },
          '35%': { transform: 'translateX(-5px)' },
          '45%': { transform: 'translateX(5px)' },
          '55%': { transform: 'translateX(-5px)' },
          '65%': { transform: 'translateX(5px)' },
          '75%': { transform: 'translateX(-5px)' },
          '85%': { transform: 'translateX(5px)' },
          '95%': { transform: 'translateX(-5px)' },
          '100%': { transform: 'translateX(0)' },
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)'
          },
          to: {
            height: 0
          }
        },
        'collapsible-down': {
          from: {
            height: 0
          },
          to: {
            height: 'var(--radix-collapsible-content-height)'
          }
        },
        'collapsible-up': {
          from: {
            height: 'var(--radix-collapsible-content-height)'
          },
          to: {
            height: 0
          }
        },
        'fade-in-down': {
          '0%': {
            opacity: '0',
            transform: 'translateY(-3px)'
          },
          '100%': {
            opacity: '1',
            transform: 'translateY(0)'
          }
        },
        'swing-in': {
          from: {
            opacity: '0.4',
            transform: 'perspective(1000px) rotateX(-15deg)'
          },
          to: {
            opacity: '1',
            transform: 'perspective(1000px) rotateX(0deg)'
          }
        },
        pop: {
          '0%': {
            opacity: '0',
            transform: 'scale(0.9)'
          },
          '100%': {
            opacity: '1',
            transform: 'scale(1)'
          }
        },
        'fade-in': {
          '0%': {
            opacity: '0'
          },
          '100%': {
            opacity: '1'
          }
        },
        'fade-out': {
          '0%': {
            opacity: '1'
          },
          '100%': {
            opacity: '0'
          }
        },
        'slide-in': {
          '0%': {
            transform: 'translateY(10px)',
            opacity: '0'
          },
          '100%': {
            transform: 'translateY(0)',
            opacity: '1'
          }
        },
        'slide-out': {
          '0%': {
            transform: 'translateY(0)',
            opacity: '1'
          },
          '100%': {
            transform: 'translateY(10px)',
            opacity: '0'
          }
        }
      },
      animation: {
        'menu-in': 'menu-in 300ms cubic-bezier(0.17, 0.17, 0, 1)',
        'menu-out': 'menu-out 150ms cubic-bezier(0.17, 0.17, 0, 1) forwards',
        'dimmer-in': 'fade-in 300ms cubic-bezier(0.19, 0.73, 0.28, 1)',
        'dimmer-out': 'fade-out 300ms cubic-bezier(0.69, 0, 0.79, 0.14) forwards',
        'dialog-in': 'dialog-in 200ms cubic-bezier(0.19, 0.73, 0.28, 1)',
        'dialog-content-in': 'dialog-content-in 380ms cubic-bezier(0.47, 0, 0.745, 0.715)',
        'dialog-out': 'fade-out 300ms cubic-bezier(0.69, 0, 0.79, 0.14) forwards',
        'tooltip-in': 'fade-in 100ms linear',
        'tooltip-out': 'fade-out 100ms linear forwards',
        spinner: 'spin 2s linear infinite',
        'spinner-dash': 'spinner-dash 1.5s ease-in-out infinite',
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'collapsible-down': 'collapsible-down 0.2s ease-in-out',
        'collapsible-up': 'collapsible-up 0.2s ease-in-out',
        'fade-in-down': 'fade-in-down 0.3s ease-out',
        'swing-in': 'swing-in 150ms cubic-bezier(0.23, 1, 0.32, 1)',
        'fade-in': 'fade-in 0.3s ease-out',
        'fade-out': 'fade-out 0.3s ease-out',
        'slide-in': 'slide-in 200ms cubic-bezier(0.23, 1, 0.32, 1)',
        'slide-out': 'slide-out 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        'shake': 'shake 0.5s ease-in-out',
        'pop': 'pop 300ms cubic-bezier(0.34, 1.56, 0.64, 1)',
        'dot-flashing': 'dot-flashing 1s infinite linear alternate',
      }
    }
  },
  plugins: [animate, typography, canHover],
}
