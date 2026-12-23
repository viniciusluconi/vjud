import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { FlatList, Pressable, View } from 'react-native'

import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import type { ForwardResult, ForwardTarget, Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { fullName } from '@/lib/text'
import { useDebounced } from '@/lib/useDebounced'
import { isWhatsAppWindowOpen } from '@/shared/atendimento'
import { createStyles, space, withAlpha } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { IconButton } from '@/ui/Button'
import { SearchField } from '@/ui/Input'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { Loading } from '@/ui/Spinner'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import type { OpenConversation } from './context'
import { quoteOf } from './messageActions'
import { QuotedMessage } from './QuotedMessage'

// WhatsApp forwards a message to at most five chats at once.
const MAX_TARGETS = 5
const TIMEOUT = 60_000

interface Options {
  message: Message
  conversation: OpenConversation
}

/** forwardMessage opens the list of conversations a message can be sent to. */
export const forwardMessage = (options: Options) =>
  present((overlay) => <ForwardSheet {...overlay} {...options} />)

const nameOf = ({ contact }: ForwardTarget) => fullName(contact) || contact.phone_number || ''

/** forwardOutcome says how sending to several conversations ended. */
function forwardOutcome(results: ForwardResult[]): { done: boolean; text: string } {
  const sent = results.filter(({ ok }) => ok).length
  const error = results.find(({ ok }) => !ok)?.error ?? ''
  if (!sent) return { done: false, text: error || t('conversation.forward.failed') }
  if (sent === results.length) {
    return { done: true, text: t('conversation.forward.sent', { count: sent }, sent) }
  }
  const text = t('conversation.forward.partial', { ok: sent, total: results.length })
  return { done: false, text: `${text}. ${error}`.trim() }
}

function ForwardSheet({
  visible,
  close,
  onClosed,
  message,
  conversation
}: OverlayProps<void> & Options) {
  const styles = useStyles()
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState<ForwardTarget[]>([])
  const [sending, setSending] = useState(false)
  const term = useDebounced(search.trim())
  const targets = useQuery({
    queryKey: ['encaminhar', term],
    queryFn: ({ signal }) =>
      api.get<ForwardTarget[]>('/api/v1/conversations/forward-targets', {
        query: { q: term },
        signal
      }),
    placeholderData: keepPreviousData
  })
  const full = chosen.length >= MAX_TARGETS
  const isChosen = ({ uuid }: ForwardTarget) => chosen.some((target) => target.uuid === uuid)

  const toggle = (target: ForwardTarget) => {
    haptics.selection()
    setChosen(
      isChosen(target) ? chosen.filter(({ uuid }) => uuid !== target.uuid) : [...chosen, target]
    )
  }

  const send = async () => {
    setSending(true)
    try {
      const results = await api.post<ForwardResult[]>(
        `/api/v1/conversations/${conversation.uuid}/messages/${message.uuid}/forward`,
        { conversation_uuids: chosen.map(({ uuid }) => uuid) },
        { timeout: TIMEOUT }
      )
      const { done, text } = forwardOutcome(results)
      if (done) toast.success(text)
      else toast.error(text)
      if (results.some(({ ok }) => ok)) close()
    } catch (error) {
      toast.error(error)
      // It may have gone to some of them: they are better looked at than chosen again.
      if (isUncertain(error)) close()
    } finally {
      setSending(false)
    }
  }

  return (
    <Sheet
      visible={visible}
      onRequestClose={() => {
        if (!sending) close()
      }}
      onClosed={onClosed}
      title={t('conversation.forward.title')}
      tall
    >
      <SearchField
        value={search}
        onChangeText={setSearch}
        loading={targets.isFetching}
        placeholder={t('conversation.forward.search')}
        style={styles.search}
      />
      <Text size="15" color="primary" style={styles.heading}>
        {full
          ? t('conversation.forward.limit', { max: MAX_TARGETS })
          : t('conversation.forward.recent')}
      </Text>
      {targets.data ? (
        <FlatList
          data={targets.data}
          keyExtractor={({ uuid }) => uuid}
          style={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={
            <Text color="mutedForeground" align="center" style={styles.empty}>
              {t('conversation.forward.noResults')}
            </Text>
          }
          renderItem={({ item }) => (
            <Target
              target={item}
              checked={isChosen(item)}
              locked={sending || (full && !isChosen(item))}
              onPress={() => toggle(item)}
            />
          )}
        />
      ) : targets.isError ? (
        <ErrorState error={targets.error} onRetry={() => void targets.refetch()} />
      ) : (
        <Loading />
      )}
      <View style={styles.preview}>
        <QuotedMessage
          compact
          quote={quoteOf(message)}
          original={message}
          conversation={conversation}
        />
      </View>
      {chosen.length ? (
        <View style={styles.bar}>
          <Text size="15" numberOfLines={1} style={styles.names}>
            {chosen.map(nameOf).join(', ')}
          </Text>
          <IconButton
            size="icon-lg"
            variant="default"
            icon="send-rounded"
            label={t('globals.messages.send')}
            loading={sending}
            onPress={() => void send()}
          />
        </View>
      ) : null}
    </Sheet>
  )
}

function Target({
  target,
  checked,
  locked,
  onPress
}: {
  target: ForwardTarget
  checked: boolean
  locked: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  const { contact } = target
  // Outside its 24 hours a chat only takes templates, and WhatsApp would refuse the copy.
  const open = isWhatsAppWindowOpen(target)
  const detail = open
    ? contact.phone_number || target.last_message || ''
    : t('conversation.forward.windowClosed')
  const disabled = !open || locked
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityLabel={`${nameOf(target)}, ${detail}`}
      accessibilityState={{ checked, disabled }}
      style={({ pressed }) => [styles.target, pressed && styles.pressed]}
    >
      <View style={[styles.box, checked && styles.boxOn, !open && styles.faded]}>
        {checked ? <Icon name="check-rounded" size={14} color="primaryForeground" /> : null}
      </View>
      <Avatar
        name={fullName(contact)}
        uri={contact.avatar_url}
        size={48}
        style={!open && styles.fadedPhoto}
      />
      <View style={styles.text}>
        <Text
          size="base"
          color={open ? 'foreground' : 'mutedForeground'}
          numberOfLines={1}
          style={styles.name}
        >
          {nameOf(target)}
        </Text>
        <Text color="mutedForeground" numberOfLines={1}>
          {detail}
        </Text>
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  search: { marginHorizontal: space(4), marginTop: space(2) },
  heading: { paddingHorizontal: space(6), paddingTop: space(3), paddingBottom: space(2) },
  list: { flex: 1 },
  empty: { paddingHorizontal: space(6), paddingVertical: space(8) },
  target: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(4),
    minHeight: 72,
    paddingHorizontal: space(6),
    paddingVertical: space(2)
  },
  pressed: { backgroundColor: colors.chatHover },
  box: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    borderWidth: 2,
    borderColor: withAlpha(colors.mutedForeground, 0.6)
  },
  boxOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  faded: { opacity: 0.4 },
  fadedPhoto: { opacity: 0.5 },
  text: { flex: 1, minWidth: 0 },
  name: { lineHeight: 21 },
  preview: {
    paddingHorizontal: space(4),
    paddingVertical: space(3),
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingLeft: space(6),
    paddingRight: space(4),
    paddingVertical: space(3),
    backgroundColor: colors.chatHover
  },
  names: { flex: 1 }
}))
