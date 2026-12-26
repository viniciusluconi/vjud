import type { Message } from '@/api/types/atendimento'
import { emojiSize, hasText, quotesEmail, withoutQuotedEmail, withTail } from './messageContent'

const message = (content: string, content_type: 'text' | 'html' = 'html', meta = {}) =>
  ({ content, content_type, meta }) as Message

test('a file sent alone has no text, even with the empty paragraph of the editor', () => {
  expect(hasText(message('<p></p>'))).toBe(false)
  expect(hasText(message('<p>&nbsp;</p>'))).toBe(false)
  expect(hasText(message('  ', 'text'))).toBe(false)
  expect(hasText(message('[unsupported message]', 'text', { wa_unsupported: true }))).toBe(false)
})

test('words and pictures inside the text count as text', () => {
  expect(hasText(message('<p>Oi</p>'))).toBe(true)
  expect(hasText(message('<p><img src="a.png"></p>'))).toBe(true)
  expect(hasText(message('Oi', 'text'))).toBe(true)
})

test('the tail follows the last word, inside its own tags', () => {
  expect(withTail('<p>Olá</p><p>até <strong>logo</strong></p>', '…')).toBe(
    '<p>Olá</p><p>até <strong>logo…</strong></p>'
  )
  expect(withTail('<ol><li><p>um</p></li></ol><p></p>', '…')).toBe('<ol><li><p>um…</p></li></ol>')
  expect(withTail('só texto<br>', '…')).toBe('só texto…')
  // The line under a link does not go on under it.
  expect(withTail('<p>veja <a href="https://x.com"><b>aqui</b></a></p>', '…')).toBe(
    '<p>veja <a href="https://x.com"><b>aqui</b></a>…</p>'
  )
})

test('there is no last word when it ends in a picture or a table', () => {
  expect(withTail('<p>veja <img src="a.png"></p>', '…')).toBeNull()
  expect(withTail('<table><tr><td>1</td></tr></table>', '…')).toBeNull()
  expect(withTail('<p></p>', '…')).toBeNull()
})

test('the e-mail being answered is left out as each program marks it', () => {
  const gmail =
    '<div>Obrigada!</div><div>Em ter., Ana escreveu:<blockquote>antes</blockquote></div>'
  expect(quotesEmail(gmail)).toBe(true)
  expect(withoutQuotedEmail(gmail)).toBe('<div>Obrigada!</div><div>Em ter., Ana escreveu:</div>')

  const outlook =
    '<div>Aprovado.</div><div id="appendonsend"></div><hr><div id="divRplyFwdMsg">De: Ana</div><div>antes</div>'
  expect(quotesEmail(outlook)).toBe(true)
  expect(withoutQuotedEmail(outlook)).toBe('<div>Aprovado.</div>')
})

test('an e-mail that answers nothing is not touched', () => {
  const html = '<div>Bom dia, Ana &amp; Bruno</div>'
  expect(quotesEmail(html)).toBe(false)
  expect(withoutQuotedEmail(html)).toBe(html)
})

test('up to three emoji alone are large, and smaller the more they are', () => {
  const [one, two, three] = ['👍', '❤️🎉', '👨‍👩‍👧‍👦 🇧🇷 1️⃣'].map(emojiSize) as [number, number, number]
  expect(one).toBeGreaterThan(two)
  expect(two).toBeGreaterThan(three)
  expect(three).toBeGreaterThan(0)
})

test('four emoji, or any with a word or a number, are as large as the text', () => {
  for (const text of ['👍👍👍👍', 'ok 👍', '1', '2026', '#', '']) expect(emojiSize(text)).toBe(0)
})
