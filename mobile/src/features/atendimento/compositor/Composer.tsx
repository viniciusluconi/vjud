import { useRef, useState } from 'react'

import { useCan } from '@/session/store'
import { ChatBar } from './ChatBar'
import { EmailBar } from './EmailBar'
import type { FileSource } from './files'
import { FullEditor } from './FullEditor'
import type { FieldHandle } from './MessageField'
import { SendScreen } from './SendScreen'
import { sendTemplate } from './TemplateSheet'
import { useComposer, type ComposerProps } from './useComposer'
import { WindowNotice } from './WindowNotice'

/**
 * Composer writes and sends the answer, or a private note. It floats over the end of a conversation, with nothing
 * behind it, and whoever places it leaves its room and the iPhone's own.
 */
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
  /** Brings the files, and shows them where they are written about. */
  const chooseThen = (show: (first: string) => void) => async (source: FileSource) => {
    const first = await composer.choose(source)
    if (first) show(first)
  }

  return (
    <>
      {conversation.inbox_channel === 'email' ? (
        <EmailBar composer={composer} onOpen={editor.open} onChoose={chooseThen(editor.open)} />
      ) : (
        <ChatBar
          composer={composer}
          // Over it, the same text is being written in another field.
          field={editor.visible || files.visible ? undefined : field}
          notice={
            isWhatsAppReply ? (
              <WindowNotice conversation={conversation} onTemplate={onTemplate} />
            ) : null
          }
          onChoose={chooseThen(openFiles)}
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
