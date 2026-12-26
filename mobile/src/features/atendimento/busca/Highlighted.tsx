import { splitHighlight } from '@/shared/atendimento'
import { Text } from '@/ui/Text'

/** isIn tells whether a text has the term. */
export const isIn = (text: string | null | undefined, term: string) =>
  splitHighlight(text ?? '', term).some(({ match }) => match)

/** Highlighted writes a text inside another one, with the searched term in green. */
export const Highlighted = ({ text, term }: { text: string; term: string }) =>
  splitHighlight(text, term).map((part, index) =>
    part.match ? (
      <Text key={index} weight="semibold" color="primaryText">
        {part.text}
      </Text>
    ) : (
      part.text
    )
  )
