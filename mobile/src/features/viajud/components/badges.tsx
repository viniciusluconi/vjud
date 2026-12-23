import { View } from 'react-native'

import type { CaseState } from '@/api/types/viajud'
import { t, tAny } from '@/i18n'
import { useToday } from '@/lib/clock'
import {
  courtDay,
  daysUntil,
  fileExtension,
  parseCourtDate,
  STATE_TONES,
  type Tone
} from '@/shared/viajud'
import { createStyles, greyFill, radius, space, withAlpha, type ColorName } from '@/theme'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'

const TONE_TEXT: Record<Tone, ColorName> = {
  new: 'primary',
  progress: 'foreground',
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
      {tone === 'progress' ? <Spinner size={12} color="mutedForeground" /> : null}
      <Text size="xs" weight="medium" color={TONE_TEXT[tone]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

export const stateName = (state: string) =>
  tAny(`viajud.state.${state}`, undefined, undefined, state)

/** stateColor is the colour of a state's name, where it is written without its badge. */
export const stateColor = (state: CaseState): ColorName => TONE_TEXT[STATE_TONES[state] ?? 'plain']

/** CaseStateBadge says how a case, or one of its notices, is now. */
export const CaseStateBadge = ({ state }: { state: CaseState }) => (
  <ToneBadge tone={STATE_TONES[state]} label={stateName(state)} />
)

const NEAR = [
  'globals.terms.today',
  'viajud.deadline.tomorrow',
  'viajud.deadline.inTwoDays'
] as const

/**
 * deadlineLook tells how a deadline still owed is written: what goes under the date, and its colour. `today` comes from
 * `useToday`.
 */
export function deadlineLook(value: string | null | undefined, live: boolean, today: Date) {
  const day = courtDay(value)
  const days = live && day ? daysUntil(parseCourtDate(day), today) : null
  if (days === null || days > 2) return { day, note: '', color: undefined }
  if (days < 0) return { day, note: t('viajud.deadline.overdue'), color: 'destructive' as const }
  return { day, note: t(NEAR[days as 0 | 1 | 2]), color: 'warning600' as const }
}

/**
 * DeadlineBlock is a deadline in a block, with what it is called. While it is owed, `live`, it is painted from two
 * days before, with what is left beside it.
 */
export function DeadlineBlock({
  label,
  value,
  start,
  live = false
}: {
  label: string
  /** A date of a court, or what the court wrote in its place. */
  value: string | null | undefined
  /** The day it began to count. */
  start?: string
  live?: boolean
}) {
  const styles = useStyles()
  const { day, note, color } = deadlineLook(value, live, useToday())
  return (
    <View
      style={[
        styles.deadline,
        color === 'destructive' && styles.overdue,
        color === 'warning600' && styles.near
      ]}
      accessible
    >
      <View style={styles.deadlineHead}>
        <Text size="xs" color="mutedForeground" style={styles.grow}>
          {label}
        </Text>
        {note ? (
          <Text size="xs" weight="semibold" color={color}>
            {note}
          </Text>
        ) : null}
      </View>
      <Text color="mutedForeground" tabular>
        {start && day ? `${t('viajud.deadline.from', { date: start })} ` : null}
        <Text weight="semibold" tabular color={color}>
          {day || value || '—'}
        </Text>
      </Text>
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
    gap: space(1.5),
    minHeight: 24,
    paddingHorizontal: space(2.5),
    borderRadius: 999
  },
  new: { backgroundColor: withAlpha(colors.primary, 0.08) },
  progress: { backgroundColor: greyFill(colors) },
  done: { backgroundColor: withAlpha(colors.success, 0.1) },
  attention: { backgroundColor: withAlpha(colors.warning, 0.14) },
  error: { backgroundColor: withAlpha(colors.destructive, 0.1) },
  plain: { backgroundColor: greyFill(colors) },
  deadline: {
    flexGrow: 1,
    flexShrink: 1,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  },
  near: { backgroundColor: withAlpha(colors.warning, 0.14) },
  overdue: { backgroundColor: withAlpha(colors.destructive, 0.1) },
  deadlineHead: { flexDirection: 'row', gap: space(2) },
  grow: { flexGrow: 1 },
  file: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderCurve: 'continuous'
  },
  pdf: { backgroundColor: withAlpha(colors.destructive, 0.1) },
  docx: { backgroundColor: withAlpha(colors.primary, 0.1) },
  otherFile: { backgroundColor: greyFill(colors) },
  extension: { fontSize: 10, letterSpacing: 0 }
}))
