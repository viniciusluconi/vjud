// The office's documents and the case packages, as the robot leaves them in the shared data folder.
import fs from 'node:fs'
import path from 'node:path'

import { docx, pdf, plainText, zip } from './arquivos.mjs'
import { brDateTime, isoDay, longDate, officeDay } from './comum.mjs'

export const OFFICE = {
  name: 'Escritório Exemplo Advocacia',
  address: 'Rua do Modelo, 100 | Cidade Exemplo',
  city: 'Cidade Exemplo',
  signatures: [
    ['Helena Duarte', 'OAB/XX 00.000'],
    ['Rafael Moreira', 'OAB/XX 00.001']
  ]
}

const upper = (text) => text.toLocaleUpperCase('pt-BR')

/** markupBlocks turns the petition markup of the server ("@TITULO: …", "# 1. …", "| a | b |") into blocks. */
export function markupBlocks(text, day = officeDay()) {
  const blocks = []
  const settings = {
    FECHO: 'Termos em que, pede deferimento.',
    DATA: longDate(day),
    CIDADE: OFFICE.city
  }
  let rows = null
  let closed = false
  const flush = () => {
    if (!rows) return
    const [colunas, ...linhas] = rows
    const first = colunas.length > 2 ? 0.34 : 0.62
    blocks.push({
      tabela: {
        colunas,
        linhas,
        larguras: colunas.map((_, i) => (i ? (1 - first) / (colunas.length - 1) : first)),
        direita: colunas.map((_, i) => i).slice(1)
      }
    })
    rows = null
  }
  const close = () => {
    if (settings.FECHO.toLowerCase() !== 'nenhum') blocks.push({ centro: settings.FECHO })
    if ((settings.LOCALDATA || '').toLowerCase() !== 'nenhum') {
      blocks.push({ centro: settings.LOCALDATA || `${settings.CIDADE}, ${settings.DATA}.` })
    }
    const signs =
      !/^nenhuma?$/i.test(settings.ASSINATURA || '') && settings.FECHO.toLowerCase() !== 'nenhum'
    if (signs) blocks.push({ assinaturas: OFFICE.signatures })
    closed = true
  }
  for (const raw of text.split('\n')) {
    // Only bold survives in these files; italics lose their marks.
    const line = raw.trim().replace(/(?<!\*)\*(?!\*)([^*]+)(?<!\*)\*(?!\*)/g, '$1')
    if (line.startsWith('|')) {
      const cells = line
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim())
      if (!cells.every((cell) => /^:?-+:?$/.test(cell))) (rows ||= []).push(cells)
      continue
    }
    flush()
    if (!line) continue
    const directive = /^@([A-ZÇÃÂÍ]+)\s*:?\s*(.*)$/.exec(line)
    if (directive) {
      const [, name, value] = directive
      if (name in settings || ['LOCALDATA', 'ASSINATURA'].includes(name)) settings[name] = value
      else if (/^ENDERE[CÇ]AMENTO$/.test(name)) blocks.push({ secao: upper(value) }, { espaco: 24 })
      else if (name === 'AUTOS') blocks.push({ linha: `**Autos nº ${value}**` }, { espaco: 24 })
      else if (/^PRE[AÂ]MBULO$/.test(name)) blocks.push(value)
      else if (/^T[IÍ]TULO$/.test(name)) blocks.push({ titulo: upper(value) })
      else if (name === 'CENTRO') blocks.push({ centro: value })
      else if (['SEMRECUO', 'RECUO', 'TELEFONE', 'ENDERECO'].includes(name))
        blocks.push({ linha: value })
      else if (name === 'QUEBRA') blocks.push({ quebra: true })
      else if (name === 'ESPACO') blocks.push({ espaco: 12 })
      else if (name === 'ENCERRAMENTO') close()
      continue
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line)
    if (heading) blocks.push({ secao: heading[1] === '#' ? upper(heading[2]) : heading[2] })
    else if (line.startsWith('>')) blocks.push({ citacao: line.slice(1).trim() })
    else blocks.push(line)
  }
  flush()
  if (!closed) close()
  return blocks
}

const cleanName = (text) =>
  String(text || '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150) || 'Documento'

/** outputFolder is the folder of a day under saida/, where the server looks for the files. */
function outputFolder(data, folder, day) {
  const dir = path.join(data, 'saida', isoDay(day), ...(folder ? [cleanName(folder)] : []))
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

const relative = (data, file) =>
  path.relative(path.join(data, 'saida'), file).split(path.sep).join('/')

/** writeDocument makes the PDF and the DOCX of a text, as POST /api/robo/gerar answers. */
export function writeDocument(
  data,
  { texto, nome, subpasta, sem_timbrado = false, tipo = 'peca', day = officeDay() }
) {
  const dir = outputFolder(data, subpasta, day)
  const base = cleanName(nome)
  let name = base
  for (let n = 2; fs.existsSync(path.join(dir, `${name}.pdf`)); n++) name = `${base} (${n})`
  const blocks = markupBlocks(texto, day)
  const header = sem_timbrado ? [] : [upper(OFFICE.name), OFFICE.address]
  fs.writeFileSync(path.join(dir, `${name}.pdf`), pdf({ title: name, header, blocks }))
  fs.writeFileSync(path.join(dir, `${name}.docx`), docx({ title: name, blocks }))
  return ['pdf', 'docx'].map((ext) => ({
    tipo: `${tipo}_${ext}`,
    rotulo: ext.toUpperCase(),
    nome: `${name}.${ext}`,
    caminho: relative(data, path.join(dir, `${name}.${ext}`))
  }))
}

/** writeRelated keeps a document of the original case, which the robot reads when an analysis needs it. */
export function writeRelated(data, { number, version, origin, movement, blocks, day }) {
  const dir = outputFolder(data, 'Documentos relacionados', day)
  const name = `${number} v${version} - origem ${origin} mov ${movement}.pdf`
  const header = courtHeader('Autos de origem')
  fs.writeFileSync(path.join(dir, name), pdf({ title: name, family: 'times', header, blocks }))
  return {
    tipo: 'documento_relacionado_pdf',
    rotulo: 'Documento dos autos de origem',
    nome: name,
    caminho: relative(data, path.join(dir, name))
  }
}

// ----------------------------------------------------------------------------------- case packages

// The office's clock with its offset, as the robot writes it.
const officeIso = (date) =>
  `${new Date(date.getTime() - 3 * 3_600_000).toISOString().slice(0, 19)}-03:00`

const slug = (system, number) => `${system}_${number.replace(/[^A-Za-z0-9]+/g, '_')}`

/**
 * writePackage stores the collected files of a case and gives its folder. `events` is the court's list,
 * newest first: { seq, data, descricao, docs: [{ rotulo, tipo, blocks, integra, motivo, ocr, semTexto }] }.
 */
export function writePackage(
  data,
  { system, number, notices, cover, events, collectedAt = new Date(), warnings = [] }
) {
  const folder = path.join(data, 'trabalho', slug(system, number))
  const docsFolder = path.join(folder, 'documentos')
  fs.rmSync(folder, { recursive: true, force: true })
  fs.mkdirSync(docsFolder, { recursive: true })
  const projudi = system === 'projudi'
  const documents = []
  let pages = 0
  for (const event of [...events].sort((a, b) => a.seq - b.seq)) {
    ;(event.docs || []).forEach((doc, index) => {
      const id = projudi ? `${event.seq}.${index + 1}` : `${event.seq}, ${doc.rotulo}`
      const base = `${String(documents.length + 1).padStart(3, '0')}_${id.replace(/[^A-Za-z0-9]+/g, '-')}`
      const file = pdf({
        title: `${projudi ? 'mov.' : 'evento'} ${id}`,
        family: doc.escritorio ? 'helvetica' : 'times',
        size: doc.escritorio ? 11.5 : 12,
        header:
          doc.header ||
          (doc.escritorio ? [upper(OFFICE.name), OFFICE.address] : ['PODER JUDICIÁRIO']),
        blocks: doc.blocks
      })
      const text = doc.semTexto ? '' : plainText(doc.blocks)
      const count = file.toString('latin1').split('/Type /Page ').length - 1
      pages += count
      fs.writeFileSync(path.join(docsFolder, `${base}.pdf`), file)
      fs.writeFileSync(path.join(docsFolder, `${base}.txt`), text)
      documents.push({
        ref: projudi ? `mov. ${id}` : `evento ${id}`,
        evento: event.seq,
        id,
        rotulo: doc.titulo || doc.rotulo,
        tipo: doc.tipo || doc.titulo || doc.rotulo,
        data: event.data.slice(0, 10),
        origem: 'exportacao',
        arquivo: `${base}.pdf`,
        txt: `${base}.txt`,
        caracteres: text.length,
        sem_texto: Boolean(doc.semTexto),
        paginas: count,
        ...(doc.ocr ? { ocr: true } : {}),
        integra: Boolean(doc.integra),
        motivo: doc.motivo || (doc.integra ? 'documento prioritário' : 'texto em arquivo')
      })
    })
  }
  const listed = [...events].sort((a, b) => b.seq - a.seq)
  const pack = {
    sistema: system,
    numero: number,
    coletado_em: officeIso(collectedAt),
    intimacoes: notices,
    cabecalho: cover,
    eventos: listed.map((event) => ({
      seq: event.seq,
      data: event.data,
      descricao: event.descricao,
      documentos: (event.docs || []).map((doc, index) =>
        projudi ? `${event.seq}.${index + 1} ${doc.titulo || doc.rotulo}` : doc.rotulo
      )
    })),
    avisos: warnings,
    origem: 'exportacao',
    exportacao: { arquivos: 1, paginas: pages, documentos: documents.length, faltantes: 0 },
    documentos: documents
  }
  fs.writeFileSync(path.join(folder, 'pacote.json'), JSON.stringify(pack, null, 1))
  fs.writeFileSync(path.join(folder, 'pacote.md'), packageMarkdown(pack, docsFolder))
  return { folder, pack }
}

/** refreshPackage collects a case again: the same documents, with the notices of now. */
export function refreshPackage(folder, notices) {
  const file = path.join(folder, 'pacote.json')
  const pack = JSON.parse(fs.readFileSync(file, 'utf8'))
  Object.assign(pack, { intimacoes: notices, coletado_em: officeIso(new Date()) })
  fs.writeFileSync(file, JSON.stringify(pack, null, 1))
  return { folder, pack }
}

function packageMarkdown(pack, docsFolder) {
  const inFull = pack.documentos.filter((doc) => doc.integra)
  return [
    `# Pacote do processo ${pack.numero}`,
    '',
    `- Sistema: ${pack.sistema}`,
    `- Coletado em: ${brDateTime(new Date(pack.coletado_em), { seconds: false })} (robô fictício)`,
    '',
    '## Intimações pendentes nesta lista',
    ...pack.intimacoes.map((notice) => `- ${notice.evento} | ${notice.data_envio}`),
    '',
    '## Capa e dados do processo',
    '```text',
    pack.cabecalho,
    '```',
    '',
    '## Índice completo de movimentos/eventos (do mais recente ao mais antigo)',
    ...pack.eventos.map((event) => `- ${event.seq} | ${event.data} | ${event.descricao}`),
    '',
    '## Documentos coletados (íntegra)',
    ...inFull.flatMap((doc) => [
      `### ${doc.ref} · ${doc.rotulo} · ${doc.data}`,
      '',
      fs.readFileSync(path.join(docsFolder, doc.txt), 'utf8'),
      ''
    ])
  ].join('\n')
}

/** packageFiles copies a package to saida/, as the robot does when only the case files are asked for. */
export function packageFiles(data, folder, number, day = officeDay()) {
  const dir = outputFolder(data, 'Pacotes', day)
  const base = `Pacote ${number}`
  const docs = path.join(folder, 'documentos')
  const names = fs.readdirSync(docs).sort()
  const read = (name) => fs.readFileSync(path.join(docs, name))
  fs.copyFileSync(path.join(folder, 'pacote.md'), path.join(dir, `${base}.md`))
  fs.writeFileSync(
    path.join(dir, `${base}.zip`),
    zip(Object.fromEntries(names.map((name) => [`documentos/${name}`, read(name)])))
  )
  const pack = JSON.parse(fs.readFileSync(path.join(folder, 'pacote.json'), 'utf8'))
  const blocks = pack.documentos.flatMap((doc, index) => [
    ...(index ? [{ quebra: true }] : []),
    { secao: `${doc.ref} · ${doc.rotulo} · ${doc.data}` },
    ...read(doc.txt)
      .toString('utf8')
      .split('\n\n')
      .filter(Boolean)
      .map((text) => ({ linha: text.replaceAll('\n', ' ') }))
  ])
  fs.writeFileSync(
    path.join(dir, `${base}.pdf`),
    pdf({
      title: `Autos ${number}`,
      header: ['PROCESSO COMPLETO', number],
      family: 'times',
      blocks
    })
  )
  return [
    ['pacote', 'Pacote (.md)', 'md'],
    ['documentos', 'Documentos (.zip)', 'zip'],
    ['processo_completo', 'Processo completo (.pdf)', 'pdf']
  ].map(([tipo, rotulo, ext]) => ({
    tipo,
    rotulo,
    nome: `${base}.${ext}`,
    caminho: relative(data, path.join(dir, `${base}.${ext}`))
  }))
}

// ------------------------------------------------------------------------------ plain case files

/** courtHeader is the letterhead of a paper of the court's. */
export const courtHeader = (unit) => ['PODER JUDICIÁRIO', unit]

/**
 * simplePackage makes the files of a case that only needs to exist: the claim, the summons, an order and the
 * act each notice refers to.
 */
export function simplePackage(
  data,
  { system, number, notices, author, defendant, unit, kind, startedAt, collectedAt }
) {
  const projudi = system === 'projudi'
  const day = (offset, hour = '10:12:33') => {
    const date = new Date(startedAt.getTime() + offset * 86_400_000)
    return `${brDateTime(date, { seconds: false }).slice(0, 10)} ${hour}`.slice(
      0,
      projudi ? 16 : 19
    )
  }
  const header = courtHeader(unit)
  const events = [
    {
      seq: 1,
      data: day(0),
      descricao: projudi ? 'JUNTADA DE PETIÇÃO DE INICIAL' : 'Distribuído por sorteio',
      docs: [
        {
          rotulo: 'INIC1',
          titulo: 'Petição inicial',
          escritorio: true,
          integra: true,
          blocks: [
            { secao: `AO JUÍZO ${upper(unit)}` },
            { espaco: 20 },
            `**${author}**, por seus procuradores, propõe a presente ação em face de **${defendant}**, pelos fatos e fundamentos a seguir.`,
            'As partes celebraram o negócio descrito nos documentos anexos e a parte ré deixou de cumprir a sua obrigação na data combinada, apesar das cobranças feitas.',
            'Requer a citação da parte ré, a procedência do pedido e a condenação ao pagamento do débito, com correção monetária e juros.',
            { centro: 'Termos em que, pede deferimento.' },
            { assinaturas: OFFICE.signatures }
          ]
        },
        {
          rotulo: 'PROC2',
          titulo: 'Procuração',
          escritorio: true,
          blocks: [
            { titulo: 'Procuração' },
            `**Outorgante:** ${author}.`,
            '**Poderes:** os da cláusula ad judicia, para o foro em geral.'
          ]
        }
      ]
    },
    {
      seq: 5,
      data: day(12, '14:02:10'),
      descricao: projudi
        ? 'PROFERIDO DESPACHO DE MERO EXPEDIENTE'
        : 'Despacho/Decisão - Determina a citação',
      docs: [
        {
          rotulo: 'DESPADEC1',
          titulo: 'Despacho',
          header,
          integra: true,
          blocks: [
            { titulo: 'Despacho' },
            { linha: `**Processo nº ${number}**` },
            'Recebo a petição inicial. Cite-se a parte ré para responder no prazo legal, com as advertências de praxe.',
            { centro: 'Documento assinado eletronicamente. Juízo fictício.' }
          ]
        }
      ]
    },
    {
      seq: 9,
      data: day(40, '09:31:55'),
      descricao: projudi ? 'JUNTADA DE CERTIDÃO' : 'Juntada de certidão',
      docs: [
        {
          rotulo: 'CERT1',
          titulo: 'Certidão',
          header,
          blocks: [
            { titulo: 'Certidão' },
            'Certifico que a parte ré foi citada e que o prazo para resposta decorreu sem manifestação.'
          ]
        }
      ]
    }
  ]
  notices.forEach((notice, index) => {
    const seq = 14 + index * 3
    const label = notice.evento.replace(/\s*\([^)]*\)\s*$/, '')
    const status = notice.situacao === 'ciencia' ? 'AGUARD. ABERTURA' : 'ABERTO'
    const dates = [
      notice.inicio_prazo && `Data inicial: ${notice.inicio_prazo}`,
      notice.final_prazo && `Data final: ${notice.final_prazo}`
    ]
    events.push({
      seq,
      data: notice.data_envio,
      descricao: projudi
        ? `EXPEDIÇÃO DE INTIMAÇÃO ELETRÔNICA - ${upper(label)}`
        : `${label} (Prazo: ${notice.prazo || '15 dias'} Status: ${status}${dates
            .filter(Boolean)
            .map((text) => ` ${text}`)
            .join('')})`,
      docs: [
        {
          rotulo: 'ATOORD1',
          titulo: 'Ato ordinatório',
          header,
          integra: true,
          motivo: 'ato da intimação',
          blocks: [
            { titulo: 'Ato ordinatório' },
            { linha: `**Processo nº ${number}** · ${kind}` },
            `Intime-se a parte autora, por seus procuradores: ${label}. Prazo indicado na intimação.`,
            { centro: 'Documento assinado eletronicamente. Secretaria fictícia.' }
          ]
        }
      ]
    })
  })
  return writePackage(data, {
    system,
    number,
    notices,
    events,
    collectedAt,
    cover: projudi
      ? projudiCover({ number, unit, kind, author, defendant })
      : eprocCover({ number, unit, kind, author, defendant })
  })
}

/** The cover as the robot reads it from each system's page; the server takes the parties out of this text. */
export const projudiCover = ({ number, unit, kind, author, defendant, value = '' }) =>
  [
    'Processo:',
    number,
    'Vara:',
    unit,
    'Classe Processual:',
    `12154 - ${kind}`,
    'Assunto Principal:',
    '4980 - Nota Promissória',
    ...(value ? ['Valor da Causa:', value] : []),
    'Exequente:',
    author,
    'Executado:',
    defendant,
    ''
  ].join('\n')

export const eprocCover = ({ number, unit, kind, author, defendant }) =>
  [
    'Consulta Processual - Detalhes do Processo',
    'Nº do processo',
    number,
    `Classe da ação: ${upper(kind)}`,
    'Competência Juizado Especial Cível',
    `Órgão Julgador: ${unit}`,
    'Juiz(a): Magistrado(a) Fictício(a)',
    'Partes e Representantes',
    'AUTOR',
    'RÉU',
    author,
    '(',
    '00.000.000/0000-00',
    ') - Pessoa Jurídica',
    defendant,
    '(',
    '000.000.000-00',
    ') - Pessoa Física',
    ''
  ].join('\n')
