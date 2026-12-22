import { View } from 'react-native'

import type { MessageMeta } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import { createStyles, space } from '@/theme'
import { fonts } from '@/theme/typography'
import { Text } from '@/ui/Text'

const RATINGS: Record<number, { emoji: string; label: TextKey }> = {
  1: { emoji: '😢', label: 'globals.terms.poor' },
  2: { emoji: '😕', label: 'globals.terms.fair' },
  3: { emoji: '😊', label: 'globals.terms.good' },
  4: { emoji: '😃', label: 'globals.terms.great' },
  5: { emoji: '🤩', label: 'globals.terms.excellent' }
}

/** Survey is what the contact answered to the satisfaction survey, under its question. */
export function Survey({ meta }: { meta: MessageMeta }) {
  const styles = useStyles()
  const { submitted_rating: value, submitted_feedback: comment } = meta
  const rating = value ? RATINGS[value] : undefined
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
      {rating ? (
        <View style={styles.rating}>
          <Text size="lg">{rating.emoji}</Text>
          <Text weight="medium">{t(rating.label)}</Text>
          <Text size="xs" color="mutedForeground">{`${value}/5`}</Text>
        </View>
      ) : null}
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
    gap: space(2),
    marginTop: space(3),
    paddingTop: space(3),
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  rating: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  comment: { paddingLeft: space(3), borderLeftWidth: 2, borderLeftColor: colors.muted },
  italic: { fontFamily: fonts.italic }
}))
