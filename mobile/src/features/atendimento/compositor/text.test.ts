import fs from 'node:fs'
import path from 'node:path'

import { fromHtml, mentionsIn, mentionToken, referenceToken, toHtml } from './text'

const SERVER = path.resolve(__dirname, '../../../../../internal/stringutil')

/** The cases of the server's own test: [name, given, expected]. */
function serverCases(file: string) {
  const text = fs.readFileSync(path.join(SERVER, file), 'utf8')
  const literal = '(`[^`]*`|"(?:[^"\\\\]|\\\\.)*")'
  const read = (value: string) => (value.startsWith('`') ? value.slice(1, -1) : JSON.parse(value))
  return [...text.matchAll(new RegExp(`\\{"([^"]+)", ${literal}, ${literal}\\}`, 'g'))].map(
    ([, name, given, expected]) => [name!, read(given!), read(expected!)] as const
  )
}

const whatsApp = { rich: false }
const rich = { rich: true }

describe('what is typed becomes the HTML the server expects', () => {
  test.each(serverCases('whatsapphtml_test.go'))('as the server does it: %s', (_, typed, html) => {
    expect(toHtml(typed, [], whatsApp)).toBe(html)
  })

  test('an answer by WhatsApp keeps the lines of a list as they were typed', () => {
    const html = toHtml('Traga:\n- RG\n- CPF', [], whatsApp)
    expect(html).toBe('<p>Traga:<br>- RG<br>- CPF</p>')
    expect(fromHtml(html, whatsApp).text).toBe('Traga:\n- RG\n- CPF')
  })

  test('in an e-mail or a note, the lines of a list and of a quote become one', () => {
    expect(toHtml('Traga:\n- RG\n- *CPF*\n\n3. Terceiro\n4. Quarto\n\n> citado', [], rich)).toBe(
      '<p>Traga:</p><ul><li>RG</li><li><strong>CPF</strong></li></ul>' +
        '<ol start="3"><li>Terceiro</li><li>Quarto</li></ol><blockquote><p>citado</p></blockquote>'
    )
  })

  test('an address becomes a link, without the full stop and without marks inside it', () => {
    const typed = 'Veja https://exemplo.invalid/a_b_c?x=1&y=2.'
    const html = toHtml(typed, [], whatsApp)
    expect(html).toContain('href="https://exemplo.invalid/a_b_c?x=1&amp;y=2"')
    expect(html.endsWith('</a>.</p>')).toBe(true)
    expect(fromHtml(html, whatsApp).text).toBe(typed)
  })

  test('the variables of a quick reply reach the server whole', () => {
    expect(toHtml('Olá, {{ .Contact.FirstName }}!', [], whatsApp)).toBe(
      '<p>Olá, {{ .Contact.FirstName }}!</p>'
    )
  })
})

describe('HTML becomes text for the field', () => {
  // The parsers mend a broken page in different ways.
  const cases = serverCases('htmlwhatsapp_test.go').filter(([name]) => name !== 'unclosed tags')

  test.each(cases)('as the server does it: %s', (_, html, text) => {
    expect(cases.length).toBeGreaterThan(60)
    expect(fromHtml(html, whatsApp).text).toBe(text)
  })

  test('a picture and a table of an e-mail keep their place and come back whole', () => {
    const image = '<img class="inline-image" src="https://exemplo.invalid/uploads/1">'
    const table = '<table><tbody><tr><td>R$ 10,00</td></tr></tbody></table>'
    const { text, tokens } = fromHtml(`<p>Segue ${image} abaixo</p>${table}<p>Obrigada</p>`, rich)
    expect(text).toBe('Segue [Imagem 1] abaixo\n\n[Tabela 1]\n\nObrigada')
    expect(toHtml(`${text}!`, tokens, rich)).toBe(
      `<p>Segue ${image} abaixo</p>${table}<p>Obrigada!</p>`
    )
  })
})

describe('mentions in a note', () => {
  const ana = mentionToken({ id: 12, type: 'agent' }, 'Ana Lima')
  const team = mentionToken({ id: 3, type: 'team' }, 'Ana')

  test('the name goes as a mention, and only who is still named is told', () => {
    const html = toHtml('@Ana Lima, e a equipe @Ana', [ana, team], rich)
    expect(html).toBe(`<p>${ana.html}, e a equipe ${team.html}</p>`)
    expect(mentionsIn('@Ana Lima pode ver?', [ana])).toEqual([{ id: 12, type: 'agent' }])
    expect(mentionsIn('Ana Lima pode ver?', [ana])).toEqual([])
  })

  test('a mention restored from a draft still tells the person', () => {
    const reference = referenceToken('31844abb-9975-4784-a49a-54cdf6201e1a', '105')
    const draft = toHtml('@Ana Lima veja #105', [ana, reference], rich)
    const { text, tokens } = fromHtml(draft, rich)
    expect(text).toBe('@Ana Lima veja #105')
    expect(mentionsIn(text, tokens)).toEqual([{ id: 12, type: 'agent' }])
    expect(toHtml(text, tokens, rich)).toBe(draft)
  })
})
