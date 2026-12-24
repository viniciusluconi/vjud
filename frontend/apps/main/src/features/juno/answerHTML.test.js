// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { dressAnswer } from './answerHTML'

const dressed = (html, options) => {
  const root = document.createElement('div')
  root.innerHTML = dressAnswer(html, { copyLabel: 'Copiar', ...options })
  return root
}
const fading = (root) => [...root.querySelectorAll('.juno-word')].map((word) => [word.textContent, word.style.animationDelay])

it('gives code its language and a button to copy it, and leaves the code as it is', () => {
  const root = dressed('<pre><code class="language-python">print(&quot;a &lt; b&quot;)\n</code></pre>')
  expect(root.querySelector('.juno-code-bar span').textContent).toBe('python')
  expect(root.querySelector('[data-copy-code]').getAttribute('aria-label')).toBe('Copiar')
  expect(root.querySelector('[data-copy-code] svg')).toBeTruthy()
  expect(root.querySelector('.juno-code pre').textContent).toBe('print("a < b")\n')
})

it('lets tables scroll and tells links to the panel from the others', () => {
  const root = dressed('<table><tbody><tr><td>1</td></tr></tbody></table><p><a href="/contacts/7">Maria</a> <a href="https://tjpr.jus.br">TJPR</a></p>')
  expect(root.querySelector('.juno-table > table')).toBeTruthy()
  const [inside, outside] = root.querySelectorAll('a')
  expect([inside.className, inside.target]).toEqual(['juno-chip', ''])
  expect([outside.className, outside.target, outside.rel]).toEqual(['', '_blank', 'noopener noreferrer'])
})

it('fades in the words that arrive and lets those still fading go on', () => {
  const seen = []
  dressed('<p>Oi</p>', { seen, now: -1e6 })
  expect(fading(dressed('<p>Oi, tudo</p>', { seen, now: 1000 }))).toEqual([['tudo', '0ms']])
  expect(fading(dressed('<p>Oi, tudo <b>bem?</b></p>', { seen, now: 1100 }))).toEqual([['tudo', '-100ms'], ['bem?', '0ms']])
  const later = dressed('<p>Oi, tudo <b>bem?</b></p>', { seen, now: 1300 })
  expect(fading(later)).toEqual([['bem?', '-200ms']])
  expect(later.textContent).toBe('Oi, tudo bem?')
  expect(fading(dressed('<p>Oi, tudo <b>bem?</b></p>'))).toEqual([])
})
