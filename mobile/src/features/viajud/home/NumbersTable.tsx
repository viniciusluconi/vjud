import { ScrollView, View } from 'react-native'

import { createStyles, space } from '@/theme'
import { Text } from '@/ui/Text'
import { count } from '../format'

interface Props {
  /** What each column is; the first one names the lines. */
  head: string[]
  /** How much of the width each column takes. */
  widths: number[]
  lines: { name: string; numbers: number[] }[]
  /** Scrolls inside this height, under the names of the columns. */
  maxHeight?: number
}

/** NumbersTable is a table small enough for a phone: a name and a few numbers in each line. */
export function NumbersTable({ head, widths, lines, maxHeight }: Props) {
  const styles = useStyles()
  const body = lines.map(({ name, numbers }, index) => (
    <View
      key={index}
      style={[styles.line, index > 0 && styles.separated]}
      accessible
      accessibilityLabel={[
        name,
        ...numbers.map((value, at) => `${head[at + 1]}: ${count(value)}`)
      ].join(', ')}
    >
      <Text weight="medium" tabular style={{ flex: widths[0] }}>
        {name}
      </Text>
      {numbers.map((value, at) => (
        <Text key={at} tabular align="right" style={{ flex: widths[at + 1] }}>
          {count(value)}
        </Text>
      ))}
    </View>
  ))
  return (
    <View>
      <View style={[styles.line, styles.head]} accessibilityElementsHidden>
        {head.map((name, index) => (
          <Text
            key={name}
            weight="medium"
            color="mutedForeground"
            align={index ? 'right' : 'left'}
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

const useStyles = createStyles((colors) => ({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 40,
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  head: { borderBottomWidth: 1, borderBottomColor: colors.border },
  separated: { borderTopWidth: 1, borderTopColor: colors.border }
}))
