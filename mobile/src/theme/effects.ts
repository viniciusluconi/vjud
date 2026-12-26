/** The shadows of what floats. They are the same in both themes; cards, fields and buttons have none. */
export const shadows = {
  menu: '0 6px 20px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(0, 0, 0, 0.05)',
  large: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)',
  small: '0 1px 3px rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)',
  bubble: '0 1px 0.5px rgba(11, 20, 26, 0.13)'
} as const

/** Colours the web writes outside its theme, for things that keep them in both themes. */
export const fixedColors = {
  whatsapp: '#25d366',
  white: '#ffffff',
  black: '#000000',
  /** An e-mail from outside keeps its own colours, over white paper. */
  paper: '#ffffff',
  ink: '#1a1a1a',
  /** Over a photo: the shadow of what is written on it, and the read ticks, lighter than the theme's. */
  photoShadow: 'rgba(0, 0, 0, 0.4)',
  readOverPhoto: '#53bdeb',
  /** The page of each kind of document. */
  file: {
    pdf: '#d10335',
    text: '#007bfc',
    sheet: '#1daa61',
    slides: '#fa6533',
    archive: '#7f66ff'
  }
} as const
