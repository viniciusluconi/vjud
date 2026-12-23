import { useState, type Ref } from 'react'
import { View } from 'react-native'

import type { Conversation } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { useEmojiKeyboard } from '@/lib/useEmojiKeyboard'
import type { IconName } from '@/icons/Icon'
import { sendableAddresses } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { type } from '@/theme/typography'
import { IconButton } from '@/ui/Button'
import { Tabs } from '@/ui/controls'
import { Sheet } from '@/ui/Sheet'
import { CopyButtons, CopyRows, FormRow, RowInput, SenderRow } from '../nova/rows'
import { isBlank } from './content'
import { Floating } from './Floating'
import { FormatBar } from './FormatBar'
import { chooseSource } from './menu'
import { MessageField, type FieldHandle } from './MessageField'
import { ActionChips, FileChips, QuoteLine, SendAction } from './Pieces'
import { invalidRecipients } from './recipients'
import { SheetPage } from './SheetPage'
import { Suggestions } from './Suggestions'
import type { Composer } from './useComposer'
import { Working } from './Working'

const KINDS = [
  { value: 'reply', label: t('globals.terms.reply', 1) },
  { value: 'private_note', label: t('globals.terms.privateNote', 1) }
] as const

interface Props {
  composer: Composer
  field: Ref<FieldHandle>
  visible: boolean
  onClose: () => void
  onClosed: () => void
  onTemplate: () => void
}

/** FullEditor writes a message with the whole screen: always for an e-mail, and in a chat when it is long. */
export function FullEditor({ composer, field, visible, onClose, onClosed, onTemplate }: Props) {
  const styles = useStyles()
  const { conversation, kind, content, canReply, canNote, generating, sending } = composer
  const isNote = kind === 'private_note'

  return (
    <Sheet
      visible={visible}
      onRequestClose={onClose}
      onClosed={onClosed}
      tall
      title={
        canReply && canNote ? (
          <Tabs fill items={KINDS} value={kind} onChange={composer.switchTo} style={styles.kinds} />
        ) : (
          KINDS.find(({ value }) => value === kind)?.label
        )
      }
      action={
        <SendAction
          disabled={isBlank(content) || generating}
          loading={sending}
          onPress={() => void composer.send()}
        />
      }
      style={isNote && styles.private}
    >
      <SheetPage bar={<Tools composer={composer} onTemplate={onTemplate} />}>
        {composer.recipients ? (
          <RecipientRows conversation={conversation} recipients={composer.recipients} />
        ) : null}
        <View style={styles.quote}>
          <QuoteLine composer={composer} />
        </View>
        <View style={styles.writing}>
          <MessageField
            autoFocus
            ref={field}
            value={content.text}
            onChangeText={composer.onChangeText}
            onSelect={composer.onSelect}
            onBlur={composer.onBlur}
            placeholder={isNote ? t('globals.terms.note', 1) : t('globals.terms.message', 1)}
            label={isNote ? t('globals.terms.privateNote', 1) : undefined}
            scrollEnabled={false}
            style={styles.text}
          />
          {generating ? <Working radius={WORKING_RADIUS} /> : null}
        </View>
        <ActionChips writing={composer} style={styles.chips} />
        <FileChips writing={composer} style={styles.chips} />
      </SheetPage>
    </Sheet>
  )
}

/** Tools is the bar over the keyboard: what goes with the text or, while part of it is chosen, how it is written. */
function Tools({ composer, onTemplate }: { composer: Composer; onTemplate: () => void }) {
  const styles = useStyles()
  const emoji = useEmojiKeyboard()
  const [formatting, setFormatting] = useState(false)
  const { kind, selection, generating } = composer
  const selecting = selection.start !== selection.end
  return (
    <>
      <Suggestions composer={composer} />
      <Floating style={[styles.tools, kind === 'private_note' && styles.private]}>
        {formatting || selecting ? (
          <FormatBar writing={composer} />
        ) : (
          <>
            <Tool
              icon="attach-file-outline-rounded"
              label={t('globals.messages.attachFile')}
              disabled={composer.choosing}
              onPress={() => void chooseSource((source) => void composer.choose(source))}
            />
            <Tool
              icon={emoji.isOpen ? 'keyboard-outline-rounded' : 'mood-outline-rounded'}
              label={emoji.isOpen ? t('app.composer.keyboard') : t('globals.messages.addEmoji')}
              onPress={() => (emoji.isOpen ? emoji.close() : void emoji.open())}
            />
            <Tool
              icon="bolt-outline-rounded"
              label={t('actions.applyMacro')}
              onPress={() => void composer.askMacro()}
            />
            {composer.isWhatsAppReply ? (
              <Tool
                icon="chat-outline-rounded"
                label={t('globals.messages.sendTemplate')}
                onPress={onTemplate}
              />
            ) : null}
            {kind === 'reply' ? (
              <Tool
                icon="auto-awesome-outline-rounded"
                label={t('replyBox.generateReply')}
                disabled={generating}
                onPress={() => void composer.generate()}
              />
            ) : null}
          </>
        )}
        {selecting ? null : (
          <Tool
            icon={formatting ? 'close-rounded' : 'text-format-rounded'}
            label={formatting ? t('app.composer.closeFormat') : t('app.composer.format')}
            onPress={() => setFormatting(!formatting)}
          />
        )}
      </Floating>
    </>
  )
}

function Tool(props: { icon: IconName; label: string; disabled?: boolean; onPress: () => void }) {
  const styles = useStyles()
  return <IconButton {...props} style={styles.tool} />
}

/** RecipientRows is who the e-mail comes from and who gets it. */
function RecipientRows({
  conversation,
  recipients: { value, set }
}: {
  conversation: Conversation
  recipients: NonNullable<Composer['recipients']>
}) {
  // What is wrong is only said once the person has finished writing it.
  const [writing, setWriting] = useState(false)
  const errors = writing ? {} : invalidRecipients(value)
  const focus = { onFocus: () => setWriting(true), onBlur: () => setWriting(false) }

  return (
    <View>
      <SenderRow
        label={t('globals.terms.from')}
        addresses={sendableAddresses(conversation.inbox_mail, conversation.inbox_aliases)}
        from={value.from}
        onChange={set}
      />
      <FormRow
        label={t('globals.terms.to')}
        error={errors.to}
        trailing={<CopyButtons copies={value} onChange={set} />}
      >
        <RowInput
          {...focus}
          label={t('globals.terms.to')}
          placeholder={t('replyBox.emailAddresess')}
          value={value.to}
          onChangeText={(to) => set({ to })}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </FormRow>
      <CopyRows {...focus} copies={value} errors={errors} onChange={set} />
    </View>
  )
}

const WORKING_RADIUS = 20

const useStyles = createStyles((colors) => ({
  private: { backgroundColor: colors.private },
  // The iPhone's own control has no width by itself.
  kinds: { width: 232, maxWidth: '100%' },
  quote: { paddingHorizontal: space(2) },
  writing: { flexGrow: 1, marginHorizontal: space(2) },
  text: {
    ...type('base'),
    flexGrow: 1,
    minHeight: 112,
    paddingHorizontal: space(2),
    paddingVertical: space(3)
  },
  chips: { paddingHorizontal: space(4), paddingBottom: space(3) },
  tool: { width: 44, height: 44 },
  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    maxWidth: '100%',
    paddingHorizontal: space(1.5)
  }
}))
