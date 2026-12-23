import { useState } from 'react'
import { Pressable, useWindowDimensions, View, type FlatListProps } from 'react-native'

import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { foldText } from '@/shared/viajud'
import { createStyles, greyFill, space } from '@/theme'
import { SearchField } from '@/ui/Input'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { SheetList } from '@/ui/SheetFrame'
import { Text } from '@/ui/Text'
import { emojiGroups } from './emojiGroups'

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

/** findEmoji lists the emoji by kind, or only the ones that have every word of the search. */
export function findEmoji(search: string) {
  const words = foldText(search).split(/\s+/).filter(Boolean)
  const isFound = (line: string) => {
    const folded = foldText(line)
    return words.every((word) => folded.includes(word))
  }
  return Object.entries(emojiGroups)
    .map(([name, group]) => {
      const lines = group.split('\n')
      return {
        title: TITLES[name as keyof typeof TITLES],
        emoji: (words.length ? lines.filter(isFound) : lines).map((line) => line.split(' ')[0]!)
      }
    })
    .filter(({ emoji }) => emoji.length > 0)
}

const SIZE = 44
const EDGE = space(2)

type Line = { key: string; title: string } | { key: string; emoji: string[] }

function linesOf(search: string, columns: number): Line[] {
  return findEmoji(search).flatMap(({ title, emoji }) => {
    const lines: Line[] = [{ key: title, title }]
    for (let at = 0; at < emoji.length; at += columns) {
      lines.push({ key: `${title}-${at}`, emoji: emoji.slice(at, at + columns) })
    }
    return lines
  })
}

interface GridProps extends Pick<
  FlatListProps<Line>,
  'keyboardDismissMode' | 'automaticallyAdjustKeyboardInsets'
> {
  search?: string
  /** The room there is for it. */
  width: number
  onPick: (emoji: string) => void
}

/** EmojiGrid is the emoji a search finds, or all of them. */
export function EmojiGrid({ search = '', width, onPick, ...list }: GridProps) {
  const styles = useStyles()
  const room = width - 2 * EDGE
  const columns = Math.floor(room / SIZE)
  return (
    <SheetList
      {...list}
      data={linesOf(search, columns)}
      keyExtractor={({ key }) => key}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="always"
      initialNumToRender={12}
      ListEmptyComponent={
        <Text color="mutedForeground" align="center" style={styles.empty}>
          {t('globals.messages.noResultsFound')}
        </Text>
      }
      renderItem={({ item }) =>
        'title' in item ? (
          <Text
            size="xs"
            weight="semibold"
            color="mutedForeground"
            accessibilityRole="header"
            style={styles.title}
          >
            {item.title}
          </Text>
        ) : (
          <View style={styles.row}>
            {item.emoji.map((emoji) => (
              <Pressable
                key={emoji}
                onPress={() => {
                  haptics.selection()
                  onPick(emoji)
                }}
                accessibilityRole="button"
                // VoiceOver has its own name for each one.
                accessibilityLabel={emoji}
                style={({ pressed }) => [
                  styles.cell,
                  { width: room / columns },
                  pressed && styles.pressed
                ]}
              >
                <Text allowFontScaling={false} style={styles.emoji}>
                  {emoji}
                </Text>
              </Pressable>
            ))}
          </View>
        )
      }
    />
  )
}

function EmojiSheet({ visible, close, onClosed }: OverlayProps<string>) {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const [search, setSearch] = useState('')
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
      <EmojiGrid
        search={search}
        width={width}
        onPick={close}
        // The iPhone does not move the sheet: its last emoji would stay behind the keyboard.
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      />
    </Sheet>
  )
}

const useStyles = createStyles((colors) => ({
  search: { marginHorizontal: space(4), marginBottom: space(1) },
  list: { padding: EDGE },
  empty: { paddingVertical: space(6) },
  title: { paddingHorizontal: space(2), paddingTop: space(3), paddingBottom: space(1) },
  row: { flexDirection: 'row' },
  cell: {
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: SIZE / 2
  },
  pressed: { backgroundColor: greyFill(colors) },
  emoji: { fontSize: 29, lineHeight: 36 }
}))
