import { useState } from 'react'
import { View } from 'react-native'

import type { AISuggestion, Message } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { clockTime } from '@/lib/dates'
import { useCan } from '@/session/store'
import { createStyles, space, withAlpha } from '@/theme'
import { Button } from '@/ui/Button'
import { Text } from '@/ui/Text'
import { isDeleted } from './messageActions'
import { decideSuggestion } from './requests'

const RESULTS: Record<NonNullable<AISuggestion['result']>, TextKey> = {
  sent: 'conversation.aiSuggestion.resultSent',
  silent: 'conversation.aiSuggestion.resultSilent',
  failed: 'conversation.aiSuggestion.resultFailed',
  window_closed: 'conversation.aiSuggestion.resultWindowClosed',
  superseded: 'conversation.aiSuggestion.resultSuperseded'
}

/** suggestionOf is what an AI assistant's note proposes to the team, when it proposes something. */
export function suggestionOf(message: Message): AISuggestion | null {
  const suggestion = message.meta.ai_suggestion
  const proposes =
    message.private &&
    message.author.type === 'ai_assistant' &&
    !isDeleted(message) &&
    suggestion?.items?.length &&
    suggestion.status
  return proposes ? suggestion : null
}

/** suggestionResult says what the AI did after its suggestion was accepted. */
export function suggestionResult({ status, applied_at: applied, result }: AISuggestion) {
  if (status !== 'accepted') return null
  if (!applied) return t('conversation.aiSuggestion.working')
  return t(RESULTS[result ?? 'failed'] ?? RESULTS.failed)
}

/** Suggestion lets the team accept or refuse what the AI proposes, and then says how it ended. */
export function Suggestion({
  message,
  suggestion
}: {
  message: Message
  suggestion: AISuggestion
}) {
  const styles = useStyles()
  const mayDecide = useCan('messages:write')
  const [busy, setBusy] = useState<'accept' | 'reject' | null>(null)

  const decide = async (accept: boolean) => {
    setBusy(accept ? 'accept' : 'reject')
    await decideSuggestion(message, accept)
    setBusy(null)
  }

  if (suggestion.status === 'pending') {
    if (!mayDecide) return null
    return (
      <View style={[styles.box, styles.buttons]}>
        <Button
          size="sm"
          label={t('conversation.aiSuggestion.accept')}
          loading={busy === 'accept'}
          disabled={busy !== null}
          onPress={() => void decide(true)}
        />
        <Button
          size="sm"
          variant="outline"
          label={t('conversation.aiSuggestion.reject')}
          loading={busy === 'reject'}
          disabled={busy !== null}
          onPress={() => void decide(false)}
        />
      </View>
    )
  }

  const accepted = suggestion.status === 'accepted'
  const { decided_by: name, decided_at: at } = suggestion
  const result = suggestionResult(suggestion)
  return (
    <View style={styles.box}>
      <View style={styles.decision}>
        <Icon
          name={accepted ? 'check-circle-outline-rounded' : 'cancel-outline-rounded'}
          size={14}
          color={accepted ? 'primary' : 'mutedForeground'}
        />
        <Text
          size="xs"
          weight="medium"
          color={accepted ? 'primary' : 'mutedForeground'}
          style={styles.text}
        >
          {t(
            accepted ? 'conversation.aiSuggestion.accepted' : 'conversation.aiSuggestion.rejected',
            { name: name || '—', time: at ? clockTime(at) : '' }
          )}
        </Text>
      </View>
      {result ? (
        <Text size="xs" color="mutedForeground" style={styles.result}>
          {result}
        </Text>
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  box: {
    marginTop: space(2),
    paddingTop: space(2),
    borderTopWidth: 1,
    borderTopColor: withAlpha(colors.foreground, 0.1)
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  decision: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
  text: { flexShrink: 1 },
  result: { marginTop: space(0.5) }
}))
