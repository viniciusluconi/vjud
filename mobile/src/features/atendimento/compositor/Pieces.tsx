import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { formatFileSize } from '@/shared/atendimento'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { QuotedMessage } from '../conversa/QuotedMessage'
import { removeFile, sendAhead } from './files'
import { describeAction } from './macros'
import type { Composer } from './useComposer'
import type { Writing } from './useWriting'

// What goes with the text of a message, shown near the field, and the buttons that bring it.

/** ToolButton is a button of the row at the end of an e-mail. */
export function ToolButton({
  icon,
  label,
  disabled,
  onPress
}: {
  icon: IconName
  label: string
  disabled?: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  return (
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
        icon="close-rounded"
        label={t('conversation.reply.cancel')}
        color="mutedForeground"
        onPress={cancelQuote}
      />
    </View>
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

/** FileChips lists the files of an e-mail. One that did not get there is sent again at a touch. */
export function FileChips({ writing, style }: ChipsProps) {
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
    <View style={[styles.chip, failed && styles.failed]}>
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
  tool: { width: 44, height: 44, borderColor: withAlpha(colors.border, 0.7) },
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
  detail: { flexShrink: 0 },
  remove: { padding: space(2) }
}))
