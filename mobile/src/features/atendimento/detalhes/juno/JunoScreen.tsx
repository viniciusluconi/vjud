import { useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { FlatList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { tellFailure } from '@/api/failure'
import type { CopilotMessage, UUID } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { useArea } from '@/ui/area'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { confirm } from '@/ui/menus'
import { Screen } from '@/ui/Screen'
import { ScrollView } from '@/ui/scroll'
import { Loading } from '@/ui/Spinner'
import { Centered, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { AskBar } from '../../compositor/AskBar'
import { Chip } from '../../conversa/Bubble'
import { ChatScrollView } from '../../conversa/ChatScrollView'
import { Wallpaper } from '../../conversa/Wallpaper'
import { ask, chatQuery, clearChat, JUNO, loadPersona, useJuno } from './chat'
import { JunoBubble, Thinking } from './JunoBubbles'
import { JunoFace } from './JunoFace'
import { JunoHeader } from './JunoHeader'

/** JunoScreen is the private chat with the AI about a conversation. */
export function JunoScreen() {
  const styles = useStyles()
  const { uuid } = useLocalSearchParams<{ uuid: UUID }>()
  const thinking = useJuno((state) => state.thinking.includes(uuid))
  const {
    data: messages,
    error,
    isError,
    refetch
  } = useScreenQuery({ ...chatQuery(uuid), enabled: !thinking })
  const [text, setText] = useState('')
  const retry = () => void refetch()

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

  return (
    <Screen
      header={
        <JunoHeader
          canErase={messages?.length ? !thinking : undefined}
          onErase={() => void erase()}
        />
      }
      footer={
        messages && (
          <AskBar
            text={text}
            onChange={setText}
            placeholder={t('copilot.placeholder')}
            busy={thinking}
            onSend={() => void send(text.trim())}
          />
        )
      }
    >
      <Wallpaper />
      {messages ? (
        <>
          {messages.length || thinking ? (
            <Chat uuid={uuid} messages={messages} thinking={thinking} />
          ) : (
            <Welcome onAsk={(question) => void send(question)} />
          )}
          {isError ? <OldNote error={error} onRetry={retry} /> : null}
        </>
      ) : isError ? (
        <Centered>
          <Card style={styles.failure}>
            <ErrorState error={error} onRetry={retry} />
          </Card>
        </Centered>
      ) : (
        <Loading />
      )}
    </Screen>
  )
}

/** The room after the last line, before the field. */
const END_SPACE = 18

/** Chat is the list of lines, from the bottom of the screen up. It goes behind the header and the field. */
function Chat({
  uuid,
  messages,
  thinking
}: {
  uuid: UUID
  messages: CopilotMessage[]
  thinking: boolean
}) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { top, bottom } = useArea()
  // What is left of the screen when the chat is short: the keyboard takes it before it pushes anything.
  const [blank, setBlank] = useState(0)
  const lines: (CopilotMessage | 'thinking')[] = thinking ? [...messages, 'thinking'] : messages
  return (
    <FlatList
      inverted
      data={lines.toReversed()}
      keyExtractor={(_, index) => String(lines.length - index)}
      renderItem={({ item }) =>
        item === 'thinking' ? (
          <Thinking />
        ) : (
          <JunoBubble message={item} uuid={uuid} busy={thinking} />
        )
      }
      renderScrollComponent={(props) => (
        <ChatScrollView {...props} offset={insets.bottom + blank} />
      )}
      // Turned over: its top is the end of the screen.
      scrollIndicatorInsets={{ top: bottom, bottom: top }}
      contentContainerStyle={[styles.chat, { paddingBottom: top }]}
      ListHeaderComponentStyle={styles.grow}
      ListHeaderComponent={
        <View style={styles.grow}>
          <View style={{ height: END_SPACE + bottom }} />
          <View
            style={styles.grow}
            onLayout={({ nativeEvent }) => setBlank(nativeEvent.layout.height)}
          />
        </View>
      }
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      accessibilityRole="list"
    />
  )
}

function Welcome({ onAsk }: { onAsk: (question: string) => void }) {
  const styles = useStyles()
  return (
    <ScrollView
      alwaysBounceVertical={false}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      contentContainerStyle={styles.welcome}
    >
      <JunoFace size={80} />
      <Text size="xl" weight="bold" align="center">
        {JUNO}
      </Text>
      <Chip>
        <Text color="mutedForeground" align="center">
          {t('copilot.emptyState', { name: JUNO })}
        </Text>
      </Chip>
      <View style={styles.presets}>
        {[t('copilot.preset.summarize'), t('copilot.preset.nextStep')].map((question) => (
          <Button
            key={question}
            variant="outline"
            label={question}
            onPress={() => onAsk(question)}
          />
        ))}
      </View>
    </ScrollView>
  )
}

/** OldNote says, over what was already read, that it could not be read again. */
function OldNote({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const styles = useStyles()
  const { top } = useArea()
  return (
    <View style={[styles.old, { top: top + space(2) }]}>
      <ErrorNote error={error} onRetry={onRetry} />
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  grow: { flexGrow: 1 },
  chat: { flexGrow: 1, paddingHorizontal: space(4) },
  welcome: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(3),
    padding: space(8)
  },
  presets: { alignSelf: 'stretch', gap: space(2.5), marginTop: space(3) },
  failure: { marginHorizontal: space(4) },
  // The chat would be seen through the notice.
  old: {
    position: 'absolute',
    left: space(4),
    right: space(4),
    borderRadius: 20,
    borderCurve: 'continuous',
    backgroundColor: colors.card
  }
}))
