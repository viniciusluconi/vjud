// Real files made here, with nothing installed: PDF, DOCX, PNG and WAV.
import zlib from 'node:zlib'

// --------------------------------------------------------------------------------------------- PDF

// Advance widths of the standard fonts (codes 32-126 and 128-255 of WinAnsiEncoding), from Adobe's metrics.
const widths = (text) => {
  const values = text.split(' ').map(Number)
  return (code) => values[code < 127 ? code - 32 : code - 33] ?? 0
}
const HELVETICA = widths(
  '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 556 350 222 556 333 1000 556 556 333 1000 667 333 1000 350 611 350 350 222 222 333 333 350 556 1000 333 1000 500 333 944 350 500 667 278 333 556 556 556 556 260 556 333 737 370 556 584 333 737 333 400 584 333 333 333 556 537 278 333 333 365 556 834 834 834 611 667 667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 584 611 556 556 556 556 500 556 500'
)
const HELVETICA_BOLD = widths(
  '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 556 350 278 556 500 1000 556 556 333 1000 667 333 1000 350 611 350 350 278 278 500 500 350 556 1000 333 1000 556 333 944 350 500 667 278 333 556 556 556 556 280 556 333 737 370 556 584 333 737 333 400 584 333 333 333 611 556 278 333 333 365 556 834 834 834 611 722 722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 584 611 611 611 611 611 556 611 556'
)
const TIMES = widths(
  '250 333 408 500 500 833 778 180 333 333 500 564 250 333 250 278 500 500 500 500 500 500 500 500 500 500 278 278 564 564 564 444 921 722 667 667 722 611 556 722 722 333 389 722 611 889 722 722 556 722 667 556 611 722 722 944 722 722 611 333 278 333 469 500 333 444 500 444 500 444 333 500 500 278 278 500 278 778 500 500 500 500 333 389 278 500 500 722 500 500 444 480 200 480 541 500 350 333 500 444 1000 500 500 333 1000 556 333 889 350 611 350 350 333 333 444 444 350 500 1000 333 980 389 333 722 350 444 722 250 333 500 500 500 500 200 500 333 760 276 500 564 333 760 333 400 564 300 300 333 500 453 250 333 300 310 500 750 750 750 444 722 722 722 722 722 722 889 667 611 611 611 611 333 333 333 333 722 722 722 722 722 722 722 564 722 722 722 722 722 722 556 500 444 444 444 444 444 444 667 444 444 444 444 444 278 278 278 278 500 500 500 500 500 500 500 564 500 500 500 500 500 500 500 500'
)
const TIMES_BOLD = widths(
  '250 333 555 500 500 1000 833 278 333 333 500 570 250 333 250 278 500 500 500 500 500 500 500 500 500 500 333 333 570 570 570 500 930 722 667 722 722 667 611 778 778 389 500 778 667 944 722 778 611 778 722 556 667 722 722 1000 722 722 667 333 278 333 581 500 333 500 556 444 556 444 333 500 556 278 333 556 278 833 556 500 556 556 444 389 333 556 500 722 500 500 444 394 220 394 520 500 350 333 500 500 1000 500 500 333 1000 556 333 1000 350 667 350 350 333 333 500 500 350 500 1000 333 1000 389 333 722 350 444 722 250 333 500 500 500 500 220 500 333 747 300 500 570 333 747 333 400 570 300 300 333 556 540 250 333 300 330 500 750 750 750 500 722 722 722 722 722 722 1000 722 667 667 667 667 389 389 389 389 722 722 778 778 778 778 778 570 778 722 722 722 722 722 611 556 500 500 500 500 500 500 722 444 444 444 444 444 278 278 278 278 500 556 500 500 500 500 500 570 500 556 556 556 556 500 556 500'
)
const FAMILIES = {
  helvetica: { names: ['Helvetica', 'Helvetica-Bold'], widths: [HELVETICA, HELVETICA_BOLD] },
  times: { names: ['Times-Roman', 'Times-Bold'], widths: [TIMES, TIMES_BOLD] }
}

const WIN_ANSI = new Map(
  [...'€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'].map((char, i) => [char, 128 + i])
)

/** ansi turns text into WinAnsiEncoding bytes, kept in a latin1 string. */
const ansi = (text) =>
  [...String(text).normalize('NFC')]
    .map((char) => {
      const code = WIN_ANSI.get(char) ?? char.codePointAt(0)
      return String.fromCharCode(code < 256 ? code : 63)
    })
    .join('')

const PAGE = { width: 595.28, height: 841.89, side: 71, top: 96, bottom: 78 }

/**
 * pdf lays text out on A4 pages. A block is a paragraph (string, with **bold**) or an object:
 * { titulo }, { centro }, { secao }, { linha } (no first-line indent), { citacao }, { assinaturas: [[nome, oab]] },
 * { tabela: { colunas, linhas, larguras, direita } }, { espaco: 12 } or { quebra: true }.
 */
export function pdf({
  title,
  header = [],
  footer = '',
  blocks,
  family = 'helvetica',
  size = 11.5
}) {
  const fonts = FAMILIES[family]
  const pages = []
  let page
  let y
  const newPage = () => {
    page = []
    pages.push(page)
    y = PAGE.height - PAGE.top
  }
  newPage()

  const measure = (text, bold, points) =>
    ([...text].reduce((sum, char) => sum + fonts.widths[bold ? 1 : 0](char.charCodeAt(0)), 0) *
      points) /
    1000

  // A word is a list of runs, since bold can start or end inside it ("**Autor**,").
  const words = (text, allBold = false) => {
    const out = [[]]
    ansi(text)
      .split('**')
      .forEach((part, index) => {
        const bold = allBold || index % 2 === 1
        part.split(/\s+/).forEach((piece, position) => {
          if (position > 0) out.push([])
          if (piece) out.at(-1).push({ text: piece, bold })
        })
      })
    return out.filter((word) => word.length)
  }
  const wordWidth = (word, points) =>
    word.reduce((sum, run) => sum + measure(run.text, run.bold, points), 0)

  const escape = (text) => text.replace(/[\\()]/g, '\\$&')
  const put = (line, x, baseline, points, spacing = 0) => {
    let current = null
    const parts = [`BT ${x.toFixed(2)} ${baseline.toFixed(2)} Td ${spacing.toFixed(3)} Tw`]
    line.forEach((word, index) => {
      word.forEach((run, position) => {
        if (run.bold !== current) parts.push(`/F${run.bold ? 2 : 1} ${points} Tf`)
        current = run.bold
        const last = position === word.length - 1 && index < line.length - 1
        parts.push(`(${escape(run.text)}${last ? ' ' : ''}) Tj`)
      })
    })
    page.push(`${parts.join(' ')} ET`)
  }

  const paragraph = (text, options = {}) => {
    const {
      bold = false,
      align = 'justify',
      indent = 0,
      left = 0,
      points = size,
      after = 7
    } = options
    const available = PAGE.width - 2 * PAGE.side - left
    const leading = points * 1.42
    const lines = [{ words: [], width: 0, first: true }]
    for (const word of words(text, bold)) {
      const width = wordWidth(word, points)
      const line = lines.at(-1)
      const space = line.words.length ? measure(' ', false, points) : 0
      const limit = available - (line.first ? indent : 0)
      if (line.words.length && line.width + space + width > limit) {
        lines.push({ words: [word], width, first: false })
      } else {
        line.words.push(word)
        line.width += space + width
      }
    }
    lines.forEach((line, index) => {
      if (y - leading < PAGE.bottom) newPage()
      y -= leading
      const start = PAGE.side + left + (line.first ? indent : 0)
      const slack = available - (line.first ? indent : 0) - line.width
      const gaps = line.words.length - 1
      const justified = align === 'justify' && index < lines.length - 1 && gaps > 0
      const shift = align === 'center' ? slack / 2 : align === 'right' ? slack : 0
      put(line.words, start + shift, y, points, justified ? slack / gaps : 0)
    })
    y -= after
  }

  const rule = (x1, x2, height, width = 0.6, gray = 0.6) =>
    page.push(
      `${gray} G ${width} w ${x1.toFixed(2)} ${height.toFixed(2)} m ${x2.toFixed(2)} ${height.toFixed(2)} l S 0 G`
    )

  const table = ({ colunas, linhas, larguras, direita = [] }) => {
    const points = size - 2.5
    const total = PAGE.width - 2 * PAGE.side
    const shares = larguras || colunas.map(() => 1 / colunas.length)
    const row = (cells, bold) => {
      const wrapped = cells.map((cell, column) => {
        const limit = total * shares[column] - 10
        const lines = [[]]
        let used = 0
        for (const word of words(cell, bold)) {
          const width = wordWidth(word, points) + (used ? measure(' ', false, points) : 0)
          if (used && used + width > limit) {
            lines.push([])
            used = 0
          }
          lines.at(-1).push(word)
          used += width
        }
        return lines
      })
      const height = Math.max(...wrapped.map((lines) => lines.length)) * points * 1.3 + 8
      if (y - height < PAGE.bottom) newPage()
      if (bold) {
        page.push(
          `0.93 g ${PAGE.side.toFixed(2)} ${(y - height).toFixed(2)} ${total.toFixed(2)} ${height.toFixed(2)} re f 0 g`
        )
      }
      let x = PAGE.side
      wrapped.forEach((lines, column) => {
        const width = total * shares[column]
        lines.forEach((line, index) => {
          const used =
            line.reduce((sum, word) => sum + wordWidth(word, points), 0) +
            Math.max(0, line.length - 1) * measure(' ', false, points)
          const start = direita.includes(column) ? x + width - 5 - used : x + 5
          put(line, start, y - 4 - points * (1 + index * 1.3), points)
        })
        x += width
      })
      y -= height
      rule(PAGE.side, PAGE.width - PAGE.side, y, 0.4, 0.75)
    }
    y -= 4
    rule(PAGE.side, PAGE.width - PAGE.side, y, 0.4, 0.75)
    row(colunas, true)
    linhas.forEach((cells) => row(cells.map(String), false))
    y -= 12
  }

  for (const block of blocks) {
    if (typeof block === 'string') paragraph(block, { indent: 56 })
    else if (block.titulo) paragraph(block.titulo, { bold: true, align: 'center', after: 14 })
    else if (block.centro) paragraph(block.centro, { align: 'center' })
    else if (block.secao) {
      y -= 4
      paragraph(block.secao, { bold: true, align: 'left' })
    } else if (block.linha) paragraph(block.linha, { align: 'left', after: 3 })
    else if (block.citacao) paragraph(block.citacao, { left: 142, points: size - 2 })
    else if (block.tabela) table(block.tabela)
    else if (block.espaco) y -= block.espaco
    else if (block.quebra) newPage()
    else if (block.assinaturas) {
      if (y - 90 < PAGE.bottom) newPage()
      y -= 30
      const slot = (PAGE.width - 2 * PAGE.side) / block.assinaturas.length
      block.assinaturas.forEach((lines, index) => {
        lines.forEach((text, line) => {
          const content = words(text, true)
          const width =
            content.reduce((sum, word) => sum + wordWidth(word, size), 0) +
            (content.length - 1) * measure(' ', false, size)
          put(content, PAGE.side + slot * (index + 0.5) - width / 2, y - line * size * 1.4, size)
        })
      })
      y -= 40
    }
  }

  pages.forEach((content, index) => {
    page = content
    header.forEach((text, line) => {
      const content = words(text, line === 0)
      const points = line === 0 ? 11 : 9
      const width =
        content.reduce((sum, word) => sum + wordWidth(word, points), 0) +
        (content.length - 1) * measure(' ', false, points)
      put(content, (PAGE.width - width) / 2, PAGE.height - 48 - line * 13, points)
    })
    if (header.length)
      rule(PAGE.side, PAGE.width - PAGE.side, PAGE.height - 54 - (header.length - 1) * 13)
    rule(PAGE.side, PAGE.width - PAGE.side, 54)
    put(words(footer || 'Documento fictício, criado para testes.'), PAGE.side, 40, 8)
    const number = words(`Página ${index + 1} de ${pages.length}`)
    const width =
      number.reduce((sum, word) => sum + wordWidth(word, 8), 0) + 3 * measure(' ', false, 8)
    put(number, PAGE.width - PAGE.side - width, 40, 8)
  })

  const objects = []
  const add = (body) => objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'))
  add('<< /Type /Catalog /Pages 2 0 R /Lang (pt-BR) >>')
  add(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`
  )
  for (const name of fonts.names) {
    add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`)
  }
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const name = Buffer.from(`\ufeff${title}`, 'utf16le').swap16().toString('hex')
  add(`<< /Title <${name}> /Producer (vjud ficticio) /CreationDate (D:${stamp}Z) >>`)
  pages.forEach((content, index) => {
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Contents ${7 + index * 2} 0 R` +
        ' /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>'
    )
    const data = zlib.deflateSync(Buffer.from(content.join('\n'), 'latin1'))
    add(
      Buffer.concat([
        Buffer.from(`<< /Length ${data.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
        data,
        Buffer.from('\nendstream', 'latin1')
      ])
    )
  })

  const chunks = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')]
  const offsets = []
  let length = chunks[0].length
  objects.forEach((body, index) => {
    offsets.push(length)
    const chunk = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`, 'latin1'),
      body,
      Buffer.from('\nendobj\n', 'latin1')
    ])
    chunks.push(chunk)
    length += chunk.length
  })
  const entries = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  chunks.push(
    Buffer.from(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}` +
        `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${length}\n%%EOF\n`,
      'latin1'
    )
  )
  return Buffer.concat(chunks)
}

/** plainText is what a text extractor would read from the same blocks. */
export function plainText(blocks) {
  return blocks
    .map((block) => {
      if (typeof block === 'string') return block
      if (block.tabela) {
        return [block.tabela.colunas, ...block.tabela.linhas]
          .map((row) => row.join(' | '))
          .join('\n')
      }
      if (block.assinaturas) return block.assinaturas.map((lines) => lines.join('\n')).join('\n')
      return block.titulo || block.centro || block.secao || block.linha || block.citacao || ''
    })
    .filter(Boolean)
    .join('\n\n')
    .replaceAll('**', '')
}

// ---------------------------------------------------------------------------------------- ZIP, DOCX

const CRC = new Uint32Array(256).map((_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
const crc32 = (data) => {
  let crc = 0xffffffff
  for (const byte of data) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

/** zip stores the files without compressing them, which every reader of the format accepts. */
export function zip(files) {
  const now = new Date()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const body = []
  const directory = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
    const label = Buffer.from(name, 'utf8')
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0)
    common.writeUInt16LE(0x0800, 2)
    common.writeUInt16LE(0, 4)
    common.writeUInt16LE(time, 6)
    common.writeUInt16LE(date, 8)
    common.writeUInt32LE(crc32(data), 10)
    common.writeUInt32LE(data.length, 14)
    common.writeUInt32LE(data.length, 18)
    common.writeUInt16LE(label.length, 22)
    body.push(Buffer.from('PK\x03\x04', 'latin1'), common, label, data)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(offset, 10)
    directory.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, label)
    offset += 30 + label.length + data.length
  }
  const listing = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 0, 'latin1')
  end.writeUInt16LE(Object.keys(files).length, 8)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(listing.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...body, listing, end])
}

const xml = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]
  )

/** docx takes the same blocks as pdf. */
export function docx({ title, blocks }) {
  const runs = (text, bold = false) =>
    String(text)
      .split('**')
      .map((part, index) => {
        if (!part) return ''
        const strong = bold || index % 2 === 1
        return `<w:r>${strong ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xml(part)}</w:t></w:r>`
      })
      .join('')
  const paragraph = (text, { bold, align = 'both', indent = 0, left = 0 } = {}) =>
    `<w:p><w:pPr><w:ind w:left="${left}" w:firstLine="${indent}"/><w:jc w:val="${align}"/></w:pPr>${runs(text, bold)}</w:p>`
  const body = blocks
    .map((block) => {
      if (typeof block === 'string') return paragraph(block, { indent: 1134 })
      if (block.titulo) return paragraph(block.titulo, { bold: true, align: 'center' })
      if (block.centro) return paragraph(block.centro, { align: 'center' })
      if (block.secao) return paragraph(block.secao, { bold: true, align: 'left' })
      if (block.linha) return paragraph(block.linha, { align: 'left' })
      if (block.citacao) return paragraph(block.citacao, { left: 2835 })
      if (block.quebra) return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
      if (block.espaco) return '<w:p/>'
      if (block.assinaturas) {
        return block.assinaturas
          .map((lines) =>
            lines.map((line) => paragraph(line, { bold: true, align: 'center' })).join('')
          )
          .join('<w:p/>')
      }
      const { colunas, linhas } = block.tabela
      const row = (cells, bold) =>
        `<w:tr>${cells.map((cell) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${paragraph(cell, { bold, align: 'left' })}</w:tc>`).join('')}</w:tr>`
      const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
        .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`)
        .join('')
      return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${border}</w:tblBorders></w:tblPr><w:tblGrid>${colunas.map(() => '<w:gridCol/>').join('')}</w:tblGrid>${row(colunas, true)}${linhas.map((cells) => row(cells, false)).join('')}</w:tbl><w:p/>`
    })
    .join('')
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const main = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const types = 'application/vnd.openxmlformats-officedocument.wordprocessingml'
  const relations = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const packageRelations = 'http://schemas.openxmlformats.org/package/2006/relationships'
  return zip({
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${types}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${types}.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="${packageRelations}"><Relationship Id="rId1" Type="${relations}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${head}<Relationships xmlns="${packageRelations}"><Relationship Id="rId1" Type="${relations}/styles" Target="styles.xml"/></Relationships>`,
    'word/styles.xml': `${head}<w:styles xmlns:w="${main}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="24"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="312" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
    'docProps/core.xml': `${head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(title)}</dc:title><dc:creator>Documento fictício</dc:creator></cp:coreProperties>`,
    'word/document.xml': `${head}<w:document xmlns:w="${main}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1701" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`
  })
}

// --------------------------------------------------------------------------------------------- PNG

// Capitals, digits and a few signs on a 5x7 grid, one hexadecimal pair per row.
const GLYPHS = {
  A: '0e11111f111111',
  B: '1e11111e11111e',
  C: '0e11101010110e',
  D: '1e11111111111e',
  E: '1f10101e10101f',
  F: '1f10101e101010',
  G: '0e11101711110f',
  H: '1111111f111111',
  I: '0e04040404040e',
  J: '0702020202120c',
  K: '11121418141211',
  L: '1010101010101f',
  M: '111b1515111111',
  N: '11191513111111',
  O: '0e11111111110e',
  P: '1e11111e101010',
  Q: '0e11111115120d',
  R: '1e11111e141211',
  S: '0f10100e01011e',
  T: '1f040404040404',
  U: '1111111111110e',
  V: '11111111110a04',
  W: '11111115151b11',
  X: '11110a040a1111',
  Y: '11110a04040404',
  Z: '1f01020408101f',
  0: '0e11131519110e',
  1: '040c040404040e',
  2: '0e11010204081f',
  3: '1f02040201110e',
  4: '02060a121f0202',
  5: '1f101e0101110e',
  6: '0608101e11110e',
  7: '1f010204080808',
  8: '0e11110e11110e',
  9: '0e11110f01020c',
  '.': '00000000000c0c',
  ',': '000000000c0408',
  ':': '000c0c000c0c00',
  '-': '0000001f000000',
  '/': '01010204081010',
  $: '040f140e051e04',
  '*': '00041f0e1f0400',
  ' ': '00000000000000'
}

/** Canvas paints shapes with soft edges and saves them as PNG. */
export class Canvas {
  constructor(width, height, color = '#ffffff') {
    this.width = width
    this.height = height
    this.pixels = Buffer.alloc(width * height * 3)
    this.shape([0, 0, width, height], () => true, color)
  }

  /** shape fills the points for which `inside` holds. `color` is "#rrggbb" or a function of (x, y). */
  shape([x0, y0, x1, y1], inside, color) {
    const parse = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    const fixed = typeof color === 'string' ? parse(color) : null
    const offsets = [1 / 6, 0.5, 5 / 6]
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.height, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.width, Math.ceil(x1)); x++) {
        let hits = 0
        for (const dy of offsets) for (const dx of offsets) if (inside(x + dx, y + dy)) hits++
        if (!hits) continue
        const rgb = fixed || color(x, y)
        const i = (y * this.width + x) * 3
        for (let c = 0; c < 3; c++) {
          this.pixels[i + c] = Math.round(
            this.pixels[i + c] + ((rgb[c] - this.pixels[i + c]) * hits) / 9
          )
        }
      }
    }
    return this
  }

  rect(x, y, width, height, color, radius = 0) {
    const inside = (px, py) => {
      const dx = Math.max(x + radius - px, px - (x + width - radius), 0)
      const dy = Math.max(y + radius - py, py - (y + height - radius), 0)
      return (
        px >= x &&
        py >= y &&
        px <= x + width &&
        py <= y + height &&
        dx * dx + dy * dy <= radius * radius
      )
    }
    return this.shape([x, y, x + width, y + height], radius ? inside : () => true, color)
  }

  ellipse(cx, cy, rx, ry, color) {
    return this.shape(
      [cx - rx, cy - ry, cx + rx, cy + ry],
      (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1,
      color
    )
  }

  polygon(points, color) {
    const xs = points.map(([x]) => x)
    const ys = points.map(([, y]) => y)
    const inside = (x, y) => {
      let odd = false
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i]
        const [xj, yj] = points[j]
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd
      }
      return odd
    }
    return this.shape(
      [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      inside,
      color
    )
  }

  /** text writes capitals and digits; other characters are left blank. */
  text(string, x, y, scale, color, { align = 'left' } = {}) {
    const clean = string.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
    let left = align === 'center' ? x - (clean.length * 6 - 1) * scale * 0.5 : x
    if (align === 'right') left = x - (clean.length * 6 - 1) * scale
    for (const char of clean) {
      const rows = GLYPHS[char] || GLYPHS[' ']
      for (let row = 0; row < 7; row++) {
        const bits = parseInt(rows.slice(row * 2, row * 2 + 2), 16)
        for (let column = 0; column < 5; column++) {
          if (bits & (16 >> column)) {
            this.rect(left + column * scale, y + row * scale, scale, scale, color)
          }
        }
      }
      left += 6 * scale
    }
    return this
  }

  png() {
    const chunk = (type, data) => {
      const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
      const out = Buffer.alloc(body.length + 8)
      out.writeUInt32BE(data.length, 0)
      body.copy(out, 4)
      out.writeUInt32BE(crc32(body), body.length + 4)
      return out
    }
    const head = Buffer.alloc(13)
    head.writeUInt32BE(this.width, 0)
    head.writeUInt32BE(this.height, 4)
    head.set([8, 2, 0, 0, 0], 8)
    // Each row stores its difference from the row above, which compresses gradients well.
    const stride = this.width * 3
    const rows = Buffer.alloc((stride + 1) * this.height)
    for (let y = 0; y < this.height; y++) {
      const start = y * (stride + 1)
      rows[start] = 2
      for (let i = 0; i < stride; i++) {
        const above = y ? this.pixels[(y - 1) * stride + i] : 0
        rows[start + 1 + i] = this.pixels[y * stride + i] - above
      }
    }
    return Buffer.concat([
      Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
      chunk('IHDR', head),
      chunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
      chunk('IEND', Buffer.alloc(0))
    ])
  }
}

const mix = (from, to) => {
  const [a, b] = [from, to].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)))
  return (share) => a.map((value, i) => value + (b[i] - value) * Math.min(1, Math.max(0, share)))
}

/** avatar draws a person: background, hair, face and shirt. */
export function avatar({ background, hair, skin, shirt, longHair = false }) {
  const canvas = new Canvas(256, 256, background)
  if (longHair) canvas.rect(70, 78, 116, 130, hair, 56)
  canvas.ellipse(128, 268, 92, 84, shirt)
  canvas.rect(108, 150, 40, 50, skin, 16)
  canvas.ellipse(128, 118, 47, 56, skin)
  canvas.shape(
    [70, 50, 186, 125],
    (x, y) =>
      ((x - 128) / 54) ** 2 + ((y - 108) / 56) ** 2 <= 1 &&
      y < 96 + 14 * Math.sin((x - 74) / 34) - 6,
    hair
  )
  return canvas.png()
}

/** housePhoto stands for the picture a client takes of a property. */
export function housePhoto() {
  const width = 1200
  const height = 900
  const sky = mix('#7fb7e6', '#e9f3fb')
  const grass = mix('#7fae5a', '#4f7f38')
  const canvas = new Canvas(width, height)
  canvas.shape(
    [0, 0, width, 600],
    () => true,
    (x, y) => sky(y / 600)
  )
  canvas.ellipse(1010, 150, 62, 62, '#fff3c4')
  for (const [x, y, size] of [
    [230, 150, 1],
    [560, 95, 0.7],
    [820, 230, 0.8]
  ]) {
    canvas.ellipse(x, y, 90 * size, 30 * size, '#ffffff')
    canvas.ellipse(x - 45 * size, y + 8, 60 * size, 24 * size, '#ffffff')
    canvas.ellipse(x + 50 * size, y + 6, 66 * size, 26 * size, '#ffffff')
  }
  canvas.ellipse(260, 640, 520, 150, '#a9c99a')
  canvas.ellipse(980, 650, 460, 130, '#9bbf8b')
  canvas.shape(
    [0, 600, width, height],
    () => true,
    (x, y) => grass((y - 600) / 300)
  )
  canvas.polygon(
    [
      [520, 640],
      [680, 640],
      [860, 900],
      [340, 900]
    ],
    '#c9c2b6'
  )
  canvas.rect(290, 390, 620, 260, '#f2e3c9')
  canvas.polygon(
    [
      [250, 400],
      [420, 250],
      [780, 250],
      [950, 400]
    ],
    '#a4513a'
  )
  canvas.rect(290, 394, 620, 10, '#7f3d2b')
  canvas.rect(555, 470, 92, 180, '#6b4a34', 4)
  canvas.ellipse(633, 565, 6, 6, '#e8c65a')
  for (const x of [350, 730]) {
    canvas.rect(x, 455, 130, 105, '#ffffff', 4)
    canvas.rect(x + 8, 463, 53, 41, '#9cc3dc')
    canvas.rect(x + 69, 463, 53, 41, '#9cc3dc')
    canvas.rect(x + 8, 511, 53, 41, '#8db7d2')
    canvas.rect(x + 69, 511, 53, 41, '#8db7d2')
  }
  canvas.rect(660, 430, 46, 30, '#2f5d8a', 4)
  canvas.text('120', 666, 437, 2, '#ffffff')
  canvas.rect(1015, 470, 26, 190, '#7a5a3c')
  canvas.ellipse(1028, 420, 105, 100, '#4d8a45')
  canvas.ellipse(970, 465, 62, 58, '#5a9a50')
  canvas.ellipse(1085, 470, 60, 56, '#447d3d')
  for (let x = 20; x < 260; x += 34) canvas.rect(x, 610, 12, 90, '#efe9dd', 3)
  canvas.rect(0, 632, 262, 12, '#efe9dd')
  canvas.rect(0, 670, 262, 12, '#efe9dd')
  return canvas.png()
}

/** receiptPhoto draws a payment receipt: [label, value] lines under a title. */
export function receiptPhoto({ title, value, lines, note }) {
  const canvas = new Canvas(900, 1300, '#dfe5ea')
  canvas.rect(70, 60, 760, 1180, '#ffffff', 28)
  canvas.ellipse(450, 190, 62, 62, '#1f9d6b')
  canvas.polygon(
    [
      [418, 192],
      [430, 180],
      [444, 196],
      [472, 162],
      [484, 173],
      [446, 219]
    ],
    '#ffffff'
  )
  canvas.text(title, 450, 290, 5, '#27323d', { align: 'center' })
  canvas.text(value, 450, 375, 9, '#111820', { align: 'center' })
  canvas.rect(120, 480, 660, 3, '#d5dbe1')
  lines.forEach(([label, text], index) => {
    const y = 525 + index * 92
    canvas.text(label, 120, y, 3, '#7a8794')
    canvas.text(text, 120, y + 32, 4, '#27323d')
  })
  canvas.rect(120, 1125, 660, 3, '#d5dbe1')
  canvas.text(note, 450, 1160, 3, '#7a8794', { align: 'center' })
  return canvas.png()
}

// --------------------------------------------------------------------------------------------- WAV

/** wav makes a mono recording with the rhythm of speech, built from tones: there is no voice in it. */
export function wav({ seconds = 6, rate = 16_000 } = {}) {
  const samples = Math.round(seconds * rate)
  const out = Buffer.alloc(44 + samples * 2)
  out.write('RIFF', 0, 'latin1')
  out.writeUInt32LE(36 + samples * 2, 4)
  out.write('WAVEfmt ', 8, 'latin1')
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(rate, 24)
  out.writeUInt32LE(rate * 2, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36, 'latin1')
  out.writeUInt32LE(samples * 2, 40)
  let phase = 0
  for (let i = 0; i < samples; i++) {
    const t = i / rate
    const syllable = Math.max(0, Math.sin(2 * Math.PI * 2.1 * t + Math.sin(1.7 * t)))
    const pause = Math.sin(2 * Math.PI * 0.23 * t) > -0.75 ? 1 : 0
    const pitch = 135 + 28 * Math.sin(2 * Math.PI * 0.6 * t) + 12 * Math.sin(2 * Math.PI * 2.1 * t)
    phase += (2 * Math.PI * pitch) / rate
    const tone = [1, 0.55, 0.7, 0.35, 0.2, 0.12].reduce(
      (sum, level, index) => sum + level * Math.sin(phase * (index + 1)),
      0
    )
    const edge = Math.min(1, t * 8, (seconds - t) * 8)
    out.writeInt16LE(Math.round(tone * syllable * pause * edge * 6500), 44 + i * 2)
  }
  return out
}
