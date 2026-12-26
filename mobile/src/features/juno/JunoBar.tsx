import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import type { UploadFile } from '@/api/multipart'
import type { Media } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { toast } from '@/ui/toast'
import { isBlank } from '../atendimento/compositor/content'
import {
  chooseFiles,
  filesArrive,
  stageFiles,
  type FileSource
} from '../atendimento/compositor/files'
import type { FieldHandle } from '../atendimento/compositor/MessageField'
import { FileChips } from '../atendimento/compositor/Pieces'
import { Round } from '../atendimento/compositor/Round'
import { fileItems } from '../atendimento/compositor/Tray'
import { uploadFile } from '../atendimento/compositor/upload'
import { WritingBar } from '../atendimento/compositor/WritingBar'
import { ask, stop } from './chat'
import { discardDraft, junoPlace, setReplyTo, useDraft } from './draft'
import { JunoQuote } from './JunoQuote'
import { Suggestions } from './Suggestions'

/** The server takes no more in one message. */
const MAX_FILES = 10

interface Props {
  /** Nothing was said yet. */
  empty: boolean
  /** Juno still owes an answer. */
  working: boolean
  /** Goes to the message being answered. */
  onShow: (uuid: string) => void
  onSent: () => void
}

/** JunoBar is where the person asks Juno: with words, files or their voice. */
export function JunoBar({ empty, working, onShow, onSent }: Props) {
  const styles = useStyles()
  const field = useRef<FieldHandle>(null)
  const { content, replyTo } = useDraft()
  const [sending, setSending] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [stopping, setStopping] = useState(false)

  const answering = replyTo?.uuid
  useEffect(() => {
    if (answering) field.current?.focus()
  }, [answering])

  const choose = async (source: FileSource) => {
    setChoosing(true)
    try {
      const chosen = await chooseFiles(source, false)
      const room = MAX_FILES - junoPlace.read().files.length
      if (chosen.length > room) toast.error(t('juno.error.tooManyFiles', { max: MAX_FILES }))
      await stageFiles(junoPlace, chosen.slice(0, Math.max(0, room)), false)
    } catch (error) {
      toast.error(error)
    } finally {
      setChoosing(false)
    }
  }

  const send = async () => {
    haptics.light()
    setSending(true)
    try {
      // The one that did not get there says so by itself.
      if (!(await filesArrive(junoPlace))) return
      const { text, files } = junoPlace.read()
      await ask({
        content: text.trim(),
        files: files.flatMap(({ media }) => media ?? []),
        replyTo: answering
      })
      discardDraft()
      onSent()
    } catch (error) {
      toast.error(error)
    } finally {
      setSending(false)
    }
  }

  /** The recording that went up. Sent again after a lost answer it is the same one, which Juno may already have. */
  const spoken = useRef<{ uri: string; media: Media } | null>(null)
  const sendVoice = async (file: UploadFile) => {
    if (spoken.current?.uri !== file.uri) {
      const media = await uploadFile(file, { linkedModel: junoPlace.linkedModel })
      spoken.current = { uri: file.uri, media }
    }
    await ask({ content: '', files: [spoken.current.media], replyTo: answering, voice: true })
    spoken.current = null
    setReplyTo(null)
    onSent()
  }

  const suggest = async (question: string) => {
    haptics.light()
    setSending(true)
    try {
      await ask({ content: question, files: [] })
      onSent()
    } catch (error) {
      toast.error(error)
    } finally {
      setSending(false)
    }
  }

  const interrupt = async () => {
    setStopping(true)
    try {
      await stop()
    } catch (error) {
      toast.error(error)
    } finally {
      setStopping(false)
    }
  }

  return (
    <WritingBar
      field={field}
      value={content.text}
      // Not turned off while it sends: that would take the keyboard away.
      onChangeText={(text) => {
        if (!sending) junoPlace.change((before) => ({ ...before, text }))
      }}
      onSelect={ignore}
      // Short, to fit beside what is in the field.
      placeholder={t('juno.ask')}
      label={t('globals.terms.typeMessage')}
      over={(recording) =>
        empty && !recording && !sending ? (
          <Suggestions onAsk={(question) => void suggest(question)} />
        ) : null
      }
      quote={
        replyTo ? (
          <View style={styles.quote}>
            <JunoQuote
              compact
              quote={replyTo}
              onPress={() => onShow(replyTo.uuid)}
              style={styles.quoted}
            />
            <IconButton
              icon="cancel-outline-rounded"
              label={t('conversation.reply.cancel')}
              color="mutedForeground"
              onPress={() => setReplyTo(null)}
            />
          </View>
        ) : null
      }
      attached={<FileChips writing={{ place: junoPlace, content }} style={styles.files} />}
      tray={fileItems((source) => void choose(source))}
      onChoose={(source) => void choose(source)}
      choosing={choosing}
      blank={isBlank(content)}
      sending={sending}
      onSend={() => void send()}
      onVoice={sendVoice}
      instead={
        working ? (
          <Round
            main
            alone
            icon="stop-rounded"
            label={t('juno.stop')}
            loading={stopping}
            onPress={() => void interrupt()}
          />
        ) : undefined
      }
    />
  )
}

const ignore = () => undefined

const useStyles = createStyles(() => ({
  // Its corners follow the field's, which is 6 around it.
  quote: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: space(1.5),
    paddingLeft: space(1.5)
  },
  quoted: { flex: 1, borderRadius: 14, borderCurve: 'continuous' },
  files: { paddingTop: space(2), paddingHorizontal: space(2) }
}))
