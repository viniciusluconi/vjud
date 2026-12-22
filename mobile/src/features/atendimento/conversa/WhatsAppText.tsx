import { Platform, Text as NativeText, View, type TextStyle } from 'react-native'

import { openLink } from '@/navigation/links'
import { createStyles, space, useTheme, withAlpha, type Colors } from '@/theme'
import { fonts } from '@/theme/typography'
import { Text, type TextProps } from '@/ui/Text'
import { readWhatsAppText, type Run } from './whatsappText'

const MONOSPACE = Platform.select({ ios: 'Menlo', default: 'monospace' })

function look({ bold, italic, strike, code, link }: Run, colors: Colors): TextStyle {
  return {
    ...(bold && italic
      ? { fontFamily: fonts.boldItalic }
      : bold
        ? { fontFamily: fonts.bold }
        : italic
          ? { fontFamily: fonts.italic }
          : {}),
    ...(code ? { fontFamily: MONOSPACE } : {}),
    ...(code === 'inline' ? { backgroundColor: withAlpha(colors.foreground, 0.08) } : {}),
    ...(strike ? { textDecorationLine: 'line-through' } : {}),
    ...(link ? { color: colors.link } : {})
  }
}

/** Runs draws the pieces of a text inside another one. */
export function Runs({ runs, plainLinks }: { runs: Run[]; plainLinks?: boolean }) {
  const { colors } = useTheme()
  return runs.map((run, index) => {
    const link = plainLinks ? undefined : run.link
    return (
      <NativeText
        key={index}
        style={look({ ...run, link }, colors)}
        onPress={link ? () => void openLink(link) : undefined}
        accessibilityRole={link ? 'link' : undefined}
      >
        {run.text}
      </NativeText>
    )
  })
}

interface Props extends Pick<TextProps, 'size' | 'color' | 'style'> {
  text: string
  /** Put right after the last word: the room for the time over the last line. */
  tail?: string
}

/** WhatsAppText draws a message with WhatsApp's own formatting. */
export function WhatsAppText({ text, tail = '', size = 'base', ...props }: Props) {
  const styles = useStyles()
  const blocks = readWhatsAppText(text)
  const [first] = blocks
  if (blocks.length === 1 && first && !first.quote) {
    return (
      <Text size={size} {...props}>
        <Runs runs={first.runs} />
        {tail}
      </Text>
    )
  }
  return (
    <View>
      {blocks.map(({ quote, runs }, index) => (
        <View key={index} style={quote && styles.quote}>
          <Text size={size} {...props} style={[quote && styles.quoted, props.style]}>
            <Runs runs={runs} />
            {index === blocks.length - 1 ? tail : ''}
          </Text>
        </View>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  quote: {
    marginVertical: 2,
    paddingLeft: space(2),
    borderLeftWidth: 3,
    borderLeftColor: withAlpha(colors.mutedForeground, 0.45)
  },
  quoted: { color: withAlpha(colors.foreground, 0.8) }
}))
