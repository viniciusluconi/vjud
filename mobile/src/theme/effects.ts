/** What dims the screen behind a sheet or a dialog. */
export const veil = 'rgba(0, 0, 0, 0.4)'

/** The web's shadows. They are the same in both themes; cards, fields and buttons have none. */
export const shadows = {
  menu: '0 6px 18px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.05)',
  large: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)',
  medium: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)',
  small: '0 1px 3px rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)',
  bubble: '0 1px 0.5px rgba(11, 20, 26, 0.13)',
  composer: '0 0 3px rgba(0, 0, 0, 0.06), 0 2px 6px rgba(0, 0, 0, 0.05)'
} as const

/** Colours the web writes outside its theme, for things that keep them in both themes. */
export const fixedColors = {
  whatsapp: '#25d366',
  assistant: '#216bd4',
  white: '#ffffff',
  black: '#000000',
  /** An e-mail from outside keeps its own colours, over white paper. */
  paper: '#ffffff',
  ink: '#1a1a1a',
  /** Over a photo: the shadow of what is written on it, and the read ticks, lighter than the theme's. */
  photoShadow: 'rgba(0, 0, 0, 0.4)',
  readOverPhoto: { light: '#9bbcec', dark: '#c3e3ff' },
  /** The flash of a message found by a search or a mention. */
  flash: { light: 'rgba(251, 191, 36, 0.35)', dark: 'rgba(250, 204, 21, 0.2)' },
  file: {
    pdf: '#ef4444',
    text: '#3b82f6',
    sheet: '#16a34a',
    slides: '#f97316',
    archive: '#d97706'
  }
} as const
