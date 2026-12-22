import { useState } from 'react'
import { View } from 'react-native'

import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { CheckLine } from '@/ui/controls'
import { Input } from '@/ui/Input'
import { toast } from '@/ui/toast'
import { reportFailure } from '../actions'
import { refreshViajud } from '../live'
import { changeDraft, clearAdjustment, MAX_TEXT, useCaseDraft } from './drafts'

const MIN_LENGTH = 3

/** AdjustPetition asks the AI for a new version of the petition with a change. */
export function AdjustPetition({ id, disabled }: { id: number; disabled: boolean }) {
  const styles = useStyles()
  const { adjustment, fetchAgain, saveRule } = useCaseDraft(id)
  const [sending, setSending] = useState(false)
  const locked = disabled || sending

  const submit = async () => {
    setSending(true)
    try {
      const { enfileirados, bloqueados } = await viajudApi.adjustPetition(id, {
        adendo: adjustment.trim(),
        recoletar: fetchAgain,
        salvar_regra: saveRule
      })
      if (enfileirados.length) {
        clearAdjustment(id)
        toast.success(t('viajud.adjust.queued'))
      } else {
        toast.error(
          bloqueados[0]
            ? t('viajud.toast.lockedBy', { name: bloqueados[0].por })
            : t('viajud.toast.alreadyRunning')
        )
      }
      refreshViajud()
    } catch (error) {
      reportFailure(error)
    } finally {
      setSending(false)
    }
  }

  return (
    <Card title={t('viajud.adjust.title')}>
      <View style={styles.form}>
        <Input
          multiline
          lines={4}
          value={adjustment}
          onChangeText={(text) => changeDraft(id, { adjustment: text })}
          placeholder={t('viajud.adjust.placeholder')}
          accessibilityLabel={t('viajud.adjust.label')}
          maxLength={MAX_TEXT}
          disabled={locked}
        />
        <CheckLine
          label={t('viajud.adjust.fetchAgain')}
          checked={fetchAgain}
          onChange={(checked) => changeDraft(id, { fetchAgain: checked })}
          disabled={locked}
        />
        <CheckLine
          label={t('viajud.adjust.saveRule')}
          hint={saveRule ? t('viajud.adjust.saveRuleHint') : undefined}
          checked={saveRule}
          onChange={(checked) => changeDraft(id, { saveRule: checked })}
          disabled={locked}
        />
        <Button
          size="sm"
          label={t('viajud.adjust.action')}
          loading={sending}
          disabled={disabled || adjustment.trim().length < MIN_LENGTH}
          onPress={() => void submit()}
          style={styles.action}
        />
      </View>
    </Card>
  )
}

const useStyles = createStyles(() => ({
  form: { gap: space(3) },
  action: { alignSelf: 'flex-end' }
}))
