import { useRef, useState } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { oneLine } from '@/lib/text'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { ChatBar } from './ChatBar'
import { FullEditor } from './FullEditor'
import type { FieldHandle } from './MessageField'
import { SendScreen } from './SendScreen'
import { sendTemplate } from './TemplateSheet'
import { useComposer, type ComposerProps } from './useComposer'
import { WindowNotice } from './WindowNotice'
import { Working } from './Working'

/** Composer writes and sends the answer, or a private note, at the bottom of a conversation. */
export function Composer(props: ComposerProps) {
  const canReply = useCan('messages:write')
  const canNote = useCan('messages:write_private')
  if (!canReply && !canNote) return null
  return <Writer key={props.conversation.uuid} {...props} />
}

function Writer(props: ComposerProps) {
  const editor = useLayer()
  const files = useLayer()
  const [firstFile, setFirstFile] = useState<string>()
  const field = useRef<FieldHandle>(null)
  const composer = useComposer(props, {
    field,
    onLeft: () => {
      editor.close()
      files.close()
    }
  })
  const { conversation, isWhatsAppReply } = composer

  const openFiles = (first?: string) => {
    setFirstFile(first)
    files.open()
  }
  const onTemplate = () => void sendTemplate(conversation)

  return (
    <>
      {isWhatsAppReply ? (
        <WindowNotice conversation={conversation} onTemplate={onTemplate} />
      ) : null}
      {conversation.inbox_channel === 'email' ? (
        <EditorButton composer={composer} onPress={editor.open} />
      ) : (
        <ChatBar
          composer={composer}
          // Over it, the same text is being written in another field.
          field={editor.visible || files.visible ? undefined : field}
          onChoose={async (source) => {
            const first = await composer.choose(source)
            if (first) openFiles(first)
          }}
          onFiles={() => openFiles()}
          onTemplate={onTemplate}
          onExpand={editor.open}
        />
      )}
      {files.mounted ? (
        <SendScreen
          composer={composer}
          field={field}
          start={firstFile}
          visible={files.visible}
          onClose={files.close}
          onClosed={files.onClosed}
        />
      ) : null}
      {editor.mounted ? (
        <FullEditor
          composer={composer}
          field={field}
          visible={editor.visible}
          onClose={editor.close}
          onClosed={editor.onClosed}
          onTemplate={onTemplate}
        />
      ) : null}
    </>
  )
}

/** useLayer is something that opens over the conversation. It stays drawn until it has left the screen. */
function useLayer() {
  const [state, setState] = useState<'open' | 'leaving' | null>(null)
  return {
    mounted: state !== null,
    visible: state === 'open',
    open: () => setState('open'),
    close: () => setState((now) => now && 'leaving'),
    onClosed: () => setState(null)
  }
}

const HEIGHT = 44

/** EditorButton is an e-mail's composer while it is closed: what is written so far, and how many files. */
function EditorButton({
  composer,
  onPress
}: {
  composer: ReturnType<typeof useComposer>
  onPress: () => void
}) {
  const styles = useStyles()
  const { kind, content, sending, generating } = composer
  const isNote = kind === 'private_note'
  const label = isNote ? t('globals.terms.privateNote', 1) : t('globals.terms.reply', 1)
  const written = oneLine(content.text)
  const { length: files } = content.files
  const waiting = files ? t('app.composer.files', { count: files }, files) : ''
  return (
    <View style={styles.place}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[label, written, waiting].filter(Boolean).join(', ')}
        accessibilityState={{ busy: sending || generating }}
        style={({ pressed }) => [
          styles.button,
          isNote && styles.private,
          pressed && styles.pressed
        ]}
      >
        {sending ? (
          <Spinner size={16} color="mutedForeground" />
        ) : (
          <Icon name="edit-outline-rounded" size={16} color="mutedForeground" />
        )}
        <Text
          numberOfLines={1}
          color={written ? 'foreground' : 'mutedForeground'}
          style={styles.label}
        >
          {written || label}
        </Text>
        {files ? (
          <View style={styles.files}>
            <Icon name="attach-file-outline-rounded" size={16} color="mutedForeground" />
            <Text size="xs" color="mutedForeground" tabular>
              {files}
            </Text>
          </View>
        ) : null}
        {generating ? <Working radius={HEIGHT / 2} /> : null}
      </Pressable>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  place: { padding: space(2) },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: HEIGHT,
    paddingHorizontal: space(5),
    borderWidth: 1,
    borderColor: colors.input,
    borderRadius: 999
  },
  private: { backgroundColor: colors.private },
  pressed: { backgroundColor: colors.chatHover },
  label: { flex: 1 },
  files: { flexDirection: 'row', alignItems: 'center', gap: space(1) }
}))
