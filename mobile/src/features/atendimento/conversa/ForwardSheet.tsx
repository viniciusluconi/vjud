import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { KeyboardStickyView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import type { ForwardResult, ForwardTarget, Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { fullName } from '@/lib/text'
import { useDebounced } from '@/lib/useDebounced'
import { isWhatsAppWindowOpen } from '@/shared/atendimento'
import { createStyles, greyFill, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { IconButton } from '@/ui/Button'
import { BLOCK_RADIUS } from '@/ui/Card'
import { Mark } from '@/ui/controls'
import { SearchField } from '@/ui/Input'
import { present, type OverlayProps } from '@/ui/overlay'
import { SectionLabel } from '@/ui/rows'
import { useSize } from '@/ui/Screen'
import { Sheet } from '@/ui/Sheet'
import { SheetList } from '@/ui/SheetFrame'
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

/** A message and the conversation it is in. */
export interface Forwarded {
  message: Message
  conversation: Pick<OpenConversation, 'uuid' | 'contact'>
}

/** forwardMessages opens the list of conversations messages can be sent to. True when they went out. */
export function forwardMessages(messages: Forwarded[]) {
  // One that was chosen by more than one of its files goes out once.
  const once = [...new Map(messages.map((item) => [item.message.uuid, item])).values()]
  return present<true>((overlay) => <ForwardSheet {...overlay} messages={once} />)
}

export const forwardMessage = (message: Forwarded) => forwardMessages([message])

const nameOf = ({ contact }: ForwardTarget) => fullName(contact) || contact.phone_number || ''

/** joinResults has a conversation as reached only when every message until now got there. */
const joinResults = (before: ForwardResult[], now: ForwardResult[]) =>
  before.map((result) =>
    result.ok
      ? (now.find((item) => item.conversation_uuid === result.conversation_uuid) ?? result)
      : result
  )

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
  messages
}: OverlayProps<true> & { messages: Forwarded[] }) {
  const styles = useStyles()
  /** What the sheet leaves free at its end, which the bar fills. */
  const end = Math.max(useSafeAreaInsets().bottom, space(4))
  const bar = useSize()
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
    let results: ForwardResult[] | undefined
    try {
      // One after the other, for each conversation to get them in order.
      for (const { message, conversation } of messages) {
        const now = await api.post<ForwardResult[]>(
          `/api/v1/conversations/${conversation.uuid}/messages/${message.uuid}/forward`,
          { conversation_uuids: chosen.map(({ uuid }) => uuid) },
          { timeout: TIMEOUT }
        )
        results = results ? joinResults(results, now) : now
      }
      const { done, text } = forwardOutcome(results ?? [])
      if (done) toast.success(text)
      else toast.error(text)
      if (results?.some(({ ok }) => ok)) close(true)
    } catch (error) {
      toast.error(error)
      // Some may have gone out: they are better looked at than chosen again.
      if (results || isUncertain(error)) close()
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
      locked={sending}
      style={styles.sheet}
    >
      <SearchField
        value={search}
        onChangeText={setSearch}
        loading={targets.isFetching}
        placeholder={t('conversation.forward.search')}
        style={styles.search}
      />
      <View style={styles.body}>
        {targets.data ? (
          <SheetList
            data={targets.data}
            keyExtractor={({ uuid }) => uuid}
            contentContainerStyle={[styles.page, { paddingBottom: bar.height - end + space(4) }]}
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListHeaderComponent={
              <SectionLabel>
                {full
                  ? t('conversation.forward.limit', { max: MAX_TARGETS })
                  : t('conversation.forward.recent')}
              </SectionLabel>
            }
            ListEmptyComponent={
              <Text color="mutedForeground" align="center" style={styles.empty}>
                {t('conversation.forward.noResults')}
              </Text>
            }
            renderItem={({ item, index }) => (
              <Target
                target={item}
                first={index === 0}
                last={index === targets.data.length - 1}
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
        {/* The sheet stays where it is when the keyboard comes, and already leaves this room at its end. */}
        <KeyboardStickyView offset={{ opened: end }} style={[styles.foot, { bottom: -end }]}>
          <View {...bar.view} style={[styles.bar, { paddingBottom: space(3) + end }]}>
            <View style={styles.sent}>
              {messages.length === 1 ? (
                <QuotedMessage
                  compact
                  quote={quoteOf(messages[0]!.message)}
                  original={messages[0]!.message}
                  conversation={messages[0]!.conversation}
                  style={styles.quote}
                />
              ) : (
                <Text weight="medium" style={styles.names}>
                  {t('conversation.forward.messages', { count: messages.length }, messages.length)}
                </Text>
              )}
              {chosen.length ? (
                <Text size="xs" numberOfLines={1} style={styles.names}>
                  {chosen.map(nameOf).join(', ')}
                </Text>
              ) : null}
            </View>
            {chosen.length ? (
              <IconButton
                header
                variant="default"
                icon="send-rounded"
                label={t('globals.messages.send')}
                loading={sending}
                onPress={() => void send()}
              />
            ) : null}
          </View>
        </KeyboardStickyView>
      </View>
    </Sheet>
  )
}

function Target({
  target,
  first,
  last,
  checked,
  locked,
  onPress
}: {
  target: ForwardTarget
  /** The corners of the block are of its first row and of its last. */
  first: boolean
  last: boolean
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
      style={[styles.target, first && styles.first, last && styles.last]}
    >
      {({ pressed }) => (
        <View style={[styles.row, pressed && styles.pressed]}>
          <Avatar
            name={fullName(contact)}
            uri={contact.avatar_url}
            size={40}
            style={!open && styles.faded}
          />
          <View style={[styles.text, !last && styles.line]}>
            <View style={styles.person}>
              <Text size="base" color={open ? 'foreground' : 'mutedForeground'} numberOfLines={1}>
                {nameOf(target)}
              </Text>
              <Text size="xs" color="mutedForeground" numberOfLines={1}>
                {detail}
              </Text>
            </View>
            <Mark checked={checked} disabled={disabled} />
          </View>
        </View>
      )}
    </Pressable>
  )
}

const useStyles = createStyles((colors, { scheme }) => ({
  // Behind the block of rows, as in a page.
  sheet: { backgroundColor: colors.page },
  search: { marginHorizontal: space(4), marginBottom: space(2) },
  body: { flex: 1 },
  page: { paddingHorizontal: space(4), paddingTop: space(3) },
  empty: { paddingHorizontal: space(2), paddingVertical: space(8) },
  target: { overflow: 'hidden', backgroundColor: colors.card },
  first: { borderTopLeftRadius: BLOCK_RADIUS, borderTopRightRadius: BLOCK_RADIUS },
  last: { borderBottomLeftRadius: BLOCK_RADIUS, borderBottomRightRadius: BLOCK_RADIUS },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingLeft: space(4) },
  pressed: { backgroundColor: greyFill(colors) },
  faded: { opacity: 0.5 },
  text: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 60,
    minWidth: 0,
    paddingRight: space(4),
    paddingVertical: space(2)
  },
  line: { borderBottomWidth: 0.5, borderBottomColor: colors.border },
  person: { flex: 1, minWidth: 0 },
  // Over the end of the list, until the one of the sheet.
  foot: { position: 'absolute', left: 0, right: 0 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingHorizontal: space(4),
    paddingTop: space(3),
    borderTopWidth: 0.5,
    borderTopColor: colors.border,
    backgroundColor: colors.page
  },
  sent: { flex: 1, minWidth: 0, gap: space(1.5) },
  // Here there is no bubble behind it, and the shade it has over one would not show on the dark page.
  quote: { backgroundColor: colors.card },
  names: { paddingHorizontal: space(1) }
}))
