import { useState, type Ref } from 'react'
import { Pressable, View } from 'react-native'

import type { Conversation } from '@/api/types/atendimento'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { WhatsAppIcon } from '@/icons/WhatsAppIcon'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { Tabs } from '@/ui/controls'
import { pickOne } from '@/ui/menus'
import { Sheet } from '@/ui/Sheet'
import { FormRow, RowInput, RowSelect } from '../nova/rows'
import { isBlank } from './drafts'
import { EmojiPanel } from './EmojiPanel'
import { FormatBar } from './FormatBar'
import { chooseSource } from './menu'
import { MessageField, type FieldHandle } from './MessageField'
import { ActionChips, FileChips, QuoteLine } from './Pieces'
import { invalidRecipients, sendersOf } from './recipients'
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
  onMacro: () => void
}

/** FullEditor writes a message with the whole screen: always for an e-mail, and in a chat when it is long. */
export function FullEditor({
  composer,
  field,
  visible,
  onClose,
  onClosed,
  onTemplate,
  onMacro
}: Props) {
  const styles = useStyles()
  const { conversation, kind, content, canReply, canNote, generating, sending } = composer
  const isNote = kind === 'private_note'
  const [emoji, setEmoji] = useState(false)

  const tool = (icon: IconName, label: string, onPress: () => void, disabled = false) => (
    <IconButton
      size="icon-sm"
      variant="outline"
      icon={icon}
      label={label}
      color="mutedForeground"
      disabled={disabled}
      onPress={onPress}
      style={styles.tool}
    />
  )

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

      <View style={styles.bottom}>
        {emoji ? <EmojiPanel onPick={composer.insert} /> : <Suggestions composer={composer} />}
        <ActionChips composer={composer} />
        <FileChips composer={composer} />
        <FormatBar composer={composer} />
        <View style={styles.bar}>
          <View style={styles.tools}>
            {tool(
              'attach-file-outline-rounded',
              t('globals.messages.attachFile'),
              () => void chooseSource((source) => void composer.choose(source)),
              composer.choosing
            )}
            {tool(
              emoji ? 'close-rounded' : 'mood-outline-rounded',
              t('globals.messages.addEmoji'),
              () => setEmoji(!emoji)
            )}
            {tool('bolt-outline-rounded', t('actions.applyMacro'), onMacro)}
            {composer.isWhatsAppReply ? (
              <Pressable
                onPress={onTemplate}
                accessibilityRole="button"
                accessibilityLabel={t('globals.messages.sendTemplate')}
                style={({ pressed }) => [styles.tool, styles.whatsApp, pressed && styles.pressed]}
              >
                <WhatsAppIcon size={18} color="mutedForeground" />
              </Pressable>
            ) : null}
            {isNote
              ? null
              : tool(
                  'auto-awesome-outline-rounded',
                  t('replyBox.generateReply'),
                  () => void composer.generate(),
                  generating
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
  const styles = useStyles()
  const senders = sendersOf(conversation)
  const [opened, setOpened] = useState({ cc: false, bcc: false })
  // What is wrong is only said once the person has finished writing it.
  const [writing, setWriting] = useState(false)
  const errors = writing ? {} : invalidRecipients(value)
  const shows = { cc: opened.cc || value.cc !== '', bcc: opened.bcc || value.bcc !== '' }

  const field = (name: 'to' | 'cc' | 'bcc', label: string) => (
    <RowInput
      label={label}
      value={value[name]}
      onChangeText={(text) => set({ [name]: text })}
      onFocus={() => setWriting(true)}
      onBlur={() => setWriting(false)}
      autoFocus={name !== 'to' && opened[name]}
      placeholder={t('replyBox.emailAddresess')}
      keyboardType="email-address"
      autoCapitalize="none"
      autoCorrect={false}
    />
  )
  const copies = (name: 'cc' | 'bcc', label: string, remove: string) =>
    shows[name] ? (
      <FormRow
        label={label}
        error={errors[name]}
        trailing={
          <IconButton
            size="icon-sm"
            icon="close-rounded"
            label={remove}
            color="mutedForeground"
            onPress={() => {
              set({ [name]: '' })
              setOpened((before) => ({ ...before, [name]: false }))
            }}
          />
        }
      >
        {field(name, label)}
      </FormRow>
    ) : null
  const open = (name: 'cc' | 'bcc', label: string) =>
    shows[name] ? null : (
      <Button
        size="sm"
        variant="ghost"
        label={label}
        onPress={() => setOpened((before) => ({ ...before, [name]: true }))}
        style={styles.copy}
      />
    )

  return (
    <View>
      {senders.length > 1 ? (
        <FormRow label={t('globals.terms.from')}>
          <RowSelect
            label={t('globals.terms.from')}
            value={value.from}
            placeholder=""
            onPress={async () => {
              const from = await pickOne({
                title: t('globals.terms.from'),
                options: senders.map((address) => ({ value: address, label: address })),
                selected: value.from
              })
              if (from) set({ from })
            }}
          />
        </FormRow>
      ) : null}
      <FormRow
        label={t('globals.terms.to')}
        error={errors.to}
        trailing={
          <>
            {open('cc', t('replyBox.cc'))}
            {open('bcc', t('replyBox.bcc'))}
          </>
        }
      >
        {field('to', t('globals.terms.to'))}
      </FormRow>
      {copies('cc', t('replyBox.cc'), t('replyBox.removeCC'))}
      {copies('bcc', t('replyBox.bcc'), t('replyBox.removeBCC'))}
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
  quote: { paddingHorizontal: space(4), paddingTop: space(2) },
  copy: { paddingHorizontal: space(2) },
  writing: {
    flex: 1,
    minHeight: 88,
    marginHorizontal: space(2),
    paddingHorizontal: space(2),
    paddingVertical: space(3)
  },
  text: { fontSize: 16, lineHeight: 24 },
  bottom: { gap: space(2), paddingHorizontal: space(4) },
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(2)
  },
  tools: { flexDirection: 'row', gap: space(1) },
  tool: { width: 44, height: 44, borderColor: withAlpha(colors.border, 0.7) },
  whatsApp: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 22 },
  pressed: { backgroundColor: colors.chatHover },
  send: { paddingHorizontal: space(5) }
}))
