import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { FlatList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { createStyles, radius, space } from '@/theme'
import { Loading } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { readText } from './files'

const PART = 3000

/**
 * splitText cuts a long text where a line ends, or at least a word, into pieces that the phone draws only when
 * they come near the screen. The summary of a case has thousands of lines.
 */
export function splitText(text: string): string[] {
  const parts: string[] = []
  let from = 0
  while (text.length - from > PART) {
    const line = text.lastIndexOf('\n', from + PART)
    const cut = line > from ? line : text.lastIndexOf(' ', from + PART)
    const end = cut > from ? cut : from + PART
    parts.push(text.slice(from, end))
    from = cut > from ? end + 1 : end
  }
  parts.push(text.slice(from))
  return parts
}

/** TextPane shows a plain text on a card, as it was written. */
export function TextPane({ file, onFail }: { file: string; onFail: () => void }) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { data, isError } = useQuery({
    queryKey: ['texto', file],
    queryFn: async () => splitText(await readText(file)),
    gcTime: 0,
    retry: false
  })

  useEffect(() => {
    if (isError) onFail()
  }, [isError, onFail])

  if (!data) return <Loading />
  return (
    <FlatList
      data={data}
      keyExtractor={(_, index) => String(index)}
      initialNumToRender={2}
      contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + space(4) }]}
      renderItem={({ item, index }) => (
        <View
          style={[
            styles.part,
            index === 0 && styles.first,
            index === data.length - 1 && styles.last
          ]}
        >
          <Text selectable style={styles.text}>
            {item}
          </Text>
        </View>
      )}
    />
  )
}

const useStyles = createStyles((colors) => ({
  list: { padding: space(4) },
  part: {
    paddingHorizontal: space(4),
    borderColor: colors.border,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    backgroundColor: colors.card,
    borderCurve: 'continuous'
  },
  first: {
    paddingTop: space(4),
    borderTopWidth: 1,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg
  },
  last: {
    paddingBottom: space(4),
    borderBottomWidth: 1,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg
  },
  text: { lineHeight: 22.75 }
}))
