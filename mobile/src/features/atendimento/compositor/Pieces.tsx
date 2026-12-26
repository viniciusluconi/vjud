import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { formatFileSize } from '@/shared/atendimento'
import { createStyles, greyFill, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { IconButton } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { QuotedMessage } from '../conversa/QuotedMessage'
import type { Content, FilePlace } from './content'
import { removeFile, sendAhead } from './files'
import { describeAction } from './macros'
import type { Composer } from './useComposer'
import type { Writing } from './useWriting'

// What goes with the text of a message, shown near the field.

/** SendAction is what sends, beside the title of a sheet. */
export const SendAction = ({
  disabled,
  loading,
  onPress
}: {
  disabled: boolean
  loading: boolean
  onPress: () => void
}) => (
  <IconButton
    header
    icon="send-rounded"
    variant={disabled && !loading ? 'secondary' : 'default'}
    label={t('globals.messages.send')}
    disabled={disabled}
    loading={loading}
    onPress={onPress}
  />
)

/** NoteLabel says that what is written is only for the team, and goes back to the answer. */
export function NoteLabel({ composer, busy }: { composer: Composer; busy?: boolean }) {
  const styles = useStyles()
  return (
    <View style={styles.note}>
      <Icon name="lock-rounded" size={14} color="warningText" />
      <Text size="xs" weight="semibold">
        {t('globals.terms.privateNote', 1)}
      </Text>
      {/* What is being recorded for the team does not become an answer. */}
      {composer.canReply && !busy ? (
        <Pressable
          onPress={() => composer.switchTo('reply')}
          hitSlop={{ top: 9, bottom: 9, left: 6, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel={t('globals.terms.reply', 1)}
          style={({ pressed }) => [styles.leave, pressed && styles.pressed]}
        >
          <Icon name="close-rounded" size={14} color="mutedForeground" />
        </Pressable>
      ) : null}
    </View>
  )
}

/** QuoteLine is the message being answered, with a button to give up on it. */
export function QuoteLine({ composer }: { composer: Composer }) {
  const styles = useStyles()
  const { quote, original, conversation, cancelQuote } = composer
  if (!quote) return null
  return (
    <View style={styles.quote}>
      <QuotedMessage
        compact
        quote={quote}
        original={original}
        conversation={conversation}
        style={styles.quoted}
      />
      <IconButton
        icon="cancel-outline-rounded"
        label={t('conversation.reply.cancel')}
        color="mutedForeground"
        onPress={cancelQuote}
      />
    </View>
  )
}

/** WaitingFiles is how many files wait in the bar, such as the ones of a draft. A touch shows them. */
export function WaitingFiles({ count, onPress }: { count: number; onPress: () => void }) {
  const styles = useStyles()
  if (!count) return null
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint={t('conversation.media.sendPreview')}
      style={({ pressed }) => [styles.files, pressed && styles.pressed]}
    >
      <Icon name="attach-file-rounded" size={18} color="mutedForeground" />
      <Text weight="medium" style={styles.count}>
        {t('app.composer.files', { count }, count)}
      </Text>
      <Icon name="chevron-right-rounded" size={14} color="mutedForeground" />
    </Pressable>
  )
}

interface ChipsProps {
  writing: Writing
  style?: StyleProp<ViewStyle>
}

/** ActionChips are what a macro will do to the conversation once the message goes. */
export function ActionChips({ writing, style }: ChipsProps) {
  const styles = useStyles()
  const actions = writing.content.macro?.actions ?? []
  if (!actions.length) return null
  return (
    <View style={[styles.chips, style]}>
      {actions.map((action) => {
        const { icon, value, text } = describeAction(action)
        return (
          <Chip
            key={action.type}
            icon={icon}
            label={value}
            accessibilityLabel={text}
            removeLabel={`${t('globals.messages.removeAction')}: ${text}`}
            onRemove={() => writing.removeAction(action.type)}
          />
        )
      })}
    </View>
  )
}

/** FileChips lists the files of what is written. One that did not get there is sent again at a touch. */
export function FileChips({
  writing,
  style
}: {
  writing: { place: FilePlace; content: Content }
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  const { place, content } = writing
  if (!content.files.length) return null
  return (
    <View style={[styles.chips, style]}>
      {content.files.map(({ key, name, size, media, failed }) => (
        <Chip
          key={key}
          icon={failed ? 'error-outline-rounded' : 'attach-file-rounded'}
          busy={!media && !failed}
          failed={failed}
          label={name}
          detail={failed ? t('globals.terms.tryAgain') : formatFileSize(size, 'pt-BR')}
          onPress={failed ? () => void sendAhead(place, key) : undefined}
          removeLabel={`${t('globals.messages.removeAttachment')}: ${name}`}
          onRemove={() => removeFile(place, key)}
        />
      ))}
    </View>
  )
}

function Chip({
  icon,
  busy,
  failed,
  label,
  detail,
  accessibilityLabel = [label, detail].filter(Boolean).join(', '),
  onPress,
  removeLabel,
  onRemove
}: {
  icon: IconName
  busy?: boolean
  failed?: boolean
  label: string
  detail?: string
  accessibilityLabel?: string
  onPress?: () => void
  removeLabel: string
  onRemove: () => void
}) {
  const styles = useStyles()
  return (
    <View style={styles.chip}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        hitSlop={6}
        accessibilityRole={onPress ? 'button' : 'text'}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ busy }}
        style={styles.chipText}
      >
        {busy ? (
          <Spinner size={16} color="mutedForeground" />
        ) : (
          <Icon name={icon} size={16} color={failed ? 'destructive' : 'mutedForeground'} />
        )}
        <Text weight="medium" numberOfLines={1} style={styles.shrink}>
          {label}
        </Text>
        {detail ? (
          <Text size="xs" color={failed ? 'destructive' : 'mutedForeground'} style={styles.detail}>
            {detail}
          </Text>
        ) : null}
      </Pressable>
      <Pressable
        onPress={onRemove}
        hitSlop={{ top: 6, bottom: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityLabel={removeLabel}
        style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
      >
        <Icon name="close-rounded" size={14} color="mutedForeground" />
      </Pressable>
    </View>
  )
}

/** The card's corners follow the field's, which is 6 around it. */
const CARD_RADIUS = 14

const useStyles = createStyles((colors) => ({
  pressed: { opacity: 0.5 },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: space(1.5),
    minHeight: 32,
    paddingHorizontal: space(3),
    borderRadius: 16,
    backgroundColor: colors.private,
    boxShadow: shadows.small
  },
  leave: { padding: space(1.5), marginRight: -space(1.5) },
  quote: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: space(1.5),
    paddingLeft: space(1.5)
  },
  quoted: { flex: 1, borderRadius: CARD_RADIUS, borderCurve: 'continuous' },
  files: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 44,
    marginTop: space(1.5),
    marginHorizontal: space(1.5),
    paddingHorizontal: space(3),
    borderRadius: CARD_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  },
  count: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  },
  chipText: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    minHeight: 32,
    paddingLeft: space(2.5)
  },
  shrink: { flexShrink: 1, maxWidth: 192 },
  detail: { flexShrink: 0 },
  remove: { padding: space(2.25) }
}))
