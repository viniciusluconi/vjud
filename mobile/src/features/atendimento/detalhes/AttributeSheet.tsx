import { useState } from 'react'
import { View } from 'react-native'

import type { CustomAttribute } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { DateField } from '@/ui/DateField'
import { Field, Input, type InputProps } from '@/ui/Input'
import type { OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { readTyped, showValue, type AttributeValue } from './attributeValues'

const KEYBOARDS: Partial<Record<CustomAttribute['data_type'], InputProps>> = {
  number: { keyboardType: 'numbers-and-punctuation' },
  link: { keyboardType: 'url', autoCapitalize: 'none', autoCorrect: false }
}

/** AttributeSheet writes the value of a text, a number, a link or a day. */
export function AttributeSheet({
  visible,
  close,
  onClosed,
  attribute,
  current
}: OverlayProps<AttributeValue> & { attribute: CustomAttribute; current: unknown }) {
  const styles = useStyles()
  const { name, description, data_type: type } = attribute
  const isDay = type === 'date'
  const known = showValue(attribute, current)
  const [text, setText] = useState(() => (isDay ? String(current ?? '') : known))
  const [error, setError] = useState('')

  const write = (typed: string) => {
    setText(typed)
    setError('')
  }
  const save = () => {
    const answer = readTyped(attribute, text)
    if ('error' in answer) setError(answer.error)
    else close(answer.value)
  }

  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={name}
      description={description}
      action={
        <IconButton
          header
          variant="default"
          icon="check-rounded"
          label={t('globals.messages.save')}
          onPress={save}
        />
      }
    >
      <View style={styles.content}>
        <Field error={error}>
          {isDay ? (
            <DateField title={name} value={text} onChange={write} invalid={Boolean(error)} />
          ) : (
            <Input
              autoFocus
              value={text}
              onChangeText={write}
              invalid={Boolean(error)}
              accessibilityLabel={name}
              returnKeyType="done"
              onSubmitEditing={save}
              {...KEYBOARDS[type]}
            />
          )}
        </Field>
        {known ? (
          <Button
            block
            variant="outline"
            label={t('globals.terms.remove')}
            onPress={() => close(null)}
          />
        ) : null}
      </View>
    </Sheet>
  )
}

const useStyles = createStyles(() => ({
  content: { gap: space(4), paddingHorizontal: space(4), paddingTop: space(1) }
}))
