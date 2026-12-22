// Writes src/theme/values.generated.ts from the web's own theme: the CSS variables of main.scss and the
// scales of tailwind.config.cjs. The app never carries a colour or radius typed by hand, and
// src/theme/values.test.ts fails when the web changes and this file was not run again.
//
//   node scripts/gerar-tema.js           writes the file
//   node scripts/gerar-tema.js --conferir   only checks it
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '../..')
const SCSS = path.join(ROOT, 'frontend/shared-ui/assets/styles/main.scss')
const TAILWIND = path.join(ROOT, 'frontend/tailwind.config.cjs')
const OUTPUT = path.resolve(__dirname, '../src/theme/values.generated.ts')

const REM = 16

// Tailwind's own scales, which the web uses without changing: [size, line height] and weights.
const TEXT_SIZES = {
  xs: [12, 16],
  sm: [14, 20],
  base: [16, 24],
  lg: [18, 28],
  xl: [20, 28],
  '2xl': [24, 32],
  '3xl': [30, 36]
}
const WEIGHTS = { normal: 400, medium: 500, semibold: 600, bold: 700 }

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
  // What only exists as a CSS variable: the conversation, the avatars and the scrollbar.
  for (const [name, value] of Object.entries(variables)) {
    if (!/^(chat|avatar|scrollbar)-/.test(name)) continue
    const color = parseColor(value, variables)
    if (color) colors[camel(name)] = formatColor(color)
  }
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

/** readText gives the typography roles of the stylesheet's `ui-…` classes. */
function readText(rules) {
  const roles = {}
  for (const { selector, body } of rules) {
    const name = /^\.ui-([\w-]+)$/.exec(selector)
    if (!name) continue
    const classes = body.replace(/@apply|;/g, ' ').split(/\s+/)
    const size = classes.map((item) => TEXT_SIZES[item.replace(/^text-/, '')]).find(Boolean)
    const weight = classes.map((item) => WEIGHTS[item.replace(/^font-/, '')]).find(Boolean)
    const leading = classes.map((item) => /^leading-(\d+)$/.exec(item)).find(Boolean)
    roles[camel(name[1])] = {
      size: size[0],
      lineHeight: leading ? +leading[1] * 4 : size[1],
      weight: weight ?? WEIGHTS.normal,
      color: classes.includes('text-muted-foreground') ? 'mutedForeground' : 'foreground'
    }
  }
  return roles
}

/** readBubble gives the shape of a message bubble and of its tail. */
function readBubble(rules) {
  const bubble = rules.find(
    (rule) => rule.selector === '.message-bubble' && /@apply/.test(rule.body)
  ).body
  const tail = rules.find((rule) => rule.selector === '.chat-tail').body
  const media = rules.find((rule) => rule.selector === '.message-bubble.message-bubble-media').body
  const shadow = /box-shadow:\s*0 ([\d.]+)px ([\d.]+)px rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(
    bubble
  )
  const step = (name) => +new RegExp(`${name}-([\\d.]+)`).exec(bubble)[1] * 4
  return {
    radius: +/rounded-\[([\d.]+)px\]/.exec(bubble)[1],
    paddingHorizontal: step('px'),
    paddingVertical: step('py'),
    mediaPadding: +/padding:\s*([\d.]+)px/.exec(media)[1],
    tailWidth: +/width:\s*([\d.]+)px/.exec(tail)[1],
    tailHeight: +/height:\s*([\d.]+)px/.exec(tail)[1],
    shadowOffset: +shadow[1],
    shadowBlur: +shadow[2],
    shadowColor: formatColor([+shadow[3], +shadow[4], +shadow[5], +shadow[6]])
  }
}

const curve = (value) => value.match(/[\d.]+/g).map(Number)

/** readTheme reads both web files into the app's theme. */
function readTheme(scss, tailwind) {
  const rules = readRules(scss)
  const variables = readVariables(rules)
  const extend = loadTailwind(tailwind)
  return {
    colors: {
      light: readColors(variables.light, extend.colors),
      dark: readColors(variables.dark, extend.colors)
    },
    radius: readRadius(extend.borderRadius, variables.light),
    fontFamily: extend.fontFamily.sans[0],
    text: readText(rules),
    bubble: readBubble(rules),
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
  const blocks = Object.entries({ ...theme, textSizes: TEXT_SIZES }).map(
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
  const source = generate()
  if (process.argv.includes('--conferir')) {
    if (!fs.existsSync(OUTPUT) || fs.readFileSync(OUTPUT, 'utf8') !== source) {
      console.error('O tema do app difere do web. Rode: npm run tema')
      process.exit(1)
    }
    console.log('Tema em dia com o web.')
  } else {
    fs.writeFileSync(OUTPUT, source)
    console.log(`Gravado: ${path.relative(process.cwd(), OUTPUT)}`)
  }
}
