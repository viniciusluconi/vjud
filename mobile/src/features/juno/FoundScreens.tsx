import { keepPreviousData, type UseQueryResult } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { View } from 'react-native'

import type { JunoMessage } from '@/api/types/juno'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { useDebounced } from '@/lib/useDebounced'
import { createStyles } from '@/theme'
import { Header } from '@/ui/Header'
import { Screen } from '@/ui/Screen'
import { Loading } from '@/ui/Spinner'
import { EmptyState } from '@/ui/states'
import { FoundList, FoundRow, MessageSearch, QuietNote } from '../atendimento/busca/InConversation'
import { searchQuery, starredQuery } from './chat'
import { authorOf, previewOf } from './messages'
import { showInChat } from './wanted'

/** SearchScreen looks for a message in the conversation with Juno. */
export function SearchScreen() {
  const [text, setText] = useState('')
  const typed = text.trim()
  const term = useDebounced(typed)
  const query = useScreenQuery({
    ...searchQuery(term),
    enabled: term !== '',
    placeholderData: keepPreviousData
  })
  const isReading = typed !== '' && (typed !== term || query.isFetching)
  return (
    <MessageSearch name={t('juno.name')} value={text} onChangeText={setText} loading={isReading}>
      <Found
        query={query}
        term={term}
        // What was found before stays until the next answer.
        empty={isReading ? undefined : <QuietNote text={t('conversation.messageSearch.empty')} />}
      />
    </MessageSearch>
  )
}

/** StarredScreen lists the messages with a star. */
export function StarredScreen() {
  const styles = useStyles()
  const query = useScreenQuery(starredQuery)
  return (
    <Screen
      background="background"
      header={<Header title={t('juno.starredMessages')} leave="back" />}
    >
      {query.isPending ? (
        <Loading />
      ) : (
        <Found
          query={query}
          empty={
            <View style={styles.none}>
              <EmptyState icon="star-outline-rounded" title={t('juno.noStarred')} />
            </View>
          }
        />
      )}
    </Screen>
  )
}

/** Found lists what was found of it. A touch goes to the message in the conversation. */
function Found({
  query,
  term,
  empty
}: {
  query: UseQueryResult<JunoMessage[]>
  /** What was looked for, stronger where it is. */
  term?: string
  empty: ReactElement | undefined
}) {
  const today = useToday()
  return (
    <FoundList
      items={query.data}
      query={query}
      empty={empty}
      renderItem={(message) => (
        <FoundRow
          author={authorOf(message)}
          date={message.created_at}
          text={previewOf(message)}
          term={term}
          today={today}
          onPress={() => showInChat(message.uuid)}
        />
      )}
    />
  )
}

const useStyles = createStyles(() => ({
  none: { flexGrow: 1, justifyContent: 'center' }
}))
