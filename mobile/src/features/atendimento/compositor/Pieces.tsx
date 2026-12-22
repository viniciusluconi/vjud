import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, radius, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { fileSize } from '../conversa/attachments'
import { QuotedMessage } from '../conversa/QuotedMessage'
import { describeAction } from './macros'
import { removeFile, sendAhead } from './files'
import type { Composer } from './useComposer'

// What goes with the text of a message, shown near the field.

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
        icon="close-rounded"
        label={t('conversation.reply.cancel')}
        color="mutedForeground"
        onPress={cancelQuote}
      />
    </View>
  )
}

/** ActionChips are what a macro will do to the conversation once the message goes. */
export function ActionChips({
  composer,
  style
}: {
  composer: Composer
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  const actions = composer.content.macro?.actions ?? []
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
            onRemove={() => composer.removeAction(action.type)}
          />
        )
      })}
    </View>
  )
}

/** FileChips lists the files of a message in the full editor. One that did not get there is sent again at a touch. */
export function FileChips({
  composer,
  style
}: {
  composer: Composer
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  const { slot, content } = composer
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
          detail={failed ? t('globals.terms.tryAgain') : fileSize(size)}
          onPress={failed ? () => void sendAhead(slot, key) : undefined}
          removeLabel={`${t('globals.messages.removeAttachment')}: ${name}`}
          onRemove={() => removeFile(slot, key)}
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
    <View style={[styles.chip, failed && styles.failed]}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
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
          <Text size="xs" color={failed ? 'destructive' : 'mutedForeground'}>
            {detail}
          </Text>
        ) : null}
      </Pressable>
      <Pressable
        onPress={onRemove}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={removeLabel}
        style={styles.remove}
      >
        <Icon name="close-rounded" size={14} color="mutedForeground" />
      </Pressable>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  quote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    paddingLeft: 2,
    paddingTop: 2,
    paddingBottom: space(1)
  },
  quoted: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.background
  },
  failed: { borderColor: colors.destructive },
  chipText: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 32,
    paddingLeft: space(2)
  },
  shrink: { flexShrink: 1, maxWidth: 192 },
  remove: { padding: space(2) }
}))
