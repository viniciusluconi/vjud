import type { TextSize } from '@/theme/typography'
import type { ColorName } from '@/theme'
import { Text } from './Text'

interface Props {
  /** HTML written in the web's editor, or by the server: paragraphs, lists, bold, links, quotes, tables. */
  html: string
  size?: TextSize
  color?: ColorName
  selectable?: boolean
}

/** RichText draws the HTML of a note, of an agent's answer or of the AI with native text. */
export function RichText({ html, ...props }: Props) {
  // To be written.
  return <Text {...props}>{htmlToText(html)}</Text>
}

/** htmlToText is the plain text of an HTML, for previews and copying. */
export const htmlToText = (html: string) => html.replace(/<[^>]*>/g, '')
