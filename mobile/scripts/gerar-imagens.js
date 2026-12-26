// Draws the app's icon and the opening image from the web's own gavel and colours. Run it when one of them changes: `npm run imagens`.
const fs = require('fs')
const path = require('path')
const { Resvg } = require('@resvg/resvg-js')

const { loadTheme } = require('./gerar-tema')

const IMAGES = path.resolve(__dirname, '../assets/images')
const { colors } = loadTheme()
const material = require('@iconify-json/material-symbols/icons.json')

/** drawing gives a Material Symbol, the web's icons, as one SVG path. */
const drawing = (name) =>
  /d="([^"]+)"/.exec(material.icons[material.aliases?.[name]?.parent ?? name].body)[1]

// The gavel is the web's icon for Viajud.
const BRAND = drawing('gavel-rounded')

function save(name, svg, width) {
  const file = path.join(IMAGES, name)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(
    file,
    new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng()
  )
}

/** symbol draws a 24-unit icon centred on a square of `size`, taking `share` of its width. */
function symbol(shape, { size, share, color }) {
  const side = size * share
  const at = (size - side) / 2
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<g transform="translate(${at} ${at}) scale(${side / 24})"><path fill="${color}" d="${shape}"/></g></svg>`
  )
}

// The app's icon has layers: the iPhone gives them light and depth, and makes the dark, tinted and older versions.
const rgb = (color) =>
  [1, 3, 5].map((at) => (parseInt(color.slice(at, at + 2), 16) / 255).toFixed(5))
const icon = path.join(IMAGES, '../vjud.icon')
fs.mkdirSync(path.join(icon, 'Assets'), { recursive: true })
fs.writeFileSync(
  path.join(icon, 'Assets/martelo.svg'),
  symbol(BRAND, { size: 1024, share: 0.62, color: '#ffffff' })
)
fs.writeFileSync(
  path.join(icon, 'icon.json'),
  `${JSON.stringify(
    {
      fill: { 'automatic-gradient': `srgb:${[...rgb(colors.light.brand), '1.00000'].join()}` },
      groups: [
        {
          layers: [{ 'image-name': 'martelo.svg', name: 'martelo' }],
          shadow: { kind: 'neutral', opacity: 0.5 },
          translucency: { enabled: true, value: 0.5 }
        }
      ],
      'supported-platforms': { circles: ['watchOS'], squares: 'shared' }
    },
    null,
    2
  )}\n`
)

save('abertura.png', symbol(BRAND, { size: 448, share: 1, color: colors.light.brand }), 448)
save('abertura-escura.png', symbol(BRAND, { size: 448, share: 1, color: colors.dark.brand }), 448)

// The tabs, which the iPhone paints: an icon as it is and, while its tab is open, filled. The ones WhatsApp Web has are its
// own.
const TAB = 28
const whatsapp = require('./whatsapp.json')
const pathsOf = (name) => whatsapp[name]?.paths ?? [[drawing(name)]]
const TABS = {
  inicio: ['home-outline-rounded', 'home-rounded'],
  intimacoes: ['IcMail', 'mail-rounded'],
  conversas: ['WdsIcChat', 'WdsIcChatFilled'],
  mais: ['pending-outline-rounded', 'pending-rounded']
}
for (const [tab, icons] of Object.entries(TABS)) {
  for (const [index, name] of icons.entries()) {
    const shapes = pathsOf(name).map(
      ([shape, rule = 'nonzero']) => `<path fill-rule="${rule}" d="${shape}"/>`
    )
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${shapes.join('')}</svg>`
    const file = `abas/${tab}${index ? '-aberta' : ''}`
    for (const scale of [1, 2, 3])
      save(`${file}${scale > 1 ? `@${scale}x` : ''}.png`, svg, TAB * scale)
  }
}

// The background of a conversation: outlines of what a law office works with, turned and spread, on a tile that repeats
// without a seam. Only the panel has it.
const TILE = { width: 440, height: 480 }
/** How thick the lines are. The icons' own are cut down to it. */
const LINE = 1.4
const LARGE = [
  'balance',
  'account-balance-outline',
  'folder-open-outline',
  'menu-book-outline',
  'gavel',
  'work-outline',
  'contract-outline',
  'calendar-month-outline',
  'history-edu-outline',
  'inventory-2-outline',
  'home-outline',
  'eyeglasses-outline',
  'local-cafe-outline',
  'print-outline'
]
const SMALL = [
  'mail-outline',
  'chat-outline',
  'attach-file',
  'edit-outline',
  'schedule-outline',
  'description-outline',
  'bookmark-outline',
  'key-outline',
  'lightbulb-outline',
  'call-outline',
  'workspace-premium-outline',
  'lock-outline',
  'search',
  'ink-pen-outline',
  'drafts-outline',
  'chat-bubble-outline',
  'keep-outline',
  'fact-check-outline'
]

// The same numbers every time: the drawing only changes when this file does.
let seed = 1005
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const between = (least, most) => least + (most - least) * random()

const placed = []

/** The distance between two centres. What leaves the tile by one side comes in by the other. */
function distance(one, other) {
  const [x, y] = [Math.abs(one.x - other.x), Math.abs(one.y - other.y)]
  return Math.hypot(Math.min(x, TILE.width - x), Math.min(y, TILE.height - y))
}

/** place puts a drawing in the tightest of the free spots it tries, far from its equals. False when there is none. */
function place(name, size, { room, tries }) {
  let best
  for (let left = tries; left; left--) {
    const spot = { name, size, x: between(0, TILE.width), y: between(0, TILE.height), free: 1e9 }
    for (const other of placed) {
      const apart = distance(spot, other)
      if (name && other.name === name && apart < 3.5 * size) spot.free = 0
      spot.free = Math.min(spot.free, apart - (size + other.size) * 0.57)
    }
    if (spot.free > room && !(best && best.free <= spot.free)) best = spot
  }
  if (best) placed.push({ ...best, turn: between(-35, 35) })
  return Boolean(best)
}

/** outline draws one of them, white over black: a mask is made of light. */
function outline({ name, size, turn }, x, y, index) {
  const at = `transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(0)})`
  const half = ((size - LINE) / 2).toFixed(1)
  if (!name) {
    const bar = `M-${half} 0H${half}`
    if (index % 3 === 0) return `<circle ${at}" r="${half}"/>`
    return `<path ${at}" d="${index % 3 === 1 ? `${bar}M0-${half}V${half}` : bar}"/>`
  }
  const scale = size / 24
  const shape = `<path ${at} scale(${scale.toFixed(3)}) translate(-12 -12)" d="${drawing(`${name}-rounded`)}"`
  // The only solid one: its edge is drawn, instead of being cut.
  if (name === 'gavel') {
    return `${shape} fill="black" stroke-width="${(2 * LINE) / scale}" paint-order="stroke"/>`
  }
  return `${shape} fill="white" stroke="black" stroke-width="${2 - LINE / scale}"/>`
}

for (const name of [...LARGE, ...LARGE, ...LARGE])
  place(name, between(37, 45), { room: 2, tries: 1200 })
for (let failures = 0; failures < SMALL.length;)
  for (const name of SMALL) if (!place(name, between(25, 31), { room: 2, tries: 1200 })) failures++
for (let failures = 0; failures < 12;)
  if (!place('', between(3.5, 6.5), { room: 5, tries: 60 })) failures++

const area = `x="0" y="0" width="${TILE.width}" height="${TILE.height}"`
const shapes = placed.map((one, index) =>
  [-TILE.width, 0, TILE.width]
    .flatMap((x) => [-TILE.height, 0, TILE.height].map((y) => [one.x + x, one.y + y]))
    .filter(
      ([x, y]) =>
        Math.abs(x - TILE.width / 2) < TILE.width / 2 + one.size &&
        Math.abs(y - TILE.height / 2) < TILE.height / 2 + one.size
    )
    .map(([x, y]) => outline(one, x, y, index))
    .join('')
)
const background =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${TILE.width} ${TILE.height}">` +
  `<mask id="lines" maskUnits="userSpaceOnUse" ${area}><rect ${area}/>` +
  `<g fill="none" stroke="white" stroke-width="${LINE}" stroke-linecap="round">${shapes.join('')}</g>` +
  `</mask><rect ${area} mask="url(#lines)"/></svg>`

// The web paints it behind its conversations, as a mask (`.chat-wallpaper` in main.scss).
const web = path.resolve(__dirname, '../../frontend/shared-ui/assets/images')
fs.mkdirSync(web, { recursive: true })
fs.writeFileSync(path.join(web, 'chat-doodle.svg'), `${background}\n`)

console.log('Imagens gravadas em assets/images')
