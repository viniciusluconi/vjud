import { Image } from 'expo-image'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'

import type { Conversation, Message, ReplyRef } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { useAgent } from '@/session/store'
import { bubble, createStyles, space, type ColorName } from '@/theme'
import { fonts } from '@/theme/typography'
import { Text } from '@/ui/Text'
import { isPicture, listedFiles, pictureSource, thumbnailPath } from './attachments'
import { officeName } from './messageActions'
import { Runs } from './WhatsAppText'
import { readInline } from './whatsappText'

type Media = NonNullable<ReplyRef['media']>

const MEDIA: Record<Media, { icon: IconName; label: string }> = {
  image: { icon: 'photo-camera-outline-rounded', label: t('conversation.media.image') },
  video: { icon: 'videocam-outline-rounded', label: t('conversation.media.video') },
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
  const me = useAgent()?.id
  const ofOffice = quote.from === 'agent'
  const name = ofOffice
    ? officeName({ id: quote.user_id, name: quote.author }, me)
    : quote.from
      ? fullName(conversation.contact) || quote.author || ''
      : ''
  const media = quote.missing || !quote.media ? undefined : MEDIA[quote.media]
  const text = quote.missing
    ? t('conversation.reply.missing')
    : quote.text || quote.file_name || media?.label || ''
  const formatted = !quote.missing && quote.text
  const color: ColorName = ofOffice ? 'primary' : 'success'
  const picture =
    quote.media === 'image' || quote.media === 'sticker'
      ? listedFiles(original?.attachments).find(isPicture)
      : undefined

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[name, text].filter(Boolean).join(': ')}
      style={({ pressed }) => [styles.quote, pressed && styles.pressed, style]}
    >
      <View style={[styles.bar, ofOffice ? styles.barOffice : styles.barContact]} />
      <View style={[styles.body, compact && styles.compact]}>
        {name ? (
          <Text weight="medium" color={color} numberOfLines={1} style={styles.name}>
            {name}
          </Text>
        ) : null}
        <View style={styles.line}>
          {media ? (
            <Icon name={media.icon} size={16} color="mutedForeground" style={styles.icon} />
          ) : null}
          <Text
            color="mutedForeground"
            numberOfLines={compact ? 2 : 3}
            style={[styles.text, quote.missing && styles.missing]}
          >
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
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  quote: {
    flexDirection: 'row',
    overflow: 'hidden',
    borderRadius: bubble.radius,
    backgroundColor: colors.chatQuote
  },
  pressed: { opacity: 0.7 },
  bar: { width: 4 },
  barOffice: { backgroundColor: colors.primary },
  barContact: { backgroundColor: colors.success },
  body: {
    flexShrink: 1,
    flexGrow: 1,
    justifyContent: 'center',
    paddingTop: space(1),
    paddingRight: space(3),
    paddingBottom: space(2),
    paddingLeft: space(2)
  },
  compact: { minHeight: 52 },
  name: { fontSize: 12.8, lineHeight: 22 },
  line: { flexDirection: 'row', gap: space(1) },
  icon: { marginTop: 2 },
  text: { flexShrink: 1, fontSize: 13.2, lineHeight: 20 },
  missing: { fontFamily: fonts.italic },
  picture: { width: 54, alignSelf: 'stretch', maxHeight: 94 }
}))
