// Draws the app's icon, the opening image and the tab bar icons from the same Material Symbols and colours
// the web uses. Run it when one of them changes: `npm run imagens`.
const fs = require('fs')
const path = require('path')
const { Resvg } = require('@resvg/resvg-js')

const { drawing } = require('./gerar-icones')
const { loadTheme } = require('./gerar-tema')

const IMAGES = path.resolve(__dirname, '../assets/images')
const { colors } = loadTheme()

// The gavel is the web's icon for Viajud.
const BRAND = drawing('gavel-rounded')

// Each tab: the web's icon for the same page, outline when idle and filled when current, as in its rail.
const TABS = {
  inicio: ['home-outline-rounded', 'home-rounded'],
  intimacoes: ['mail-outline-rounded', 'mail-rounded'],
  processos: ['folder-open-outline-rounded', 'folder-open-rounded'],
  conversas: ['chat-outline-rounded', 'chat-rounded'],
  mais: ['menu-rounded', 'menu-rounded']
}

function save(name, svg, width) {
  const file = path.join(IMAGES, name)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(
    file,
    new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng()
  )
}

/** symbol draws a 24-unit icon centred on a square of `size`, taking `share` of its width. */
function symbol(shape, { size, share, color, background }) {
  const side = size * share
  const at = (size - side) / 2
  const fill = background ? `<rect width="${size}" height="${size}" fill="${background}"/>` : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${fill}` +
    `<g transform="translate(${at} ${at}) scale(${side / 24})"><path fill="${color}" d="${shape}"/></g></svg>`
  )
}

const ICON = { size: 1024, share: 0.62 }
save(
  'icone.png',
  symbol(BRAND, {
    ...ICON,
    color: colors.light.primaryForeground,
    background: colors.light.primary
  }),
  1024
)
save(
  'icone-escuro.png',
  symbol(BRAND, { ...ICON, color: colors.dark.primary, background: colors.dark.background }),
  1024
)
save(
  'icone-tonalizado.png',
  symbol(BRAND, { ...ICON, color: '#ffffff', background: '#000000' }),
  1024
)
save('abertura.png', symbol(BRAND, { size: 448, share: 1, color: colors.light.primary }), 448)
save('abertura-escura.png', symbol(BRAND, { size: 448, share: 1, color: colors.dark.primary }), 448)

for (const [tab, shapes] of Object.entries(TABS)) {
  for (const [index, name] of shapes.entries()) {
    const svg = symbol(drawing(name), { size: 24, share: 1, color: '#000000' })
    for (const scale of [1, 2, 3]) {
      save(
        `abas/${tab}${index ? '-ativa' : ''}${scale > 1 ? `@${scale}x` : ''}.png`,
        svg,
        24 * scale
      )
    }
  }
}
console.log('Imagens gravadas em assets/images')
