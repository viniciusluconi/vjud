import { View } from 'react-native'

import type { MessageMeta } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import { createStyles, space, withAlpha } from '@/theme'
import { fonts } from '@/theme/typography'
import { Text } from '@/ui/Text'
import { bubble } from './Bubble'

const RATINGS: Record<number, { emoji: string; label: TextKey }> = {
  1: { emoji: '😢', label: 'globals.terms.poor' },
  2: { emoji: '😕', label: 'globals.terms.fair' },
  3: { emoji: '😊', label: 'globals.terms.good' },
  4: { emoji: '😃', label: 'globals.terms.great' },
  5: { emoji: '🤩', label: 'globals.terms.excellent' }
}

/** Rating is what the contact thought of the service, from 1 to 5. */
export function Rating({ value }: { value: number | null | undefined }) {
  const styles = useStyles()
  const rating = RATINGS[value ?? 0]
  if (!rating) return null
  return (
    <View style={styles.rating}>
      <Text size="lg">{rating.emoji}</Text>
      <Text weight="medium">{t(rating.label)}</Text>
      <Text size="xs" color="mutedForeground" tabular>{`${value}/5`}</Text>
    </View>
  )
}

/** Survey is what the contact answered to the satisfaction survey, under its question. */
export function Survey({ meta }: { meta: MessageMeta }) {
  const styles = useStyles()
  const { submitted_rating: value, submitted_feedback: comment } = meta
  if (!meta.csat_submitted) {
    return (
      <View style={styles.survey}>
        <Text size="xs" color="mutedForeground" style={styles.italic}>
          {t('globals.terms.awaitingResponse')}
        </Text>
      </View>
    )
  }
  return (
    <View style={styles.survey}>
      <Text size="xs" color="mutedForeground">
        {t('globals.terms.feedback', 1)}
      </Text>
      <Rating value={value} />
      {comment ? (
        <View style={styles.comment}>
          <Text color="mutedForeground" style={styles.italic}>
            {comment}
          </Text>
        </View>
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  survey: {
    gap: space(1.5),
    marginTop: space(2),
    marginHorizontal: -bubble.paddingHorizontal,
    paddingHorizontal: bubble.paddingHorizontal,
    paddingTop: space(2),
    borderTopWidth: 0.5,
    borderTopColor: withAlpha(colors.foreground, 0.15)
  },
  rating: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  comment: {
    paddingLeft: space(2.5),
    borderLeftWidth: 3,
    borderLeftColor: withAlpha(colors.mutedForeground, 0.45)
  },
  italic: fonts.italic
}))
