import { FlatList, Pressable, useWindowDimensions, View } from 'react-native'

import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { Text } from '@/ui/Text'
import { findEmoji } from '../conversa/EmojiSheet'
import { Panel } from './Panel'

const SIZE = 44
/** What is not emoji in the width of the screen: the margins of the panel and of the list. */
const MARGINS = space(8)

type Line =
  { key: string; title: string } | { key: string; emoji: { char: string; name: string }[] }

function linesOf(columns: number): Line[] {
  return findEmoji('').flatMap(({ title, emoji }) => {
    const lines: Line[] = [{ key: title, title }]
    for (let at = 0; at < emoji.length; at += columns) {
      lines.push({ key: `${title}-${at}`, emoji: emoji.slice(at, at + columns) })
    }
    return lines
  })
}

/** EmojiPanel puts emoji in the text, one after the other, as the web's picker does over the bar. */
export function EmojiPanel({ onPick }: { onPick: (emoji: string) => void }) {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  return (
    <Panel>
      <FlatList
        data={linesOf(Math.floor((width - MARGINS) / SIZE))}
        keyExtractor={({ key }) => key}
        keyboardShouldPersistTaps="always"
        initialNumToRender={8}
        contentContainerStyle={styles.list}
        renderItem={({ item }) =>
          'title' in item ? (
            <Text
              size="xs"
              weight="medium"
              color="mutedForeground"
              accessibilityRole="header"
              style={styles.title}
            >
              {item.title}
            </Text>
          ) : (
            <View style={styles.row}>
              {item.emoji.map(({ char, name }) => (
                <Pressable
                  key={char}
                  onPress={() => {
                    haptics.selection()
                    onPick(char)
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={name.split(' ').slice(0, 4).join(' ')}
                  style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
                >
                  <Text allowFontScaling={false} style={styles.emoji}>
                    {char}
                  </Text>
                </Pressable>
              ))}
            </View>
          )
        }
      />
    </Panel>
  )
}

const useStyles = createStyles((colors) => ({
  list: { padding: space(2) },
  title: { paddingHorizontal: space(2), paddingVertical: space(1) },
  row: { flexDirection: 'row' },
  cell: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: SIZE / 2
  },
  pressed: { backgroundColor: colors.chatHover },
  emoji: { fontSize: 27, lineHeight: 34 }
}))
