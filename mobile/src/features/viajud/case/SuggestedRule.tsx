import { View } from 'react-native'

import { errorMessage, isUncertain } from '@/api/errors'
import { viajudApi } from '@/api/viajud'
import { t, tAny } from '@/i18n'
import { generatedRulesSummary } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { FoldingCard, NoteBox } from '@/ui/Card'
import { Input } from '@/ui/Input'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { changeDraft, MAX_TEXT, useCaseDraft } from './drafts'

/** createRule takes minutes, so it goes on when the person leaves the page, and tells how it ended anywhere. */
async function createRule(id: number, text: string) {
  changeDraft(id, { writingRule: true, createdRule: null })
  try {
    const created = await viajudApi.createCaseRule(id, text)
    const summary = `${generatedRulesSummary(tAny, created)} ${t('viajud.suggestedRule.applies')}`
    changeDraft(id, { createdRule: { from: text, summary } })
    toast.success(summary)
  } catch (error) {
    toast.error(
      isUncertain(error) ? `${errorMessage(error)} ${t('app.rule.uncertain')}` : errorMessage(error)
    )
  } finally {
    changeDraft(id, { writingRule: false })
  }
}

/** SuggestedRule turns what the AI learned in this case into a rule for the next petitions of the office. */
export function SuggestedRule({ id, suggestion }: { id: number; suggestion: string }) {
  const styles = useStyles()
  const { rule, writingRule, createdRule } = useCaseDraft(id)
  const text = rule ?? suggestion
  return (
    <FoldingCard
      title={t('viajud.suggestedRule.title')}
      initiallyOpen={rule !== null || writingRule || createdRule !== null}
    >
      <View style={styles.form}>
        <Text size="xs" color="mutedForeground">
          {t('viajud.suggestedRule.description')}
        </Text>
        <Input
          multiline
          lines={4}
          value={text}
          onChangeText={(typed) => changeDraft(id, { rule: typed })}
          accessibilityLabel={t('viajud.suggestedRule.title')}
          maxLength={MAX_TEXT}
          readOnly={writingRule}
        />
        {writingRule ? <NoteBox tone="progress">{t('viajud.rules.writing')}</NoteBox> : null}
        {createdRule ? <NoteBox>{createdRule.summary}</NoteBox> : null}
        <Button
          size="sm"
          variant="outline"
          icon="bookmark-add-outline-rounded"
          label={t('viajud.rules.generate')}
          loading={writingRule}
          disabled={!text.trim() || text === createdRule?.from}
          onPress={() => void createRule(id, text)}
          style={styles.action}
        />
      </View>
    </FoldingCard>
  )
}

const useStyles = createStyles(() => ({
  form: { gap: space(3) },
  action: { alignSelf: 'flex-end' }
}))
