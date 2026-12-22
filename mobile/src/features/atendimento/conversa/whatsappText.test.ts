import { readWhatsAppText, type Block } from './whatsappText'

// Written back with the marks' names, to read what was understood.
const write = (blocks: Block[]) =>
  blocks
    .map(({ quote, runs }) => {
      const text = runs
        .map((run) => {
          let piece = run.text
          if (run.link) piece = `[${piece}](${run.link})`
          if (run.code) piece = `<${run.code}>${piece}</${run.code}>`
          for (const mark of ['strike', 'italic', 'bold'] as const) {
            if (run[mark]) piece = `<${mark}>${piece}</${mark}>`
          }
          return piece
        })
        .join('')
      return quote ? `<quote>${text}</quote>` : text
    })
    .join('|')
const read = (text: string) => write(readWhatsAppText(text))

test('bold, italic and strikethrough', () => {
  expect(read('*Comprovante de pagamento*')).toBe('<bold>Comprovante de pagamento</bold>')
  expect(read('Olá _Maria_, valor ~R$ 300~ R$ 250')).toBe(
    'Olá <italic>Maria</italic>, valor <strike>R$ 300</strike> R$ 250'
  )
})

test('marks inside marks', () => {
  expect(read('*_atenção_*')).toBe('<bold><italic>atenção</italic></bold>')
  expect(read('_a *b* c_')).toBe(
    '<italic>a </italic><bold><italic>b</italic></bold><italic> c</italic>'
  )
})

test('marks inside words, around spaces or across lines are only characters', () => {
  for (const text of [
    'arquivo_final_2026.pdf',
    'nome_sobrenome@gmail.com',
    'R$ 1.000,00* sujeito a juros',
    '* item de lista',
    'isto * não * é negrito',
    '*começo\nfim*',
    '5*3*2'
  ]) {
    expect(read(text)).toBe(text)
  }
})

test('of two marks in a row, the inner pair counts', () => {
  expect(read('**duplo**')).toBe('*<bold>duplo</bold>*')
})

test('punctuation may touch a mark', () => {
  expect(read('(*Valor:* R$ 100).')).toBe('(<bold>Valor:</bold> R$ 100).')
})

test('nothing is formatted inside code', () => {
  expect(read('```*a* _b_```')).toBe('<block>*a* _b_</block>')
  expect(read('use `a_b_c` aqui')).toBe('use <inline>a_b_c</inline> aqui')
})

test('links open, keep their underscores and leave the full stop out', () => {
  expect(read('Boleto: https://x.com/a_b_c.')).toBe(
    'Boleto: [https://x.com/a_b_c](https://x.com/a_b_c).'
  )
  expect(read('*www.x.com*')).toBe('<bold>[www.x.com](https://www.x.com)</bold>')
  expect(read('javascript:alert(1)')).toBe('javascript:alert(1)')
})

test('lines that quote make one block', () => {
  expect(read('> linha 1\n> *linha 2*\nresposta')).toBe(
    '<quote>linha 1\n<bold>linha 2</bold></quote>|resposta'
  )
  expect(read('antes\n> citada\n\ndepois')).toBe('antes|<quote>citada</quote>|\ndepois')
  expect(read('>5 parcelas')).toBe('>5 parcelas')
})

test('line breaks are kept', () => {
  expect(read('*Nome:* Ana\n*CPF:* 123')).toBe('<bold>Nome:</bold> Ana\n<bold>CPF:</bold> 123')
})

test('an empty text has nothing to draw', () => {
  expect(readWhatsAppText('')).toEqual([])
})
