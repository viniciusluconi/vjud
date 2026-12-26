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
const whatsapp = require('../../frontend/shared-ui/assets/icons/whatsapp.json')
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

console.log('Imagens gravadas em assets/images')
