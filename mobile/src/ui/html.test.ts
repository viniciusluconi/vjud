import { htmlToText, readHtml, safeLink, type Block } from './html'

/** outline writes the blocks in a short form, so a test reads like the screen. */
function outline(blocks: Block[], indent = ''): string[] {
  return blocks.flatMap((block) => {
    if (block.kind === 'text' || block.kind === 'heading') {
      const text = block.runs.map((run) => run.text).join('')
      return [`${indent}${block.kind === 'heading' ? '# ' : ''}${text}`]
    }
    if (block.kind === 'code') return [`${indent}[code] ${block.text}`]
    if (block.kind === 'image') return [`${indent}[image] ${block.picture.address}`]
    if (block.kind === 'line') return [`${indent}---`]
    if (block.kind === 'quote') return outline(block.blocks, `${indent}> `)
    if (block.kind === 'list') {
      return block.items.flatMap(({ marker, blocks: inside }) =>
        outline(inside, `${indent}  `).map((line, at) =>
          at ? line : `${indent}${marker} ${line.slice(indent.length + 2)}`
        )
      )
    }
    return block.rows.map(
      (row) => `${indent}| ${row.map((cell) => outline(cell.blocks).join(' / ')).join(' | ')} |`
    )
  })
}

const read = (html: string) => outline(readHtml(html))
const runsOf = (html: string) =>
  readHtml(html).flatMap((block) => (block.kind === 'text' ? block.runs : []))

describe('what the web editor writes', () => {
  test('paragraphs and breaks', () => {
    expect(
      read('<p>Bom dia, Marcos.</p><p>Segue o contrato.<br>Qualquer dúvida, avise.</p>')
    ).toEqual(['Bom dia, Marcos.', 'Segue o contrato.\nQualquer dúvida, avise.'])
  })

  test('the empty paragraphs between lines take no place, and an empty line does', () => {
    expect(read('<p>Um</p><p></p><p>Dois</p>')).toEqual(['Um', 'Dois'])
    expect(read('<p>Um</p><p><br></p><p>Dois</p>')).toEqual(['Um', ' ', 'Dois'])
    expect(read('<div>Um<br></div><div><br></div><div>Dois</div>')).toEqual(['Um', ' ', 'Dois'])
  })

  test('bold, italic, underline, strikethrough and code, one inside the other', () => {
    expect(
      runsOf(
        '<p>O prazo é <strong>amanhã <em>cedo</em></strong>, <u>sem</u> <s>falta</s>: <code>0001-55</code></p>'
      )
    ).toEqual([
      { text: 'O prazo é ' },
      { text: 'amanhã ', bold: true },
      { text: 'cedo', bold: true, italic: true },
      { text: ', ' },
      { text: 'sem', underline: true },
      { text: ' ' },
      { text: 'falta', strike: true },
      { text: ': ' },
      { text: '0001-55', code: true }
    ])
  })

  test('lists, with the paragraph the editor puts in each item', () => {
    expect(
      read(
        '<p>Preciso de:</p><ul><li><p>RG e CPF</p></li><li><p>Comprovante</p><ul><li><p>luz ou água</p></li></ul></li></ul>'
      )
    ).toEqual(['Preciso de:', '• RG e CPF', '• Comprovante', '  • luz ou água'])
  })

  test('a numbered list that starts at another number', () => {
    expect(read('<ol start="3"><li><p>Assinar</p></li><li><p>Enviar</p></li></ol>')).toEqual([
      '3. Assinar',
      '4. Enviar'
    ])
    expect(read('<ol start="x"><li>Assinar</li></ol>')).toEqual(['1. Assinar'])
  })

  test('a quote, a heading and a line', () => {
    expect(
      read('<h2>Parecer</h2><blockquote><p>Um</p><p>Dois</p></blockquote><hr><p>Fim</p>')
    ).toEqual(['# Parecer', '> Um', '> Dois', '---', 'Fim'])
  })

  test('code of several lines keeps its spaces', () => {
    expect(read('<pre><code class="language-js">if (a) {\n  b()\n}\n</code></pre>')).toEqual([
      '[code] if (a) {\n  b()\n}'
    ])
  })

  test('a table, with the cells it joins', () => {
    const [table] = readHtml(
      '<table style="width: 100%"><colgroup><col></colgroup><tbody><tr><th colspan="1" rowspan="1"><p>Parcela</p></th><th><p>Valor</p></th></tr><tr><td><p>1ª</p></td><td><p>R$ 300,00</p></td></tr><tr><td colspan="2"><p>Total</p></td></tr></tbody></table>'
    )
    expect(outline([table!])).toEqual(['| Parcela | Valor |', '| 1ª | R$ 300,00 |', '| Total |'])
    expect(table).toMatchObject({
      rows: [[{ header: true }, { header: true }], [{ header: false }, {}], [{ columns: 2 }]]
    })
  })

  test('a mention and a reference to another conversation', () => {
    expect(
      runsOf(
        '<p><span class="ld-mention" data-type="agent" data-id="2" data-label="Helena Duarte">@Helena Duarte</span> veja a <a class="ld-conversation-reference" data-id="abc" href="/inboxes/all/conversation/abc">#121</a></p>'
      )
    ).toEqual([
      { text: '@Helena Duarte', mention: true },
      { text: ' veja a ' },
      { text: '#121', mention: true, link: '/inboxes/all/conversation/abc' }
    ])
  })

  test('a picture between two texts, with the size it was given', () => {
    const blocks = readHtml(
      '<p>Antes<img class="inline-image" src="https://vjud.exemplo.invalid/uploads/abc?sig=x" alt="Planta" width="320" style="width: 320px">Depois</p>'
    )
    expect(blocks).toEqual([
      { kind: 'text', runs: [{ text: 'Antes' }] },
      {
        kind: 'image',
        picture: {
          address: 'https://vjud.exemplo.invalid/uploads/abc?sig=x',
          label: 'Planta',
          width: 320,
          height: undefined
        }
      },
      { kind: 'text', runs: [{ text: 'Depois' }] }
    ])
  })
})

describe('what the server and the AI write', () => {
  test('the note of the assistant, with its suggestion', () => {
    expect(
      read(
        '<p><strong>IA · DECISÃO</strong></p><p><strong>Devedor:</strong> Eduardo Vilela<br><strong>Pedido:</strong> Parcelar em 10 vezes</p><p><strong>Sugestão:</strong></p><ol><li>Aceitar o parcelamento<ul><li>R$ 300,00 por mês</li></ul></li><li>Enviar o termo</li></ol>'
      )
    ).toEqual([
      'IA · DECISÃO',
      'Devedor: Eduardo Vilela\nPedido: Parcelar em 10 vezes',
      'Sugestão:',
      '1. Aceitar o parcelamento',
      '  • R$ 300,00 por mês',
      '2. Enviar o termo'
    ])
  })

  test('the lines between the tags are not text', () => {
    expect(
      read(
        '<p>Para renegociar:</p>\n<ul>\n<li>confira o valor</li>\n<li>escolha a data</li>\n</ul>\n'
      )
    ).toEqual(['Para renegociar:', '• confira o valor', '• escolha a data'])
  })

  test('the number of a source opens its article', () => {
    expect(
      runsOf(
        '<p>O prazo é de 15 dias.<sup><a class="ld-article-citation" href="https://ajuda.exemplo.invalid/a/1" title="Prazos">(1)</a></sup></p>'
      )
    ).toEqual([
      { text: 'O prazo é de 15 dias.' },
      { text: '(1)', small: true, link: 'https://ajuda.exemplo.invalid/a/1' }
    ])
  })

  test('a note typed without formatting keeps its lines', () => {
    expect(read('Ligou às 14h.\nPediu 2ª via & prazo < 5 dias.')).toEqual([
      'Ligou às 14h.\nPediu 2ª via & prazo < 5 dias.'
    ])
  })
})

describe('what comes from outside', () => {
  test('scripts, styles and frames leave nothing behind', () => {
    expect(
      read(
        '<html><head><title>x</title><style>p{color:red}</style></head><body onload="a()"><p onclick="a()">Oi</p><script>alert(1)</script><iframe src="https://x.invalid">y</iframe><svg><text>z</text></svg></body></html>'
      )
    ).toEqual(['Oi'])
  })

  test('unknown tags keep their text', () => {
    expect(read('<p>Um <o:p>dois</o:p> <constructor>três</constructor></p>')).toEqual([
      'Um dois três'
    ])
  })

  test('only addresses that open something safe are links', () => {
    const link = (href: string) => runsOf(`<p><a href="${href}">abrir</a></p>`)[0]
    expect(link('https://exemplo.invalid/a?b=1&amp;c=2')).toEqual({
      text: 'abrir',
      link: 'https://exemplo.invalid/a?b=1&c=2'
    })
    expect(link('mailto:a@exemplo.invalid')).toMatchObject({ link: 'mailto:a@exemplo.invalid' })
    expect(link('tel:+551130000000')).toMatchObject({ link: 'tel:+551130000000' })
    expect(link('www.exemplo.invalid')).toMatchObject({ link: 'https://www.exemplo.invalid' })
    for (const href of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'java\nscript:alert(1)',
      '&#106;avascript:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,x',
      'vjud://conta',
      'file:///etc/hosts',
      '//outro.invalid/x',
      '/\\outro.invalid',
      '#topo',
      ''
    ]) {
      expect(link(href)).toEqual({ text: 'abrir' })
    }
  })

  test('pictures come only from the web, and the ones that only spy are left out', () => {
    expect(
      read(
        '<img src="cid:abc"><img src="data:image/png;base64,AA=="><img src="javascript:a()"><img src="https://x.invalid/p.gif" width="1" height="1"><img src="https://x.invalid/foto.png">'
      )
    ).toEqual(['[image] https://x.invalid/foto.png'])
  })

  test('a table that only holds the text in place is not drawn as one', () => {
    expect(
      read('<table><tr><td><p>Aviso</p></td></tr><tr><td>Leia o anexo</td></tr></table>')
    ).toEqual(['Aviso', 'Leia o anexo'])
  })

  test('tags left open, crossed or loose do not lose text', () => {
    expect(read('<p><b>Um <i>dois</b> três</i><p>quatro<li>cinco</ul></td>seis')).toEqual([
      'Um dois três',
      'quatro',
      'cincoseis'
    ])
    expect(read('<ul>solto<ul><li>dentro</li></ul></ul>')).toEqual([' solto', '  • dentro'])
    expect(read('<p>a < b && c > d &nbsp;&copy; &inexistente;</p')).toEqual([
      'a < b && c > d \u00a0© &inexistente;'
    ])
    expect(read('')).toEqual([])
    expect(read('<<<>>>')).toHaveLength(1)
  })

  test('nothing is too deep or too long', () => {
    const deep = (open: string, close: string) =>
      `${open.repeat(20_000)}fundo${close.repeat(20_000)}`
    for (const [open, close] of [
      ['<div>', '</div>'],
      ['<b>', '</b>'],
      ['<blockquote>', '</blockquote>'],
      ['<ul><li>', '</li></ul>'],
      ['<table><tr><td>', '</td></tr></table>'],
      ['<table><thead>', '</thead></table>'],
      ['<unknown>', '</unknown>']
    ]) {
      expect(read(deep(open!, close!)).join('')).toContain(open!.includes('thead') ? '' : 'fundo')
      expect(htmlToText(deep(open!, close!))).toContain('fundo')
    }
    expect(readHtml('<p>linha</p>'.repeat(5000))).toHaveLength(5000)
  })
})

test('a safe address keeps what matters in it', () => {
  expect(safeLink(' https://exemplo.invalid/minha pasta ')).toBe(
    'https://exemplo.invalid/minha%20pasta'
  )
  expect(safeLink('/inboxes/all/conversation/abc')).toBe('/inboxes/all/conversation/abc')
  expect(safeLink(undefined)).toBeUndefined()
})

describe('the text of an HTML, as the web copies it', () => {
  test('marks, lines and lists', () => {
    expect(
      htmlToText(
        '<p>Olá, <strong>Marcos</strong>.</p><p>Faltam <em>dois</em> itens:<br>veja <s>hoje</s></p><ul><li><p>RG</p></li><li><p>CPF</p></li></ul>'
      )
    ).toBe('Olá, *Marcos*.\n\nFaltam _dois_ itens:\nveja ~hoje~\n\n• RG\n\n• CPF')
  })

  test('the mark stays close to the text', () => {
    expect(htmlToText('<p>Ver<b> isto </b>já</p>')).toBe('Ver *isto* já')
    expect(htmlToText('<p>a<b> </b>b</p>')).toBe('a b')
  })

  test('pictures and scripts are left out', () => {
    expect(
      htmlToText('<p>Foto:&nbsp;<img src="x" alt="y"></p><style>p{}</style><script>a()</script>')
    ).toBe('Foto:')
  })
})
