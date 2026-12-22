import { ElementType, parseDocument } from 'htmlparser2'

import { IS_TEST_BUILD } from '@/config'
import { fixedColors } from '@/theme/effects'
import { colors } from '@/theme/values.generated'
import { DROPPED, safeLink, type Picture } from './html'

// An e-mail comes from anyone. The page that draws it runs no script and never sees the session (EmailPage, in
// modules/visualizador). Here it also loses everything that is not text, layout or picture, by the lists of the web
// (lettersanitizer).

const names = (text: string) => new Set(text.split(' '))

const TAGS = names(
  'a abbr acronym address b blockquote br caption center cite code col colgroup dd del dfn div dl dt em font ' +
    'h1 h2 h3 h4 h5 h6 hr i img ins label legend li ol p pre s small span strike strong sub sup table tbody td ' +
    'tfoot th thead tr u ul wbr'
)
const WITHOUT_END = names('br col hr img wbr')

const ATTRIBUTES = names(
  'abbr align alt bgcolor border cellpadding cellspacing class color colspan dir face height hspace id lang ' +
    'reversed rowspan rules size span start style title type valign vspace width'
)

type Node = ReturnType<typeof parseDocument>['children'][number]
type Element = Extract<Node, { attribs: object }>

const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Wider than any iPhone held upright: a page made for the screen of a computer.
const WIDE = 420
const CELLS = names('td th col colgroup')

/**
 * fluid makes what fills the page on a computer fill the phone, instead of making the whole page smaller to fit.
 * The cells of a row share what there is.
 */
function fluid(width: string, tag?: string) {
  const points = /^\s*[\d.]+\s*pt/i.test(width) ? 4 / 3 : 1
  const isWide = /^\s*[\d.]+\s*(?:px|pt)?\s*$/i.test(width) && parseFloat(width) * points > WIDE
  if (!isWide) return width
  return tag && CELLS.has(tag) ? 'auto' : '100%'
}

/**
 * tameCss leaves out what takes an e-mail out of its place: a fixed position covers the rest, and a height
 * measured by the window would grow with the frame that follows it.
 */
const tameCss = (css: string, tag?: string) =>
  css
    .replace(/(?<![-\w])position\s*:[^;}]*/gi, '')
    .replace(/(?<![\d.])[\d.]+\s*[sld]?v(?:h|b|max|min)\b/gi, 'auto')
    .replace(
      /(?<![-\w])(width\s*:\s*)([\d.]+p[xt])/gi,
      (_, property, width) => property + fluid(width, tag)
    )

function pictureAddress({ src }: Element['attribs']) {
  const address = safeLink(src)
  return address && /^https?:/i.test(address) ? address : undefined
}

// A picture is a link of its own to the page, which tells what was touched without any script.
const PICTURE = 'imagem:'

/** touchedPicture is which picture of the e-mail an address of the page stands for. */
export const touchedPicture = (address: string) =>
  address.startsWith(PICTURE) ? Number(address.slice(PICTURE.length)) : undefined

/** A mark one point wide, that tells the sender the e-mail was opened, is not a picture to look at. */
const isVisible = ({ width, height }: Element['attribs']) =>
  !(parseFloat(width!) <= 2 || parseFloat(height!) <= 2)

/** holdsOnlyPictures tells a link around a picture from one with words. */
function holdsOnlyPictures(link: Element) {
  const inside: Node[] = [link]
  let found = false
  for (const next of inside) {
    if (next.type === ElementType.Text && next.data.trim()) return false
    if (!('attribs' in next)) continue
    if (next.name === 'img' && pictureAddress(next.attribs)) found ||= isVisible(next.attribs)
    for (const child of next.children) inside.push(child)
  }
  return found
}

function attributesOf({ name: tag, attribs }: Element) {
  const kept = Object.entries(attribs)
    .filter(([name]) => ATTRIBUTES.has(name))
    .map(([name, value]) => {
      if (name === 'style') return [name, tameCss(value, tag)]
      return [name, name === 'width' ? fluid(value, tag) : value]
    })
  const link = tag === 'a' ? safeLink(attribs.href) : undefined
  // A path has no meaning in a letter: it would be a page of the office's own server.
  if (link && !link.startsWith('/')) kept.push(['href', link])
  const picture = tag === 'img' && pictureAddress(attribs)
  if (picture) kept.push(['src', picture])
  return kept.map(([name, value]) => ` ${name}="${escaped(value!)}"`).join('')
}

/** cleanEmail keeps the text, the layout and the pictures of an e-mail. */
export function cleanEmail(html: string) {
  const pictures: Picture[] = []
  let styles = ''
  let body = ''
  // How many links are open around what is being written.
  let links = 0
  // What is still to be written, the next one last. Some e-mails nest hundreds of tables, too many for a function
  // that calls itself.
  const pending: (Node | string)[] = parseDocument(html).children.reverse()
  while (pending.length) {
    const next = pending.pop()!
    if (typeof next === 'string') {
      body += next
      if (next === '</a>') links--
    } else if (next.type === ElementType.Text) body += escaped(next.data)
    else if (!('attribs' in next)) continue
    else if (next.name === 'style') {
      for (const child of next.children) if ('data' in child) styles += `${child.data}\n`
    } else if (next.name === 'head' || !DROPPED.has(next.name)) {
      // Of any other tag only what is inside is kept.
      if (TAGS.has(next.name)) {
        const tag = `<${next.name}${attributesOf(next)}>`
        const opensPicture = `<a href="${PICTURE}${pictures.length}"`
        if (next.name === 'img') {
          const address = pictureAddress(next.attribs)
          const label = next.attribs.alt ?? ''
          if (address && isVisible(next.attribs)) {
            pictures.push({ address, label })
            body += links ? tag : `${opensPicture}>${tag}</a>`
          } else if (address || label) body += tag
          // Without an address and without a name it would only leave a hole.
          continue
        }
        if (next.name === 'a') {
          // As in the web, a touch on a picture shows it, and not the page it was a link to. Of two addresses the
          // first counts.
          const isPicture = !links && holdsOnlyPictures(next)
          body += isPicture ? tag.replace('<a', opensPicture) : tag
          links++
        } else body += tag
        if (!WITHOUT_END.has(next.name)) pending.push(`</${next.name}>`)
      }
      for (let at = next.children.length - 1; at >= 0; at--) pending.push(next.children[at]!)
    }
  }
  // Word wraps its styles in a comment, and "<" could end them before their time.
  styles = tameCss(styles.replace(/<!--|-->/g, '')).replace(/</g, '\\3c ')
  return { styles, body, pictures }
}

const POLICY = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  // Pictures load without asking, as in the web.
  'img-src https: http:',
  "base-uri 'none'",
  "form-action 'none'",
  // The server of the tests has no https.
  ...(IS_TEST_BUILD ? [] : ['upgrade-insecure-requests'])
].join('; ')

const { link, border, mutedForeground } = colors.light

// How the web writes an e-mail that brings no style of its own (.native-html in main.scss).
const BASE = `
body { margin: 0; background: ${fixedColors.paper}; color: ${fixedColors.ink};
  font: 16px/1.5 Inter, -apple-system, sans-serif; overflow-wrap: break-word }
p { margin: 0 0 8px }
ul, ol { margin: 8px 0 8px 24px; padding: 0 }
li { padding-left: 4px }
blockquote { margin: 8px 0; padding-left: 12px; border-left: 2px solid ${border}; color: ${mutedForeground} }
h1, h2, h3, h4, h5, h6 { margin: 0; font-size: 20px; font-weight: 700 }
a[href] { color: ${link}; text-decoration: none }
a[href^="${PICTURE}"] { -webkit-touch-callout: none }
pre, code { white-space: pre-wrap }
img[width], img:not([height]) { height: auto }`

// After the e-mail's own styles: nothing is wider than the screen. What cannot be narrower, such as a table with
// many columns, makes WebKit draw the page smaller, and two fingers enlarge it.
const FIT = '* { max-width: 100% !important; min-width: 0 !important }'

/** emailDocument is the page of an e-mail, with its text as large as the iPhone's setting asks. */
export function emailDocument(html: string, fontScale: number): string {
  const { styles, body } = cleanEmail(html)
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light">
<meta name="viewport" content="width=device-width">
<style>${BASE}</style><style>${styles}</style>
<style>${FIT} html { -webkit-text-size-adjust: ${Math.round(fontScale * 100)}% !important }</style>
</head><body>${body}</body></html>`
}
