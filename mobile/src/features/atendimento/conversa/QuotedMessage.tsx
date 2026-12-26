import { Image } from 'expo-image'
import { View, type StyleProp, type ViewStyle } from 'react-native'

import type { Conversation, Message, ReplyRef } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { personColor } from '@/lib/avatar'
import { fullName } from '@/lib/text'
import { useAgent } from '@/session/store'
import { isPicture } from '@/shared/atendimento'
import { createStyles, space, useTheme, withAlpha } from '@/theme'
import { fonts } from '@/theme/typography'
import { Text } from '@/ui/Text'
import { listedFiles, pictureSource, thumbnailPath } from './attachments'
import { bubble } from './Bubble'
import { officeName } from './messageActions'
import { Touch } from './Touch'
import { Runs } from './WhatsAppText'
import { readInline } from './whatsappFormat'

type Media = NonNullable<ReplyRef['media']>

const MEDIA: Record<Media, { icon: IconName; label: string }> = {
  image: { icon: 'photo-camera-outline-rounded', label: t('conversation.media.image') },
  video: { icon: 'smart-display-outline-rounded', label: t('conversation.media.video') },
  audio: { icon: 'mic-outline-rounded', label: t('conversation.media.audio') },
  sticker: { icon: 'sticker-outline-rounded', label: t('conversation.media.sticker') },
  document: { icon: 'description-outline-rounded', label: t('conversation.media.document') }
}

interface Props {
  quote: ReplyRef
  /** Whose conversation it is: a quote of the contact has their current name. */
  conversation: { contact: Pick<Conversation['contact'], 'first_name' | 'last_name'> }
  /** The message itself, when it is known, for its picture. */
  original?: Message
  /** Over the composer's field it has two lines. */
  compact?: boolean
  onPress?: () => void
  style?: StyleProp<ViewStyle>
}

/** QuotedMessage is the message another one answers: a bar in its author's colour, their name and three lines. */
export function QuotedMessage({ quote, conversation, original, compact, onPress, style }: Props) {
  const styles = useStyles()
  const { colors, sent } = useTheme()
  const me = useAgent()?.id
  const ofOffice = quote.from === 'agent'
  const name = ofOffice
    ? officeName({ id: quote.user_id, name: quote.author }, me)
    : quote.from
      ? fullName(conversation.contact) || quote.author || ''
      : ''
  const gone = quote.missing || quote.deleted
  const media = gone || !quote.media ? undefined : MEDIA[quote.media]
  const text = gone
    ? t(quote.missing ? 'conversation.reply.missing' : 'conversation.message.deleted')
    : quote.text || quote.file_name || media?.label || t('conversation.whatsapp.unsupportedPreview')
  const formatted = !gone && quote.text
  const own = ofOffice && me !== undefined && quote.user_id === me
  const color = sent ? 'foreground' : personColor(name, own)
  const picture =
    quote.media === 'image' || quote.media === 'sticker'
      ? listedFiles(original?.attachments).find(isPicture)
      : undefined

  return (
    <Touch
      onPress={onPress}
      accessibilityLabel={[name, text].filter(Boolean).join(': ')}
      style={[styles.quote, style]}
      pressedStyle={styles.pressed}
    >
      <View style={[styles.bar, { backgroundColor: colors[color] }]} />
      <View style={styles.body}>
        {name ? (
          <Text weight="semibold" color={color} numberOfLines={1}>
            {name}
          </Text>
        ) : null}
        <View style={styles.line}>
          {media ? (
            <Icon name={media.icon} size={15} color="mutedForeground" style={styles.icon} />
          ) : null}
          <Text numberOfLines={compact ? 2 : 3} style={[styles.text, gone && styles.missing]}>
            {formatted ? <Runs plainLinks runs={readInline(text)} /> : text}
          </Text>
        </View>
      </View>
      {picture ? (
        <Image
          source={pictureSource(thumbnailPath(picture))}
          style={styles.picture}
          contentFit="cover"
          cachePolicy="memory"
        />
      ) : null}
    </Touch>
  )
}

const useStyles = createStyles((colors) => ({
  quote: {
    flexDirection: 'row',
    overflow: 'hidden',
    minHeight: 52,
    borderRadius: bubble.cardRadius,
    backgroundColor: colors.chatQuote
  },
  pressed: { opacity: 0.7 },
  bar: { width: 4 },
  body: {
    flexShrink: 1,
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 6,
    paddingRight: space(3),
    paddingLeft: 10
  },
  line: { flexDirection: 'row', gap: space(1) },
  icon: { flexShrink: 0, marginTop: 1 },
  text: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 18,
    color: withAlpha(colors.foreground, 0.8)
  },
  missing: fonts.italic,
  picture: { width: 58, alignSelf: 'stretch' }
}))
