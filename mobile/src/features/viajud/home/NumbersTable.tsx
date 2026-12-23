import { ScrollView, View } from 'react-native'

import { createStyles, space } from '@/theme'
import { Separator } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { count } from '../format'

interface Props {
  /** What each column is; the first one names the lines. */
  head: string[]
  /** How much of the width each column takes. */
  widths: number[]
  lines: {
    name: string
    /** What is read aloud in the place of the name. */
    label?: string
    numbers: number[]
  }[]
  /** Scrolls inside this height, under the names of the columns. */
  maxHeight?: number
}

/**
 * NumbersTable is a table small enough for a phone: a name and a few numbers in each line. A column does not grow with
 * the letters: what would no longer fit in it is written a little smaller, instead of being broken.
 */
export function NumbersTable({ head, widths, lines, maxHeight }: Props) {
  const styles = useStyles()
  const body = lines.map(({ name, label = name, numbers }, index) => (
    <View key={index}>
      <Separator inset={space(4)} />
      <View
        style={styles.line}
        accessible
        accessibilityLabel={[
          label,
          ...numbers.map((value, at) => `${head[at + 1]}: ${count(value)}`)
        ].join(', ')}
      >
        <Text
          weight="medium"
          tabular
          // Someone's name may take two lines; a day is a single word.
          numberOfLines={name.includes(' ') ? 2 : 1}
          adjustsFontSizeToFit={!name.includes(' ')}
          style={{ flex: widths[0] }}
        >
          {name}
        </Text>
        {numbers.map((value, at) => (
          <Text
            key={at}
            tabular
            align="right"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ flex: widths[at + 1] }}
          >
            {count(value)}
          </Text>
        ))}
      </View>
    </View>
  ))
  return (
    <View>
      <View style={styles.head} accessibilityElementsHidden>
        {head.map((name, index) => (
          <Text
            key={name}
            size="xs"
            weight="medium"
            color="mutedForeground"
            align={index ? 'right' : 'left'}
            // A line for each word.
            numberOfLines={name.split(' ').length}
            adjustsFontSizeToFit
            style={{ flex: widths[index] }}
          >
            {name}
          </Text>
        ))}
      </View>
      {maxHeight ? (
        <ScrollView style={{ maxHeight }} nestedScrollEnabled scrollsToTop={false}>
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </View>
  )
}

const useStyles = createStyles(() => {
  const line = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingHorizontal: space(4)
  } as const
  return {
    line: { ...line, minHeight: 44, paddingVertical: space(2) },
    head: { ...line, alignItems: 'flex-end', paddingTop: space(3), paddingBottom: space(2) }
  }
})
