import { ElementType, parseDocument } from 'htmlparser2'
import { isDeepStrictEqual } from 'node:util'

import { formatWhatsAppText } from '@main/features/conversation/message/whatsappFormat'
import { readWhatsAppText, type Run, withContacts } from './whatsappFormat'

interface Piece extends Run {
  quote: boolean
}

/** Pieces side by side with the same look are one. */
function joined(pieces: Piece[]) {
  const all: Piece[] = []
  for (const piece of pieces) {
    const last = all.at(-1)
    if (last && isDeepStrictEqual({ ...last, text: '' }, { ...piece, text: '' }))
      last.text += piece.text
    else all.push({ ...piece })
  }
  return all
}

const LOOKS: Record<string, (attribs: Record<string, string>) => Partial<Piece>> = {
  strong: () => ({ bold: true }),
  em: () => ({ italic: true }),
  s: () => ({ strike: true }),
  a: ({ href }) => ({ link: href }),
  code: ({ class: kind }) => ({ code: kind === 'wa-mono' ? 'block' : 'inline' }),
  span: () => ({ quote: true })
}

type Node = ReturnType<typeof parseDocument>['children'][number]

const piecesOf = (nodes: Node[], look: Piece): Piece[] =>
  nodes.flatMap((node) => {
    if (node.type === ElementType.Text) return [{ ...look, text: node.data }]
    if (!('attribs' in node)) return []
    return piecesOf(node.children, { ...look, ...LOOKS[node.name]!(node.attribs) })
  })

/** The web's HTML, taken apart. */
function inWeb(text: string) {
  // A quote is a block of its own: the break before it is not another line.
  const html = formatWhatsAppText(text).replace(/\n(?=<span)/g, '')
  return joined(piecesOf(parseDocument(html).children, { text: '', quote: false }))
}

const inApp = (text: string) =>
  joined(
    readWhatsAppText(text).flatMap(({ quote, runs }) => runs.map((run) => ({ ...run, quote })))
  )

test.each([
  '*Comprovante de pagamento*',
  'Olá _Maria_, valor ~R$ 300~ R$ 250',
  '*_atenção_* e _a *b* c_',
  'arquivo_final_2026.pdf',
  'nome_sobrenome@gmail.com',
  'R$ 1.000,00* sujeito a juros',
  '* item de lista',
  'isto * não * é negrito',
  '*começo\nfim*',
  '5*3*2',
  '**duplo**',
  '(*Valor:* R$ 100).',
  '<b>x</b> & *"y"*',
  '```*a* _b_``` e `a_b_c`',
  'antes\n```\nlinha 1\nlinha 2\n```\ndepois',
  'Boleto: https://x.com/a_b_c.',
  '*www.x.com*',
  'javascript:alert(1)',
  '*Nome:* Ana\n*CPF:* 123',
  '> linha 1\n> *linha 2*\nresposta',
  'antes\n> citada\n\ndepois',
  '>5 parcelas',
  ''
])('%j has the same look as in the web', (text) => {
  expect(inApp(text)).toEqual(inWeb(text))
})

test('lines that quote make one block', () => {
  expect(readWhatsAppText('> linha 1\n> *linha 2*\nresposta')).toEqual([
    { quote: true, runs: [{ text: 'linha 1' }, { text: '\n' }, { text: 'linha 2', bold: true }] },
    { quote: false, runs: [{ text: 'resposta' }] }
  ])
})

const opens = (text: string) =>
  withContacts(readWhatsAppText(text).flatMap(({ runs }) => runs)).flatMap(({ link }) => link ?? [])

test.each([
  ['É luciana.paiva@example.com.', ['mailto:luciana.paiva@example.com']],
  ['Carlos Contador +55 11 90000-0188', ['tel:+5511900000188']],
  ['*(11) 90000-0188* ou 41 3333-4444', ['tel:11900000188', 'tel:4133334444']],
  ['11 90000 0188', ['tel:11900000188']]
])('%s can be touched', (text, links) => {
  expect(opens(text)).toEqual(links)
})

test.each([
  'Processo 0001204-00.2026.8.16.0999',
  '5002390-00.2026.8.16.0999',
  'CPF 123.456.789-09',
  'CPF 12345678909',
  'CNPJ 12.345.678/0001-90',
  'Boleto 23793.38128 60082.677139 44000.063305 1 84410026000',
  'chave a1b2-1234-5678-9012',
  'dia 22/12/2026 às 14:30',
  'R$ 1.250,00 em 10 vezes',
  '`11 90000-0188`'
])('%s has no phone in it', (text) => {
  expect(opens(text)).toEqual([])
})
