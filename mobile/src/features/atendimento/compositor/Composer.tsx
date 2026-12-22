import { useRef, useState } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { ChatBar } from './ChatBar'
import { FullEditor } from './FullEditor'
import { chooseMacro } from './MacroSheet'
import type { FieldHandle } from './MessageField'
import { SendScreen } from './SendScreen'
import { sendTemplate } from './TemplateSheet'
import { useComposer, type Composer as Writing, type ComposerProps } from './useComposer'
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
  const { conversation, kind, isWhatsAppReply } = composer

  const openFiles = (first?: string) => {
    setFirstFile(first)
    files.open()
  }
  const onTemplate = () => void sendTemplate(conversation)
  const onMacro = async () => {
    const macro = await chooseMacro(kind)
    if (macro) await composer.pickMacro(macro)
  }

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
          onMacro={() => void onMacro()}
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
          onMacro={() => void onMacro()}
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
function EditorButton({ composer, onPress }: { composer: Writing; onPress: () => void }) {
  const styles = useStyles()
  const { kind, content, sending, generating } = composer
  const isNote = kind === 'private_note'
  const label = isNote ? t('globals.terms.privateNote', 1) : t('globals.terms.reply', 1)
  const written = content.text.trim().replace(/\s+/g, ' ')
  const { length: files } = content.files
  return (
    <View style={styles.place}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[label, written].filter(Boolean).join(': ')}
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
          <View
            style={styles.files}
            accessible
            accessibilityLabel={t('app.composer.files', { count: files }, files)}
          >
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
