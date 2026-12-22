import { useState } from 'react'
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native'

import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { foldText } from '@web/viajud/text'
import { createStyles, space } from '@/theme'
import { SearchField } from '@/ui/Input'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { Text } from '@/ui/Text'
import { emojiGroups } from './emoji.generated'

/** pickEmoji opens every emoji, by kind, with a search. Undefined when the person closes it. */
export const pickEmoji = () => present<string>((overlay) => <EmojiSheet {...overlay} />)

const TITLES = {
  faces: t('app.emoji.faces'),
  people: t('app.emoji.people'),
  nature: t('app.emoji.nature'),
  food: t('app.emoji.food'),
  places: t('app.emoji.places'),
  activities: t('app.emoji.activities'),
  objects: t('app.emoji.objects'),
  symbols: t('app.emoji.symbols'),
  flags: t('app.emoji.flags')
}

interface Emoji {
  char: string
  name: string
}

type Line = { key: string; title: string } | { key: string; emoji: Emoji[] }

const read = (group: string): Emoji[] =>
  group.split('\n').map((line) => {
    const space = line.indexOf(' ')
    return { char: line.slice(0, space), name: line.slice(space + 1) }
  })

/** findEmoji lists the emoji by kind, or only the ones whose name has every word of the search. */
export function findEmoji(search: string) {
  const words = foldText(search).split(/\s+/).filter(Boolean)
  return Object.entries(emojiGroups)
    .map(([name, group]) => ({
      title: TITLES[name as keyof typeof TITLES],
      emoji: read(group).filter(({ name: known }) => {
        const folded = words.length ? foldText(known) : ''
        return words.every((word) => folded.includes(word))
      })
    }))
    .filter(({ emoji }) => emoji.length > 0)
}

const SIZE = 44
const EDGE = space(2)

function linesOf(search: string, columns: number): Line[] {
  return findEmoji(search).flatMap(({ title, emoji }) => {
    const lines: Line[] = [{ key: title, title }]
    for (let at = 0; at < emoji.length; at += columns) {
      lines.push({ key: `${title}-${at}`, emoji: emoji.slice(at, at + columns) })
    }
    return lines
  })
}

function EmojiSheet({ visible, close, onClosed }: OverlayProps<string>) {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const [search, setSearch] = useState('')
  const room = width - 2 * EDGE
  const columns = Math.floor(room / SIZE)
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('conversation.message.react')}
      tall
    >
      <SearchField
        value={search}
        onChangeText={setSearch}
        placeholder={t('globals.terms.search')}
        style={styles.search}
      />
      <FlatList
        data={linesOf(search, columns)}
        keyExtractor={({ key }) => key}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={16}
        ListEmptyComponent={
          <Text color="mutedForeground" align="center" style={styles.empty}>
            {t('globals.messages.noResultsFound')}
          </Text>
        }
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
                    close(char)
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={name.split(' ').slice(0, 4).join(' ')}
                  style={({ pressed }) => [
                    styles.cell,
                    { width: room / columns },
                    pressed && styles.pressed
                  ]}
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
    </Sheet>
  )
}

const useStyles = createStyles((colors) => ({
  search: { marginHorizontal: space(4), marginTop: space(2) },
  list: { paddingHorizontal: EDGE, paddingTop: space(2) },
  empty: { paddingVertical: space(6) },
  title: { paddingHorizontal: space(2), paddingTop: space(3), paddingBottom: space(1) },
  row: { flexDirection: 'row' },
  cell: {
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: SIZE / 2
  },
  pressed: { backgroundColor: colors.chatHover },
  emoji: { fontSize: 29, lineHeight: 36 }
}))
