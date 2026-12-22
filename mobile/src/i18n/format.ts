// The part of vue-i18n's message format that i18n/pt-BR.json uses, so the app reads the web's texts as they
// are: `{name}`, `{'literal'}` and plural choices split by `|`.

type Piece = string | { name: string }

export type TextParams = Record<string, string | number | null | undefined>

/** compileText splits a message into its plural choices, each a list of pieces. */
export function compileText(message: string): Piece[][] {
  const choices: Piece[][] = [[]]
  let text = ''
  const flush = () => {
    if (text) choices[choices.length - 1]!.push(text)
    text = ''
  }
  for (let at = 0; at < message.length; at++) {
    const char = message[at]!
    if (char === '|') {
      flush()
      choices.push([])
    } else if (char === '{') {
      const literal = message[at + 1] === "'"
      const end = message.indexOf(literal ? "'}" : '}', at + (literal ? 2 : 1))
      if (end < 0) {
        text += message.slice(at)
        break
      }
      if (literal) {
        text += message.slice(at + 2, end)
        at = end + 1
      } else {
        flush()
        choices[choices.length - 1]!.push({ name: message.slice(at + 1, end).trim() })
        at = end
      }
    } else {
      text += char
    }
  }
  flush()
  return choices.length > 1 ? choices.map(trimChoice) : choices
}

function trimChoice(pieces: Piece[]): Piece[] {
  return pieces.map((piece, index) => {
    if (typeof piece !== 'string') return piece
    const start = index === 0 ? piece.trimStart() : piece
    return index === pieces.length - 1 ? start.trimEnd() : start
  })
}

/** pluralIndex is vue-i18n's default rule, which the Portuguese texts were written for. */
export function pluralIndex(count: number, choices: number): number {
  const amount = Math.abs(count)
  if (choices === 2) return amount === 0 || amount > 1 ? 1 : 0
  return amount ? Math.min(amount, 2) : 0
}

/** formatText writes a compiled message. Without a count, a message with choices uses the singular. */
export function formatText(choices: Piece[][], params: TextParams = {}, count?: number): string {
  const values: TextParams = count === undefined ? params : { count, n: count, ...params }
  const index = choices.length > 1 ? pluralIndex(count ?? -1, choices.length) : 0
  const pieces = choices[Math.min(index, choices.length - 1)]!
  return pieces
    .map((piece) => (typeof piece === 'string' ? piece : (values[piece.name] ?? '')))
    .join('')
}
