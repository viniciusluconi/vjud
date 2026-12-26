// Writes src/theme/values.generated.ts from the web's own theme: the CSS variables of main.scss and the
// scales of tailwind.config.cjs. The only colours typed by hand are the ones below, read in WhatsApp Business
// Web, and src/theme/values.test.ts fails when the web changes and this file was not run again.
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '../..')
const SCSS = path.join(ROOT, 'frontend/shared-ui/assets/styles/main.scss')
const TAILWIND = path.join(ROOT, 'frontend/tailwind.config.cjs')
const OUTPUT = path.resolve(__dirname, '../src/theme/values.generated.ts')

const REM = 16

/**
 * What the app has in other colours than the panel. They were read in WhatsApp Business Web: what is pressed or chosen is
 * nearly black, or white in the dark theme, and a conversation has the blue theme.
 */
const PHONE = {
  light: {
    border: 'rgba(0, 0, 0, 0.1)',
    ring: '#171616',
    primary: '#171616',
    primaryForeground: '#ffffff',
    tonal: '#f1eeeb',
    tonalForeground: '#262524',
    unread: '#25d366',
    unreadForeground: '#ffffff',
    canvas: '#ffffff',
    chatWallpaper: '#ffffff',
    chatBubbleIn: '#eeeeee',
    chatBubbleOut: '#2a91fd',
    chatNotice: 'rgba(238, 238, 238, 0.9)',
    chatAccent: '#2a91fd',
    chatAccentForeground: '#ffffff',
    chatAudioPlayed: '#2a91fd',
    chatAudioDot: '#2a91fd',
    page: '#f7f5f3',
    chosen: '#f1eeeb',
    chosenForeground: '#262524',
    chosenBorder: 'rgba(0, 0, 0, 0.2)',
    attachGrey: '#3a5564',
    tray: '#f7f5f3',
    trayButton: '#ffffff',
    grabber: '#b3b3b3'
  },
  dark: {
    border: 'rgba(255, 255, 255, 0.1)',
    ring: '#fafafa',
    primary: '#fafafa',
    primaryForeground: '#0a0a0a',
    tonal: '#242626',
    tonalForeground: '#f4f4f4',
    unread: '#25d366',
    unreadForeground: '#0a0a0a',
    canvas: '#161717',
    chatWallpaper: '#161717',
    chatBubbleIn: '#242626',
    chatBubbleOut: '#06478d',
    chatNotice: '#1d1f1f',
    chatAccent: '#007bfc',
    chatAccentForeground: '#ffffff',
    chatAudioPlayed: '#53a6fd',
    chatAudioDot: '#53a6fd',
    card: '#1d1f1f',
    page: '#161717',
    chosen: '#242626',
    chosenForeground: '#f4f4f4',
    chosenBorder: 'rgba(255, 255, 255, 0.1)',
    attachGrey: '#bdbdbd',
    tray: '#161717',
    trayButton: '#242626',
    grabber: '#5e6060'
  }
}

/** On a bubble that was sent everything is white. */
const sentColors = (quiet) => ({
  foreground: '#ffffff',
  foregroundLighter: quiet,
  mutedForeground: quiet,
  primary: '#ffffff',
  primaryText: '#ffffff',
  brand: '#ffffff',
  link: '#ffffff',
  success: '#ffffff',
  successText: '#ffffff',
  destructive: '#ffffff',
  destructiveText: '#ffffff',
  warningText: '#ffffff',
  border: 'rgba(255, 255, 255, 0.3)',
  muted: 'rgba(0, 0, 0, 0.2)',
  chatHoverStrong: 'rgba(0, 0, 0, 0.2)',
  chatQuote: 'rgba(0, 0, 0, 0.2)',
  chatTickRead: '#ffffff',
  chatAudioPlayed: '#ffffff',
  chatAudioDot: '#ffffff'
})

/** What changes inside a bubble. The quiet white is WhatsApp's, at 0.8, over the blue of each theme. */
const BUBBLES = {
  in: { light: { link: '#2a91fd' }, dark: { link: '#2a91fd' } },
  out: { light: sentColors('#d4e9ff'), dark: sentColors('#cddae8') }
}

const camel = (name) => name.replace(/-+([a-z0-9])/g, (_, letter) => letter.toUpperCase())

/** readRules lists the innermost rules of a stylesheet as { selector, body }, without comments. */
function readRules(source) {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  const rules = []
  const stack = [{ selector: '', body: '' }]
  let head = ''
  for (const char of text) {
    if (char === '{') {
      stack.push({ selector: head.trim(), body: '' })
      head = ''
    } else if (char === '}') {
      const rule = stack.pop()
      rule.body += head
      rules.push(rule)
      head = ''
    } else {
      head += char
      if (char === ';') {
        stack[stack.length - 1].body += head
        head = ''
      }
    }
  }
  return rules
}

/** readVariables gives the CSS variables of each theme; the dark one keeps what it does not change. */
function readVariables(rules) {
  const light = {}
  const dark = {}
  for (const { selector, body } of rules) {
    const names = selector.split(',').map((name) => name.trim())
    const target =
      names.includes(':root') || names.includes('.light')
        ? light
        : names.includes('.dark')
          ? dark
          : null
    if (!target) continue
    for (const [, name, value] of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g))
      target[name] = value.trim()
  }
  return { light, dark: { ...light, ...dark } }
}

function hslToRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l)
  const channel = (n) => {
    const k = (n + h / 30) % 12
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return [channel(0), channel(8), channel(4)]
}

/** splitArguments splits on the commas outside parentheses. */
function splitArguments(text) {
  const parts = ['']
  let depth = 0
  for (const char of text) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (char === ',' && depth === 0) parts.push('')
    else parts[parts.length - 1] += char
  }
  return parts.map((part) => part.trim())
}

/** parseColor evaluates a colour of the stylesheet to [r, g, b, a], or null when it is not a colour. */
function parseColor(value, variables) {
  const text = value
    .replace(/var\(--([\w-]+)\)/g, (_, name) => {
      if (!(name in variables))
        throw new Error(`main.scss uses --${name}, which it does not define`)
      return variables[name]
    })
    .trim()
  if (/var\(/.test(text)) return parseColor(text, variables)

  const hex = /^#([0-9a-f]{6})$/i.exec(text)
  if (hex) return [0, 2, 4].map((at) => parseInt(hex[1].slice(at, at + 2), 16)).concat(1)

  const triplet = /^(?:hsl\()?\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*(?:\/\s*([\d.]+))?\s*\)?$/.exec(
    text
  )
  if (triplet) {
    const [, h, s, l, a = '1'] = triplet
    return [...hslToRgb(+h, +s / 100, +l / 100), +a]
  }

  const rgb = /^rgb\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(text)
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3], +(rgb[4] ?? 1)]

  const mix = /^color-mix\(in srgb,([\s\S]+)\)$/.exec(text)
  if (mix) {
    const [first, second] = splitArguments(mix[1])
    const share = /\s([\d.]+)%$/.exec(first)
    const weight = share ? +share[1] / 100 : 0.5
    const a = parseColor(first.replace(/\s[\d.]+%$/, ''), variables)
    const b = parseColor(second === 'white' ? '#ffffff' : second, variables)
    return a.map((channel, index) => channel * weight + b[index] * (1 - weight))
  }
  return null
}

function formatColor([r, g, b, a]) {
  const channels = [r, g, b].map((channel) => Math.round(channel))
  if (a >= 1) return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
  return `rgba(${channels.join(', ')}, ${+a.toFixed(3)})`
}

/** loadTailwind runs the web's Tailwind file with stand-ins for its plugins, which the app does not install. */
function loadTailwind(source) {
  const module = { exports: {} }
  const stubs = {
    'tailwindcss/plugin': (plugin) => plugin,
    'tailwindcss/defaultTheme': { fontFamily: { sans: [] } }
  }
  new Function('module', 'exports', 'require', source)(
    module,
    module.exports,
    (name) => stubs[name] ?? {}
  )
  return module.exports.theme.extend
}

/** colorNames flattens Tailwind's colours to the app's names: { primaryForeground: 'hsl(var(--…))' }. */
function colorNames(colors) {
  const names = {}
  for (const [name, value] of Object.entries(colors)) {
    if (typeof value === 'string') names[camel(name)] = value
    else {
      for (const [shade, color] of Object.entries(value)) {
        names[camel(shade === 'DEFAULT' ? name : `${name}-${shade}`)] = color
      }
    }
  }
  return names
}

function readColors(variables, tailwindColors) {
  const colors = {}
  for (const [name, value] of Object.entries(colorNames(tailwindColors))) {
    colors[name] = formatColor(parseColor(value, variables))
  }
  // What only exists as a CSS variable: the conversation, the avatars, the attachments and the scrollbar.
  for (const [name, value] of Object.entries(variables)) {
    if (!/^(chat|avatar|attach|scrollbar)-/.test(name)) continue
    const color = parseColor(value, variables)
    if (color) colors[camel(name)] = formatColor(color)
  }
  // The panel's drawing behind a conversation is not in the app.
  delete colors.chatDoodle
  return colors
}

const pixels = (value) => (value.endsWith('rem') ? parseFloat(value) * REM : parseFloat(value))

function readRadius(scale, variables) {
  const base = pixels(variables.radius)
  return Object.fromEntries(
    Object.entries(scale)
      .map(([name, value]) => {
        const shift = /calc\(var\(--radius\)\s*([+-])\s*(\d+)px\)/.exec(value)
        return [name, shift ? base + (shift[1] === '+' ? 1 : -1) * +shift[2] : base]
      })
      .sort((a, b) => a[1] - b[1])
  )
}

const curve = (value) => value.match(/[\d.]+/g).map(Number)

/** readTheme reads both web files into the app's theme. */
function readTheme(scss, tailwind) {
  const rules = readRules(scss)
  const variables = readVariables(rules)
  const extend = loadTailwind(tailwind)
  return {
    colors: {
      light: { ...readColors(variables.light, extend.colors), ...PHONE.light },
      dark: { ...readColors(variables.dark, extend.colors), ...PHONE.dark }
    },
    bubbles: BUBBLES,
    radius: readRadius(extend.borderRadius, variables.light),
    easing: Object.fromEntries(
      Object.entries(extend.transitionTimingFunction).map(([name, value]) => [name, curve(value)])
    )
  }
}

function toSource(value, indent = '') {
  if (Array.isArray(value)) return `[${value.join(', ')}]`
  if (value && typeof value === 'object') {
    const inner = `${indent}  `
    const lines = Object.entries(value).map(([key, item]) => {
      const name = /^[A-Za-z_$][\w$]*$/.test(key) ? key : `'${key}'`
      return `${inner}${name}: ${toSource(item, inner)}`
    })
    return `{\n${lines.join(',\n')}\n${indent}}`
  }
  return typeof value === 'string' ? `'${value}'` : String(value)
}

function render(theme) {
  const blocks = Object.entries(theme).map(
    ([name, value]) => `export const ${name} = ${toSource(value)} as const\n`
  )
  return (
    '// Generated by scripts/gerar-tema.js from frontend/shared-ui/assets/styles/main.scss and\n' +
    '// frontend/tailwind.config.cjs. Do not edit: run `npm run tema`.\n\n' +
    blocks.join('\n')
  )
}

/**
 * loadTheme gives the theme the web has now.
 * @returns {{ colors: Record<'light' | 'dark', Record<string, string>> }}
 */
const loadTheme = () => readTheme(fs.readFileSync(SCSS, 'utf8'), fs.readFileSync(TAILWIND, 'utf8'))

const generate = () => render(loadTheme())

module.exports = { OUTPUT, generate, loadTheme }

if (require.main === module) {
  fs.writeFileSync(OUTPUT, generate())
  console.log(`Gravado: ${path.relative(process.cwd(), OUTPUT)}`)
}
