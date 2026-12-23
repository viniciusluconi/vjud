import { useState, type Ref } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import type { Conversation } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { WhatsAppIcon } from '@/icons/WhatsAppIcon'
import { sendableAddresses } from '@/shared/atendimento'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { Tabs } from '@/ui/controls'
import { Sheet } from '@/ui/Sheet'
import { CopyButtons, CopyRows, FormRow, RowInput, SenderRow } from '../nova/rows'
import { isBlank } from './content'
import { EmojiPanel } from './EmojiPanel'
import { FormatBar } from './FormatBar'
import { chooseSource } from './menu'
import { MessageField, type FieldHandle } from './MessageField'
import { ActionChips, FileChips, QuoteLine, ToolButton } from './Pieces'
import { invalidRecipients } from './recipients'
import { Suggestions } from './Suggestions'
import type { Composer } from './useComposer'
import { Working } from './Working'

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
  const [emoji, setEmoji] = useState(false)

  return (
    <Sheet
      visible={visible}
      onRequestClose={onClose}
      onClosed={onClosed}
      tall
      style={isNote && styles.private}
    >
      <View style={styles.head}>
        <Tabs
          fill
          items={[
            ...(canReply ? [{ value: 'reply' as const, label: t('globals.terms.reply', 1) }] : []),
            ...(canNote
              ? [{ value: 'private_note' as const, label: t('globals.terms.privateNote', 1) }]
              : [])
          ]}
          value={kind}
          onChange={composer.switchTo}
          style={styles.tabs}
        />
        <IconButton
          header
          icon="close-fullscreen-outline-rounded"
          label={t('globals.terms.collapse')}
          color="mutedForeground"
          onPress={onClose}
        />
      </View>

      {/* What the keyboard leaves may be too little for everything: the way to send stays, and the rest scrolls. */}
      <ScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {composer.recipients ? (
          <RecipientRows conversation={conversation} recipients={composer.recipients} />
        ) : null}
        {composer.quote ? (
          <View style={styles.quote}>
            <QuoteLine composer={composer} />
          </View>
        ) : null}
        <View style={styles.writing}>
          <MessageField
            fill
            autoFocus
            ref={field}
            value={content.text}
            onChangeText={composer.onChangeText}
            onSelect={composer.onSelect}
            onBlur={composer.onBlur}
            placeholder={t('globals.terms.typeMessage')}
            label={isNote ? t('globals.terms.privateNote', 1) : undefined}
            style={styles.text}
          />
          {generating ? <Working radius={radius.lg} /> : null}
        </View>
        <ActionChips writing={composer} style={styles.chips} />
        <FileChips writing={composer} style={styles.chips} />
      </ScrollView>

      <View style={styles.bottom}>
        {emoji ? <EmojiPanel onPick={composer.insert} /> : <Suggestions composer={composer} />}
        <FormatBar writing={composer} />
        <View style={styles.bar}>
          <View style={styles.tools}>
            <ToolButton
              icon="attach-file-outline-rounded"
              label={t('globals.messages.attachFile')}
              disabled={composer.choosing}
              onPress={() => void chooseSource((source) => void composer.choose(source))}
            />
            <ToolButton
              icon={emoji ? 'close-rounded' : 'mood-outline-rounded'}
              label={emoji ? t('app.composer.closeEmoji') : t('globals.messages.addEmoji')}
              onPress={() => setEmoji(!emoji)}
            />
            <ToolButton
              icon="bolt-outline-rounded"
              label={t('actions.applyMacro')}
              onPress={() => void composer.askMacro()}
            />
            {composer.isWhatsAppReply ? (
              <Pressable
                onPress={onTemplate}
                accessibilityRole="button"
                accessibilityLabel={t('globals.messages.sendTemplate')}
                style={({ pressed }) => [styles.whatsApp, pressed && styles.pressed]}
              >
                <WhatsAppIcon size={18} color="mutedForeground" />
              </Pressable>
            ) : null}
            {isNote ? null : (
              <ToolButton
                icon="auto-awesome-outline-rounded"
                label={t('replyBox.generateReply')}
                disabled={generating}
                onPress={() => void composer.generate()}
              />
            )}
          </View>
          <Button
            size="lg"
            label={t('globals.messages.send')}
            disabled={isBlank(content) || generating}
            loading={sending}
            onPress={() => void composer.send()}
            style={styles.send}
          />
        </View>
      </View>
    </Sheet>
  )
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

const useStyles = createStyles((colors) => ({
  private: { backgroundColor: colors.private },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingLeft: space(4),
    paddingRight: space(2),
    paddingBottom: space(2)
  },
  tabs: { flex: 1 },
  page: { flexGrow: 1 },
  quote: { paddingHorizontal: space(4), paddingTop: space(2) },
  writing: {
    flexGrow: 1,
    minHeight: 112,
    marginHorizontal: space(2),
    paddingHorizontal: space(2),
    paddingVertical: space(3)
  },
  text: { fontSize: 16, lineHeight: 24 },
  chips: { paddingHorizontal: space(4), paddingBottom: space(2) },
  bottom: { gap: space(2), paddingHorizontal: space(4) },
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(2)
  },
  tools: { flexDirection: 'row', gap: space(1) },
  whatsApp: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: withAlpha(colors.border, 0.7),
    borderRadius: 22
  },
  pressed: { backgroundColor: colors.chatHover },
  send: { paddingHorizontal: space(5) }
}))
