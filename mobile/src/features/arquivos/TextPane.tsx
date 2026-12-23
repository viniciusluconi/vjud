import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { View } from 'react-native'

import { createStyles, space } from '@/theme'
import { BLOCK_RADIUS } from '@/ui/Card'
import { FlatList } from '@/ui/scroll'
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

/** TextPane shows a plain text on a block, as it was written. */
export function TextPane({ file, onFail }: { file: string; onFail: () => void }) {
  const styles = useStyles()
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
      contentContainerStyle={styles.list}
      renderItem={({ item, index }) => (
        <View
          style={[
            styles.part,
            index === 0 && styles.first,
            index === data.length - 1 && styles.last
          ]}
        >
          <Text selectable relaxed>
            {item}
          </Text>
        </View>
      )}
    />
  )
}

const useStyles = createStyles((colors) => ({
  list: { paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(4) },
  part: {
    paddingHorizontal: space(4),
    borderCurve: 'continuous',
    backgroundColor: colors.card
  },
  first: {
    paddingTop: space(4),
    borderTopLeftRadius: BLOCK_RADIUS,
    borderTopRightRadius: BLOCK_RADIUS
  },
  last: {
    paddingBottom: space(4),
    borderBottomLeftRadius: BLOCK_RADIUS,
    borderBottomRightRadius: BLOCK_RADIUS
  }
}))
