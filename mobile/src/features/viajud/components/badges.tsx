import { View } from 'react-native'

import type { CaseState } from '@/api/types/viajud'
import { t, tAny } from '@/i18n'
import {
  courtDay,
  daysUntil,
  fileExtension,
  parseCourtDate,
  STATE_TONES,
  type Tone
} from '@/shared/viajud'
import { createStyles, radius, space, withAlpha, type ColorName } from '@/theme'
import type { TextSize } from '@/theme/typography'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'

const TONE_TEXT: Record<Tone, ColorName> = {
  new: 'primary',
  progress: 'secondaryForeground',
  done: 'success',
  attention: 'warning600',
  error: 'destructive',
  plain: 'mutedForeground'
}

/** ToneBadge is a label painted by what it means, not by its text. */
export function ToneBadge({ tone = 'plain', label }: { tone?: Tone; label: string }) {
  const styles = useStyles()
  return (
    <View style={[styles.badge, styles[tone]]}>
      {tone === 'progress' ? <Spinner size={12} color="secondaryForeground" /> : null}
      <Text size="xs" weight="medium" color={TONE_TEXT[tone]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

export const stateName = (state: string) =>
  tAny(`viajud.state.${state}`, undefined, undefined, state)

/** CaseStateBadge says how a case, or one of its notices, is now. */
export const CaseStateBadge = ({ state }: { state: CaseState }) => (
  <ToneBadge tone={STATE_TONES[state]} label={stateName(state)} />
)

const NEAR = [
  'globals.terms.today',
  'viajud.deadline.tomorrow',
  'viajud.deadline.inTwoDays'
] as const

/** deadlineLook tells how a deadline still owed is written: what goes under the date, and its colour. */
export function deadlineLook(value: string | null | undefined, live: boolean, now = new Date()) {
  const day = courtDay(value)
  const days = live && day ? daysUntil(parseCourtDate(day), now) : null
  if (days === null || days > 2) return { day, note: '', color: undefined }
  if (days < 0) return { day, note: t('viajud.deadline.overdue'), color: 'destructive' as const }
  return { day, note: t(NEAR[days as 0 | 1 | 2]), color: 'warning600' as const }
}

/**
 * DeadlineDate writes a date of a court. While the deadline is owed, `live`, it is highlighted from two days
 * before, with what is left under it.
 */
export function DeadlineDate({
  value,
  live = false,
  size = 'sm',
  inline
}: {
  value: string | null | undefined
  live?: boolean
  size?: TextSize
  /** The note beside the date, instead of under it. */
  inline?: boolean
}) {
  const styles = useStyles()
  const { day, note, color } = deadlineLook(value, live)
  if (!day) {
    return (
      <Text size={size} color="mutedForeground">
        —
      </Text>
    )
  }
  return (
    <View style={inline && styles.inline}>
      <Text size={size} tabular weight={note ? 'medium' : 'normal'} color={color}>
        {day}
      </Text>
      {note ? (
        <Text size="xs" weight="medium" color={color}>
          {note}
        </Text>
      ) : null}
    </View>
  )
}

/** FileTypeIcon is a square with the file's extension. */
export function FileTypeIcon({ name }: { name: string }) {
  const styles = useStyles()
  const extension = fileExtension(name).slice(0, 4)
  const look = extension === 'pdf' ? 'pdf' : extension === 'docx' ? 'docx' : 'otherFile'
  const color = { pdf: 'destructive', docx: 'primary', otherFile: 'mutedForeground' } as const
  return (
    <View style={[styles.file, styles[look]]} accessibilityElementsHidden>
      <Text
        size="11"
        weight="bold"
        uppercase
        color={color[look]}
        // It is part of the drawing, and larger letters would leave it.
        allowFontScaling={false}
        style={styles.extension}
      >
        {extension || '—'}
      </Text>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space(1),
    minHeight: 22,
    paddingHorizontal: space(2.5),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'transparent'
  },
  new: {
    borderColor: withAlpha(colors.primary, 0.3),
    backgroundColor: withAlpha(colors.primary, 0.1)
  },
  progress: { backgroundColor: colors.secondary },
  done: {
    borderColor: withAlpha(colors.success, 0.3),
    backgroundColor: withAlpha(colors.success, 0.1)
  },
  attention: {
    borderColor: withAlpha(colors.warning, 0.4),
    backgroundColor: withAlpha(colors.warning, 0.1)
  },
  error: {
    borderColor: withAlpha(colors.destructive, 0.4),
    backgroundColor: withAlpha(colors.destructive, 0.1)
  },
  plain: { borderColor: colors.border },
  inline: { flexDirection: 'row', alignItems: 'baseline', gap: space(1.5) },
  file: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    borderCurve: 'continuous'
  },
  pdf: { backgroundColor: withAlpha(colors.destructive, 0.1) },
  docx: { backgroundColor: withAlpha(colors.primary, 0.1) },
  otherFile: { backgroundColor: colors.muted },
  extension: { fontSize: 10, letterSpacing: 0 }
}))
