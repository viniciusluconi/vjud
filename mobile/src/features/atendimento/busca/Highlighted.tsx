import { Text } from '@/ui/Text'

/** plain gives the letters of a text without accents nor capitals, each still in its place. */
const plain = (text: string) =>
  text
    .split('')
    .map((letter) => letter.normalize('NFD').charAt(0).toLowerCase().charAt(0))
    .join('')

/** splitMatches cuts a text around every place where the term is, whatever its accents and capitals. */
export function splitMatches(text: string, term: string): { text: string; match: boolean }[] {
  const whole = text.normalize('NFC')
  const needle = plain(term.trim().normalize('NFC'))
  if (!whole) return []
  if (!needle) return [{ text: whole, match: false }]
  const haystack = plain(whole)
  const parts: { text: string; match: boolean }[] = []
  let from = 0
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, from)) {
    if (at > from) parts.push({ text: whole.slice(from, at), match: false })
    from = at + needle.length
    parts.push({ text: whole.slice(at, from), match: true })
  }
  if (from < whole.length) parts.push({ text: whole.slice(from), match: false })
  return parts
}

/** isIn tells whether a text has the term. */
export const isIn = (text: string | null | undefined, term: string) =>
  splitMatches(text ?? '', term).some(({ match }) => match)

const BEFORE = 24

/** aroundMatch starts a long text a few words before the term, so that two lines are enough to show it. */
export function aroundMatch(text: string, term: string): string {
  const [before, found, ...after] = splitMatches(text, term)
  if (!before || before.match || !found || before.text.length <= BEFORE) return text
  const word = before.text.indexOf(' ', before.text.length - BEFORE) + 1
  const lead = word > 0 ? before.text.slice(word) : ''
  return `…${lead}${[found, ...after].map((part) => part.text).join('')}`
}

/** Highlighted writes a text inside another one, quiet, with the searched term stronger. */
export const Highlighted = ({ text, term }: { text: string; term: string }) =>
  splitMatches(text, term).map((part, index) =>
    part.match ? (
      <Text key={index} weight="semibold">
        {part.text}
      </Text>
    ) : (
      part.text
    )
  )
