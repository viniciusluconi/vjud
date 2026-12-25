import { useInfiniteQuery } from '@tanstack/react-query'
import { router, useIsFocused, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import type { MessageResult } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { fullName, oneLine } from '@/lib/text'
import { useDebounced } from '@/lib/useDebounced'
import { routes } from '@/navigation/routes'
import { ListEnd } from '@/ui/states'
import { officeName } from '../conversa/messageActions'
import type { Sign } from '../lista/preview'
import { conversationQuery, knownConversation } from '../queries'
import { FoundList, FoundRow, MessageSearch, QuietNote } from './InConversation'
import { searchInConversation } from './queries'

const NOTE: Sign = { icon: 'lock-rounded', label: t('globals.terms.privateNote') }

const authorOf = ({ type, sender, contact }: MessageResult) =>
  type === 'incoming'
    ? fullName(contact) || contact.email || t('globals.terms.contact')
    : officeName({ name: fullName(sender) }, undefined)

/** ConversationSearchScreen looks for a message in a conversation. A touch goes to it. */
export function ConversationSearchScreen() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>()
  const today = useToday()
  const { data: conversation = knownConversation(uuid) } = useScreenQuery(conversationQuery(uuid))
  const [text, setText] = useState('')
  const typed = text.trim()
  const term = useDebounced(typed)
  const query = useInfiniteQuery({
    ...searchInConversation(uuid, term),
    subscribed: useIsFocused()
  })
  const isReading =
    typed !== '' && (typed !== term || (query.isFetching && !query.isFetchingNextPage))
  const found = query.data?.pages.flatMap(({ results }) => results)
  return (
    <MessageSearch
      name={fullName(conversation?.contact) || t('globals.terms.contact')}
      value={text}
      onChangeText={setText}
      loading={isReading}
    >
      <FoundList
        items={found}
        query={{
          error: query.error,
          // The next page says so by itself, at the end.
          isError: query.isError && !query.isFetchNextPageError,
          refetch: query.refetch
        }}
        // What was found before stays until the next answer.
        empty={isReading ? undefined : <QuietNote text={t('conversation.messageSearch.empty')} />}
        renderItem={(message) => (
          <FoundRow
            author={authorOf(message)}
            date={message.created_at}
            text={oneLine(message.snippet || message.text_content)}
            term={term}
            signs={message.private ? [NOTE] : undefined}
            today={today}
            onPress={() => router.dismissTo(routes.conversation(uuid, message.uuid))}
          />
        )}
        footer={found?.length ? <ListEnd query={query} /> : undefined}
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetching && !query.isError) void query.fetchNextPage()
        }}
      />
    </MessageSearch>
  )
}
