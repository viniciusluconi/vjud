import type { ReactElement, ReactNode } from 'react'
import { Keyboard, Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { listTime } from '@/lib/dates'
import { matchPreview } from '@/shared/atendimento'
import { MARGIN, createStyles, space } from '@/theme'
import { Header } from '@/ui/Header'
import { HeaderSearch } from '@/ui/HeaderSearch'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { FlatList, ScrollView } from '@/ui/scroll'
import { Centered, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import type { Sign } from '../lista/preview'
import { RowLayout } from '../lista/RowLayout'
import { Highlighted } from './Highlighted'

// The search in the messages of a single conversation: with a contact, or with Juno.

/** MessageSearch is the page of it: the field in the bar and, before anything is written, what it is for. */
export function MessageSearch({
  name,
  value,
  onChangeText,
  loading,
  children
}: {
  /** Whose conversation it is. */
  name: string
  value: string
  onChangeText: (text: string) => void
  loading: boolean
  /** What was found. */
  children: ReactNode
}) {
  return (
    <Screen
      background="background"
      header={
        <Header
          leave="back"
          title={
            <HeaderSearch
              autoFocus
              value={value}
              onChangeText={onChangeText}
              loading={loading}
              placeholder={t('conversation.messageSearch.title')}
            />
          }
        />
      }
    >
      {value.trim() ? (
        children
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled">
          <QuietNote text={t('conversation.messageSearch.hint', { name })} />
        </ScrollView>
      )}
    </Screen>
  )
}

interface FoundListProps<T> {
  /** Undefined while nothing was read yet. */
  items: T[] | undefined
  query: { error: Error | null; isError: boolean; refetch: () => Promise<unknown> }
  renderItem: (item: T) => ReactElement
  /** In the place of the messages when there is none. */
  empty: ReactElement | undefined
  footer?: ReactElement
  onEndReached?: () => void
}

/** FoundList lists messages, the newest first. */
export function FoundList<T extends { uuid: string }>({
  items,
  query: { error, isError, refetch },
  renderItem,
  empty,
  footer,
  onEndReached
}: FoundListProps<T>) {
  const styles = useStyles()
  const refreshControl = usePullToRefresh(refetch)
  const retry = () => void refetch()
  if (!items) {
    if (!isError) return null
    return (
      <Centered>
        <ErrorState error={error} onRetry={retry} />
      </Centered>
    )
  }
  return (
    <FlatList
      testID="mensagens-encontradas"
      data={items}
      keyExtractor={({ uuid }) => uuid}
      renderItem={({ item }) => renderItem(item)}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={refreshControl}
      onEndReachedThreshold={1}
      onEndReached={onEndReached}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        isError ? (
          <View style={styles.error}>
            <ErrorNote error={error} onRetry={retry} />
          </View>
        ) : undefined
      }
      ListEmptyComponent={empty}
      ListFooterComponent={footer}
    />
  )
}

/** FoundRow is one of them: who wrote it, when, and the passage with what was looked for. A touch goes to it. */
export function FoundRow({
  author,
  date,
  text,
  term = '',
  signs = [],
  today,
  onPress
}: {
  author: string
  date: string
  text: string
  term?: string
  /** Before the text. */
  signs?: Sign[]
  today: Date
  onPress: () => void
}) {
  const time = listTime(date, today)
  return (
    <Pressable
      onPress={() => {
        // The conversation would come under it.
        Keyboard.dismiss()
        onPress()
      }}
      accessibilityRole="button"
      accessibilityLabel={[author, time, ...signs.map(({ label }) => label), text]
        .filter(Boolean)
        .join(', ')}
    >
      {({ pressed }) => (
        <RowLayout
          filled={pressed}
          name={author}
          time={time}
          signs={signs.length ? signs : undefined}
          preview={<Highlighted text={matchPreview(text, term)} term={term} />}
          lines={2}
        />
      )}
    </Pressable>
  )
}

/** QuietNote says something in the middle of an empty page, under the bar. */
export function QuietNote({ text }: { text: string }) {
  const styles = useStyles()
  return (
    <Text color="mutedForeground" align="center" style={styles.note}>
      {text}
    </Text>
  )
}

const useStyles = createStyles(() => ({
  list: { flexGrow: 1, paddingTop: space(2), paddingBottom: space(4) },
  error: { paddingHorizontal: MARGIN, paddingVertical: space(2) },
  note: { paddingHorizontal: space(8), paddingTop: space(8) }
}))
