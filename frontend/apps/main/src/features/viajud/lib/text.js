// Courts write in capitals ("EXECUÇÃO DE TÍTULO EXTRAJUDICIAL"). On screen each word keeps only its
// first letter in capitals, except particles after the first word; Roman numerals and acronyms stay.
// The stored data does not change.
const PARTICLES = new Set(
  (
    'a à ao aos as às com da das de do dos e em na nas no nos o os ou para pela pelas pelo pelos per por ' +
    'sem sob sobre'
  ).split(' ')
)
const ACRONYMS = new Set(
  (
    'CPC CNJ CNPJ CPF INSS DJEN SA ME EPP MEI EIRELI PR SC RS UF TJPR TJSC TJRS TRF4 JEC JEF STJ STF OAB ' +
    'MP FGTS IPTU IPVA ICMS SUS'
  ).split(' ')
)

export function titleCase(text) {
  const clean = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean || /\p{Ll}/u.test(clean)) return clean
  let first = true
  return clean.toLocaleLowerCase('pt-BR').replace(/[\p{L}\p{N}ºª]+/gu, (word, position, all) => {
    const upper = word.toLocaleUpperCase('pt-BR')
    const isFirst = first
    first = false
    const roman = /^[IVX]+$/.test(upper) && !(upper === 'I' && isFirst)
    const initial = word.length === 1 && all[position + 1] === '.' // "S.A.", "J. Silva"
    if (ACRONYMS.has(upper) || roman || initial) return upper
    if (!isFirst && PARTICLES.has(word)) return word
    return word.charAt(0).toLocaleUpperCase('pt-BR') + word.slice(1)
  })
}

/**
 * courtUnitName writes a court unit in full: without the "Juízo da" of eproc's cover and with the
 * state of the court ("… de Cascavel/PR"). A bare code from eproc's list ("CAS17VJ01") stays as it is.
 *
 * @param {string} text
 * @param {string} court the court's acronym, whose last two letters are the state ("TJPR")
 */
export function courtUnitName(text, court = '') {
  const raw = String(text ?? '')
    .replace(/\s*Cadastrar(?:\s*Lembrete)?\s*$/i, '')
    .trim()
  if (!raw || /^[A-Z0-9]+$/.test(raw)) return raw
  const name = titleCase(raw).replace(/^Ju[ií]zo\s+(?:de\s+Direito\s+)?d[aeo]s?\s+(?=\S)/i, '')
  const state = /^(TJ|JF)[A-Z]{2}$/.test(court) ? court.slice(-2) : ''
  return state && !/\/[A-Z]{2}$/.test(name) ? `${name}/${state}` : name
}

/** cleanProgress drops the system and case number that lead a progress message. */
export const cleanProgress = (text) =>
  String(text || '').replace(/^(?:Projudi|eproc)(?: \([^)]*\))?(?: [\d.-]+)?: */, '')

const TEMPLATE_WORDS = {
  peticao: 'petição',
  execucao: 'execução',
  honorarios: 'honorários',
  conversao: 'conversão',
  cobranca: 'cobrança',
  desistencia: 'desistência',
  habilitacao: 'habilitação',
  justica: 'justiça',
  salario: 'salário',
  preposicao: 'preposição',
  declaracao: 'declaração',
  hipossuficiencia: 'hipossuficiência',
  alvara: 'alvará',
  intimacao: 'intimação',
  extincao: 'extinção',
  citacao: 'citação',
  endereco: 'endereço',
  calculos: 'cálculos',
  sentenca: 'sentença',
  manifestacao: 'manifestação',
  suspensao: 'suspensão',
  procuracao: 'procuração',
  diligencias: 'diligências',
  infrutiferas: 'infrutíferas',
  sisbajud: 'SISBAJUD',
  serasajud: 'SERASAJUD',
  ar: 'AR'
}

/** templateName reads an office template's file name: "peticao-busca-endereco.md" → "Petição busca endereço". */
export function templateName(file) {
  const base = String(file || '')
    .split('/')
    .pop()
    .replace(/\.md$/i, '')
    .replace(/^\d+[-_ ]*/, '')
  const text = base
    .split(/[-_ ]+/)
    .filter(Boolean)
    .map((word) => TEMPLATE_WORDS[word.toLowerCase()] || word)
    .join(' ')
  return text ? text[0].toUpperCase() + text.slice(1) : ''
}

/** foldText drops accents and case, for searching. */
export const foldText = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

export const fileExtension = (name) => {
  const match = /\.([a-z0-9]+)$/i.exec(name || '')
  return match ? match[1].toLowerCase() : ''
}
