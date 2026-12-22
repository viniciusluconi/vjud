import { useEffect, useState } from 'react'
import { View } from 'react-native'

import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { FoldingCard } from '@/ui/Card'
import { Input } from '@/ui/Input'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { reportFailure } from '../actions'
import { refreshViajud } from '../live'
import { caseDraft, changeDraft, MAX_TEXT, useCaseDraft } from './drafts'
import { Paragraph } from './text'

/**
 * CaseOrientation is what the AI must follow in every petition of the case. What is typed and not saved goes along
 * with the next petition asked for on this page.
 */
export function CaseOrientation({
  id,
  saved,
  initiallyOpen,
  canWrite,
  disabled
}: {
  id: number
  saved: string
  /** Before the first petition, when it matters most. With a text it is always open. */
  initiallyOpen: boolean
  canWrite: boolean
  disabled: boolean
}) {
  const styles = useStyles()
  const { orientation } = useCaseDraft(id)
  const [saving, setSaving] = useState(false)
  const text = orientation ?? saved

  // Once what was typed is saved, by the button or along with a petition, the server's text counts again. It may
  // be changed by someone else.
  useEffect(() => {
    if (caseDraft(id).orientation?.trim() === saved) changeDraft(id, { orientation: null })
  }, [id, saved])

  const save = async () => {
    setSaving(true)
    try {
      await viajudApi.saveOrientation(id, text)
      toast.success(t('viajud.orientation.saved'))
      refreshViajud()
    } catch (error) {
      reportFailure(error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FoldingCard
      title={t('viajud.orientation.title')}
      initiallyOpen={initiallyOpen || text.trim() !== ''}
    >
      <View style={styles.form}>
        <Text size="xs" color="mutedForeground">
          {t('viajud.orientation.description')}
        </Text>
        {canWrite ? (
          <>
            <Input
              multiline
              lines={3}
              value={text}
              onChangeText={(orientation) => changeDraft(id, { orientation })}
              placeholder={t('viajud.orientation.placeholder')}
              accessibilityLabel={t('viajud.orientation.title')}
              maxLength={MAX_TEXT}
              disabled={disabled}
            />
            <Button
              size="sm"
              variant="outline"
              label={t('viajud.orientation.save')}
              loading={saving}
              disabled={disabled || text.trim() === saved}
              onPress={() => void save()}
              style={styles.action}
            />
          </>
        ) : (
          <Paragraph>{saved}</Paragraph>
        )}
      </View>
    </FoldingCard>
  )
}

const useStyles = createStyles(() => ({
  form: { gap: space(3) },
  action: { alignSelf: 'flex-end' }
}))
