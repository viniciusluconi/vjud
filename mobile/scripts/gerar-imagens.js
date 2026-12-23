// Draws the app's icon and the opening image from the web's own gavel and colours. Run it when one of them changes: `npm run imagens`.
const fs = require('fs')
const path = require('path')
const { Resvg } = require('@resvg/resvg-js')

const { drawing } = require('./gerar-icones')
const { loadTheme } = require('./gerar-tema')

const IMAGES = path.resolve(__dirname, '../assets/images')
const { colors } = loadTheme()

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

console.log('Imagens gravadas em assets/images')
