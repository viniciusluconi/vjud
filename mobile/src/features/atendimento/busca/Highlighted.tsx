import type { ReactNode } from 'react'

import { createStyles, withAlpha } from '@/theme'
import { Text, type TextProps } from '@/ui/Text'

/** splitMatches cuts a text around every place where the term is, ignoring case. */
export function splitMatches(text: string, term: string): { text: string; match: boolean }[] {
  const needle = term.trim().toLowerCase()
  if (!text) return []
  if (!needle) return [{ text, match: false }]
  const haystack = text.toLowerCase()
  const parts: { text: string; match: boolean }[] = []
  let from = 0
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, from)) {
    if (at > from) parts.push({ text: text.slice(from, at), match: false })
    from = at + needle.length
    parts.push({ text: text.slice(at, from), match: true })
  }
  if (from < text.length) parts.push({ text: text.slice(from), match: false })
  return parts
}

const BEFORE = 24

/** aroundMatch starts a long text a few words before the term, so that two lines are enough to show it. */
export function aroundMatch(text: string, term: string): string {
  const at = text.toLowerCase().indexOf(term.trim().toLowerCase())
  if (at <= BEFORE) return text
  const word = text.indexOf(' ', at - BEFORE) + 1
  return `…${text.slice(word > 0 && word < at ? word : at)}`
}

/** Highlighted writes a text with the searched term marked. */
export function Highlighted({
  text,
  term,
  lead,
  ...props
}: TextProps & {
  text: string
  term: string
  /** Something before the text, never marked. */
  lead?: ReactNode
}) {
  const styles = useStyles()
  return (
    <Text {...props}>
      {lead}
      {splitMatches(text, term).map((part, index) =>
        part.match ? (
          <Text key={index} size={props.size} weight={props.weight} style={styles.mark}>
            {part.text}
          </Text>
        ) : (
          part.text
        )
      )}
    </Text>
  )
}

const useStyles = createStyles((colors) => ({
  mark: { backgroundColor: withAlpha(colors.warning, 0.3) }
}))
