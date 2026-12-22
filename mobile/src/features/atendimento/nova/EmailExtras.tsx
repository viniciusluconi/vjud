import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { queryClient } from '@/api/queries'
import type { MacroCompact } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { IconButton } from '@/ui/Button'
import { confirm, showMenu } from '@/ui/menus'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { chooseFiles, type FileSource } from '../compositor/files'
import { describeAction, macroTextQuery } from '../compositor/macros'
import { fromHtml } from '../compositor/text'
import { fileSize } from '../conversa/attachments'
import { attach, detach, sendFile } from './attachments'
import { editEmail, useNewConversation, type DraftFile, type EmailDraft } from './draft'
import { chooseStartingMacro } from './MacroSheet'

// What goes along with the text of an e-mail: files, and what a macro does to the conversation.

async function take(source: FileSource) {
  try {
    await attach(await chooseFiles(source, false))
  } catch (error) {
    toast.error(error)
  }
}

const chooseAttachments = () =>
  showMenu({
    title: t('globals.messages.attachFile'),
    items: [
      {
        label: t('conversation.attach.document'),
        icon: 'description-outline-rounded',
        onPress: () => void take('document')
      },
      {
        label: t('conversation.attach.media'),
        icon: 'photo-library-outline-rounded',
        onPress: () => void take('media')
      }
    ]
  })

async function chooseMacro() {
  const macro = await chooseStartingMacro()
  if (macro) await stageMacro(macro).catch(toast.error)
}

/** stageMacro brings the macro's message, and keeps its actions for when the conversation exists. */
async function stageMacro({ id, actions, has_message_content: hasText }: MacroCompact) {
  const macro = { id, actions }
  if (!hasText) return editEmail({ macro })
  const html = await queryClient.fetchQuery(macroTextQuery(id))
  const written = useNewConversation.getState().email.text.trim()
  const replace =
    !written ||
    (await confirm({
      title: t('app.newConversation.replaceTitle'),
      description: t('app.newConversation.replaceDescription'),
      action: t('app.newConversation.replace')
    }))
  if (!replace) return
  const { text, tokens } = fromHtml(html, { rich: true })
  editEmail({ macro, text, tokens, source: { html, text } })
}

/** EmailTools are the buttons at the start of the bar. */
export function EmailTools() {
  const styles = useStyles()
  const tool = (icon: IconName, label: string, onPress: () => void) => (
    <IconButton
      size="icon-sm"
      variant="outline"
      icon={icon}
      label={label}
      color="mutedForeground"
      onPress={onPress}
      style={styles.tool}
    />
  )
  return (
    <>
      {tool('attach-file-outline-rounded', t('globals.messages.attachFile'), () => {
        void chooseAttachments()
      })}
      {tool('bolt-outline-rounded', t('actions.applyMacro'), () => {
        void chooseMacro()
      })}
    </>
  )
}

/** EmailExtras lists the files and the macro's actions, each with a way to take it out. */
export function EmailExtras({ files, macro }: Pick<EmailDraft, 'files' | 'macro'>) {
  const styles = useStyles()
  if (!files.length && !macro?.actions.length) return null
  return (
    <View style={styles.chips}>
      {macro?.actions.map((action) => {
        const { icon, value, text } = describeAction(action)
        return (
          <ExtraChip
            key={action.type}
            icon={<Icon name={icon} size={16} color="mutedForeground" />}
            text={value}
            label={text}
            remove={t('globals.messages.removeAction')}
            onRemove={() =>
              editEmail({
                macro: { ...macro, actions: macro.actions.filter((item) => item !== action) }
              })
            }
          />
        )
      })}
      {files.map((file) => (
        <FileChip key={file.key} file={file} />
      ))}
    </View>
  )
}

function FileChip({ file: { key, name, size, id, failed } }: { file: DraftFile }) {
  const chip = (
    <ExtraChip
      icon={
        failed ? (
          <Icon name="error-outline-rounded" size={16} color="destructive" />
        ) : id === undefined ? (
          <Spinner size={16} color="mutedForeground" />
        ) : (
          <Icon name="attach-file-outline-rounded" size={16} />
        )
      }
      text={name}
      detail={failed ? t('viajud.action.tryAgain') : fileSize(size)}
      label={name}
      remove={t('globals.messages.removeAttachment')}
      onRemove={() => detach(key)}
    />
  )
  if (!failed) return chip
  return (
    <Pressable
      onPress={() => void sendFile(key)}
      accessibilityRole="button"
      accessibilityLabel={`${t('viajud.action.tryAgain')} ${name}`}
    >
      {chip}
    </Pressable>
  )
}

function ExtraChip({
  icon,
  text,
  detail,
  label,
  remove,
  onRemove
}: {
  icon: ReactNode
  text: string
  detail?: string
  label: string
  remove: string
  onRemove: () => void
}) {
  const styles = useStyles()
  return (
    <View style={styles.chip}>
      {icon}
      <Text weight="medium" numberOfLines={1} ellipsizeMode="middle" style={styles.chipText}>
        {text}
      </Text>
      {detail ? (
        <Text size="xs" color="mutedForeground">
          {detail}
        </Text>
      ) : null}
      <IconButton
        size="icon-xs"
        icon="close-rounded"
        label={`${remove}: ${label}`}
        color="mutedForeground"
        onPress={onRemove}
      />
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  tool: { width: 44, height: 44, borderColor: withAlpha(colors.border, 0.7) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), paddingHorizontal: space(4) },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    maxWidth: '100%',
    minHeight: 32,
    paddingLeft: space(2),
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background
  },
  chipText: { flexShrink: 1, maxWidth: 192 }
}))
