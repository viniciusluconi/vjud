import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { FlatList, Pressable, ScrollView, View } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { CopilotMessage, ToolApproval, UUID } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { tellFailure } from '@/features/contatos/failure'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { routes } from '@/navigation/routes'
import { useCan } from '@/session/store'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { Skeleton } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { Input } from '@/ui/Input'
import { confirm, pickOne } from '@/ui/menus'
import { htmlToText, RichText } from '@/ui/RichText'
import { copyText } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Loading } from '@/ui/Spinner'
import { Centered, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { insertIntoReply } from '../../compositor/drafts'
import { conversationKeys, knownConversation } from '../../queries'
import {
  addAsNote,
  ask,
  chatQuery,
  clearChat,
  decide,
  JUNO,
  loadPersona,
  personasQuery,
  setPersona,
  useJuno
} from './chat'
import { JunoIcon } from './JunoIcon'

/** JunoScreen is the private chat with the AI about a conversation. */
export function JunoScreen() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { uuid } = useLocalSearchParams<{ uuid: UUID }>()
  const thinking = useJuno((state) => state.thinking.includes(uuid))
  const {
    data: messages,
    error,
    isError,
    refetch
  } = useScreenQuery({ ...chatQuery(uuid), enabled: !thinking })
  const [text, setText] = useState('')

  useEffect(() => void loadPersona(), [])

  const send = async (question: string) => {
    setText('')
    if (!(await ask(uuid, question))) setText((typed) => typed || question)
  }
  const erase = async () => {
    const sure = await confirm({
      title: t('copilot.clearChat'),
      description: t('app.juno.clearHint'),
      action: t('globals.messages.delete'),
      variant: 'destructive'
    })
    if (sure) await clearChat(uuid).catch((error) => tellFailure(error, chatQuery(uuid).queryKey))
  }

  const lines: (CopilotMessage | 'thinking')[] = [
    ...(messages ?? []),
    ...(thinking ? THINKING : [])
  ]
  return (
    // Around the header too: it measures itself by its place in what is around it.
    <KeyboardAvoidingView
      behavior="padding"
      // The space for the home indicator is already at the end of the screen.
      keyboardVerticalOffset={-insets.bottom}
      style={styles.fill}
    >
      <Screen
        header={
          <Header
            title={JUNO}
            leave="back"
            actions={
              messages?.length ? (
                <IconButton
                  header
                  icon="ink-eraser-outline-rounded"
                  label={t('copilot.clearChat')}
                  disabled={thinking}
                  onPress={() => void erase()}
                />
              ) : null
            }
          >
            <PersonaBar />
          </Header>
        }
      >
        {messages ? (
          <>
            {isError ? (
              <View style={styles.error}>
                <ErrorNote error={error} onRetry={() => void refetch()} />
              </View>
            ) : null}
            {lines.length ? (
              <FlatList
                inverted
                data={lines.reverse()}
                keyExtractor={(_, index) => String(lines.length - index)}
                renderItem={({ item }) =>
                  item === 'thinking' ? (
                    <Thinking />
                  ) : (
                    <Line message={item} uuid={uuid} busy={thinking} />
                  )
                }
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                contentContainerStyle={styles.list}
              />
            ) : (
              <Welcome onAsk={(question) => void send(question)} />
            )}
            <View style={[styles.bar, { paddingBottom: insets.bottom + space(3) }]}>
              <Input
                multiline
                value={text}
                onChangeText={setText}
                placeholder={t('copilot.placeholder')}
                accessibilityLabel={t('copilot.placeholder')}
                style={styles.field}
                trailing={
                  <IconButton
                    icon="send-rounded"
                    label={t('globals.messages.send')}
                    color={text.trim() ? 'primary' : 'mutedForeground'}
                    disabled={!text.trim() || thinking}
                    onPress={() => void send(text.trim())}
                  />
                }
              />
            </View>
          </>
        ) : isError ? (
          <Centered>
            <ErrorState error={error} onRetry={() => void refetch()} />
          </Centered>
        ) : (
          <Loading />
        )}
      </Screen>
    </KeyboardAvoidingView>
  )
}

const THINKING = ['thinking'] as const

/** PersonaBar chooses whose way of speaking she borrows, when the office has assistants. */
function PersonaBar() {
  const styles = useStyles()
  const persona = useJuno((state) => state.persona)
  const { data: personas } = useQuery(personasQuery)
  const gone = !!persona && !!personas && !personas.some(({ id }) => id === persona)
  useEffect(() => {
    if (gone) setPersona(0)
  }, [gone])
  if (!personas?.length) return null
  const options = [{ id: 0, name: JUNO }, ...personas].map(({ id, name }) => ({
    value: id,
    label: name
  }))
  const name = options.find(({ value }) => value === persona)?.label ?? JUNO
  const choose = async () => {
    const chosen = await pickOne({ title: t('app.juno.persona'), options, selected: persona })
    if (chosen !== undefined) setPersona(chosen)
  }
  return (
    <Pressable
      onPress={() => void choose()}
      hitSlop={{ top: 8, bottom: 4 }}
      accessibilityRole="combobox"
      accessibilityLabel={t('app.juno.persona')}
      accessibilityValue={{ text: name }}
      style={styles.persona}
    >
      <Text size="xs" color="mutedForeground" numberOfLines={1}>
        {name}
      </Text>
      <Icon name="unfold-more-rounded" size={14} color="mutedForeground" />
    </Pressable>
  )
}

function Welcome({ onAsk }: { onAsk: (question: string) => void }) {
  const styles = useStyles()
  return (
    <ScrollView
      alwaysBounceVertical={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.welcome}
    >
      <Face size={48} />
      <View style={styles.greeting}>
        <Text size="base" weight="semibold" align="center">
          {JUNO}
        </Text>
        <Text color="mutedForeground" align="center">
          {t('copilot.emptyState', { name: JUNO })}
        </Text>
      </View>
      <View style={styles.presets}>
        {[t('copilot.preset.summarize'), t('copilot.preset.nextStep')].map((question) => (
          <Pressable
            key={question}
            onPress={() => onAsk(question)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.preset, pressed && styles.pressed]}
          >
            <Text>{question}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  )
}

function Face({ size }: { size: number }) {
  const styles = useStyles()
  return (
    <View style={[styles.face, { width: size, height: size, borderRadius: size / 2 }]}>
      <JunoIcon size={(size * 2) / 3} />
    </View>
  )
}

function Line({ message, uuid, busy }: { message: CopilotMessage; uuid: UUID; busy: boolean }) {
  const styles = useStyles()
  if (message.role === 'user') {
    return (
      <View style={[styles.line, styles.mine]}>
        <View style={[styles.bubble, styles.question]}>
          <Text color="primaryForeground" selectable>
            {message.content}
          </Text>
        </View>
      </View>
    )
  }
  return (
    <View style={styles.line}>
      <Face size={24} />
      <View style={styles.said}>
        {message.approval ? (
          <Permission approval={message.approval} uuid={uuid} busy={busy} />
        ) : (
          <>
            <View style={[styles.bubble, styles.answer]}>
              <RichText html={message.content} selectable />
            </View>
            <AnswerActions html={message.content} uuid={uuid} />
          </>
        )}
      </View>
    </View>
  )
}

/** AnswerActions takes an answer out of the private chat: to anywhere, to the reply or to a note. */
function AnswerActions({ html, uuid }: { html: string; uuid: UUID }) {
  const styles = useStyles()
  const canReply = useCan('messages:write')
  const canNote = useCan('messages:write_private')
  const [busy, setBusy] = useState(false)

  const insert = () => {
    const conversation = knownConversation(uuid)
    if (!conversation) return
    insertIntoReply(conversation, html)
    router.dismissTo(routes.conversation(uuid))
  }
  const note = async () => {
    setBusy(true)
    try {
      await addAsNote(uuid, html)
      toast.success(t('copilot.noteAdded'))
    } catch (error) {
      tellFailure(error, conversationKeys.messages(uuid))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.actions}>
      <IconButton
        size="icon-sm"
        icon="content-copy-outline-rounded"
        color="mutedForeground"
        label={t('globals.terms.copy')}
        onPress={() => void copyText(htmlToText(html), t('globals.messages.copied'))}
      />
      {canReply ? (
        <IconButton
          size="icon-sm"
          icon="reply-outline-rounded"
          color="mutedForeground"
          label={t('copilot.insertIntoReply')}
          onPress={insert}
        />
      ) : null}
      {canNote ? (
        <IconButton
          size="icon-sm"
          icon="sticky-note-2-outline-rounded"
          color="mutedForeground"
          label={t('copilot.addAsPrivateNote')}
          loading={busy}
          onPress={() => void note()}
        />
      ) : null}
    </View>
  )
}

// Where the tool's name goes in the sentence, to write it in another weight.
const NAME = '\u0000'

function readable(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

/** Permission is where she stops to ask whether she may use something outside the conversation. */
function Permission({
  approval,
  uuid,
  busy
}: {
  approval: ToolApproval
  uuid: UUID
  busy: boolean
}) {
  const styles = useStyles()
  const [before, after] = t('ai.toolApprovalDescription', { tool: NAME }).split(NAME)
  return (
    <View style={styles.permission}>
      <Text weight="semibold">{t('ai.toolApprovalTitle')}</Text>
      <Text size="xs" color="mutedForeground">
        {before}
        <Text size="xs" weight="medium">
          {approval.tool_display_name}
        </Text>
        {after}
      </Text>
      <View style={styles.request}>
        <Text size="xs" weight="medium">
          {t('globals.terms.arguments')}
        </Text>
        <Text size="xs" style={styles.arguments}>
          {readable(approval.arguments)}
        </Text>
      </View>
      <View style={styles.decision}>
        <Button
          size="sm"
          variant="outline"
          label={t('globals.messages.reject')}
          disabled={busy}
          onPress={() => void decide(uuid, approval, false)}
        />
        <Button
          size="sm"
          label={t('globals.messages.approveAndRun')}
          disabled={busy}
          onPress={() => void decide(uuid, approval, true)}
        />
      </View>
    </View>
  )
}

const THINKING_LINES = ['100%', '80%', '60%'] as const

function Thinking() {
  const styles = useStyles()
  return (
    <View
      style={styles.line}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('copilot.thinking')}
      accessibilityLiveRegion="polite"
    >
      <Face size={24} />
      <View style={styles.thoughts}>
        {THINKING_LINES.map((width) => (
          <Skeleton key={width} style={{ width, height: 10, borderRadius: 5 }} />
        ))}
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  fill: { flex: 1 },
  error: { paddingHorizontal: space(4), paddingTop: space(4) },
  persona: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space(1.5),
    maxWidth: '100%',
    paddingLeft: space(13),
    paddingRight: space(4),
    paddingBottom: space(3)
  },
  list: { gap: space(4), padding: space(4) },
  welcome: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(4),
    padding: space(8)
  },
  greeting: { gap: space(1) },
  presets: { alignSelf: 'stretch', gap: space(2) },
  preset: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: space(5),
    paddingVertical: space(2),
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.input
  },
  pressed: { backgroundColor: colors.chatHover },
  face: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundImage: `linear-gradient(135deg, ${withAlpha(colors.primary, 0.22)}, ${withAlpha(colors.success, 0.12)})`
  },
  line: { flexDirection: 'row', gap: space(2) },
  mine: { justifyContent: 'flex-end' },
  said: { flexShrink: 1, maxWidth: '85%', alignItems: 'flex-start', gap: space(1) },
  bubble: {
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderRadius: radius.lg,
    borderCurve: 'continuous'
  },
  question: { maxWidth: '85%', backgroundColor: colors.primary },
  answer: { backgroundColor: colors.muted },
  actions: { flexDirection: 'row', gap: space(1) },
  permission: {
    gap: space(3),
    padding: space(3),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card
  },
  request: { gap: space(1) },
  arguments: {
    padding: space(3),
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.muted,
    fontFamily: 'Menlo'
  },
  decision: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space(2) },
  thoughts: { flex: 1, maxWidth: '85%', gap: space(3), paddingVertical: space(2.5) },
  bar: {
    paddingHorizontal: space(3),
    paddingTop: space(3),
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  field: { alignItems: 'flex-end', backgroundColor: colors.background }
}))
