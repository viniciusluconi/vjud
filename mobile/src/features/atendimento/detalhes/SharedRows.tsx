import { router } from 'expo-router'
import type { ComponentProps, ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import type { SharedFile, SharedLink } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { shortDay } from '@/lib/dates'
import { openLink } from '@/navigation/links'
import { routes } from '@/navigation/routes'
import { linkHost } from '@/shared/atendimento'
import { createStyles, greyFill, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Mark } from '@/ui/controls'
import { Text } from '@/ui/Text'
import { documentDetails } from '../conversa/attachments'
import { DocumentIcon } from '../conversa/DocumentCard'
import { Runs } from '../conversa/WhatsAppText'
import { readInline } from '../conversa/whatsappFormat'
import { senderOf } from './openShared'

/** SharedDocument is a file of the list. A PDF does not show its first page here: each one would come whole. */
export const SharedDocument = ({
  file,
  conversation,
  onPress
}: {
  file: SharedFile
  conversation: string
  onPress: () => void
}) => (
  <SharedRow
    item={file}
    conversation={conversation}
    leading={<DocumentIcon name={file.attachment.name} />}
    title={file.attachment.name}
    detail={documentDetails(file.attachment)}
    onPress={onPress}
  />
)

export function SharedLinkRow({ link, conversation }: { link: SharedLink; conversation: string }) {
  const styles = useStyles()
  const { url, text } = link
  return (
    <SharedRow
      item={link}
      conversation={conversation}
      leading={
        <View style={styles.link}>
          <Icon name="link-outline-rounded" size={20} color="mutedForeground" />
        </View>
      }
      title={linkHost(url)}
      detail={url}
      said={text !== url ? text : ''}
      onPress={() => void openLink(url)}
    >
      {text && text !== url ? (
        <Text numberOfLines={3}>
          <Runs runs={readInline(text)} />
        </Text>
      ) : null}
    </SharedRow>
  )
}

/** SharedRow is a document or a link with who sent it, when, and the way to its message. */
const SharedRow = ({
  item,
  conversation,
  ...row
}: Omit<ComponentProps<typeof FileRow>, 'sent' | 'onShow'> & {
  item: SharedFile | SharedLink
  conversation: string
}) => (
  <FileRow
    {...row}
    sent={`${senderOf(item)} • ${shortDay(item.created_at)}`}
    onShow={() => router.dismissTo(routes.conversation(conversation, item.message_uuid))}
  />
)

/** FileRow is something that was sent, with the way to the message it came in. */
export function FileRow({
  leading,
  title,
  detail,
  said,
  sent,
  selected,
  onPress,
  onLongPress,
  onShow,
  children
}: {
  leading: ReactNode
  title: string
  detail: string
  /** What was written with it, which `children` draws. */
  said?: string
  /** Who sent it, and when. */
  sent: string
  /** While several are being chosen: whether this one is. */
  selected?: boolean
  onPress: () => void
  onLongPress?: () => void
  onShow: () => void
  children?: ReactNode
}) {
  const styles = useStyles()
  const selecting = selected !== undefined
  return (
    <View>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: selected } : undefined}
        accessibilityLabel={[title, detail, said, sent].filter(Boolean).join(', ')}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <View style={styles.leading}>{leading}</View>
        <View style={styles.texts}>
          <Text size="base" numberOfLines={2}>
            {title}
          </Text>
          <Text size="xs" color="mutedForeground" numberOfLines={1}>
            {detail}
          </Text>
          {children}
          <Text size="xs" color="mutedForeground" numberOfLines={1}>
            {sent}
          </Text>
        </View>
      </Pressable>
      <View style={styles.button} pointerEvents={selecting ? 'none' : 'box-none'}>
        {selecting ? (
          <Mark checked={selected} />
        ) : (
          <IconButton
            icon="chat-bubble-outline-rounded"
            size="icon-sm"
            color="mutedForeground"
            label={t('conversation.document.goToMessage')}
            onPress={onShow}
          />
        )}
      </View>
    </View>
  )
}

const LEADING = 44
/** The room of the button at the end. */
const BUTTON = 44

const useStyles = createStyles((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space(3),
    minHeight: 64,
    paddingLeft: space(4),
    paddingRight: BUTTON + space(3),
    paddingVertical: space(2.5)
  },
  pressed: { backgroundColor: greyFill(colors) },
  leading: { width: LEADING, minHeight: LEADING, alignItems: 'center', justifyContent: 'center' },
  link: {
    width: LEADING,
    height: LEADING,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  },
  texts: { flex: 1, minWidth: 0, gap: 1 },
  button: {
    position: 'absolute',
    top: 0,
    right: space(2),
    bottom: 0,
    width: BUTTON,
    alignItems: 'center',
    justifyContent: 'center'
  }
}))
