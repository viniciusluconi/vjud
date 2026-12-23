import { useEffect } from 'react'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { Button } from '@/ui/Button'
import { NoteBox } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { Field, Input } from '@/ui/Input'
import { Screen } from '@/ui/Screen'
import { Text } from '@/ui/Text'
import { useUnsaved } from '@/ui/useUnsaved'
import {
  formatCaseNumber,
  isCaseNumber,
  openRegistration,
  registerCase,
  useRegistration
} from './registration'

/** RegisterCaseScreen brings a case into Viajud by its number, without waiting for a notice. */
export function RegisterCaseScreen() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { number, searching, error } = useRegistration()
  useEffect(openRegistration, [])
  useUnsaved(Boolean(number) && !searching)
  useAnnounce(searching && t('viajud.cases.register.searching'))
  return (
    <Screen header={<Header leave="close" title={t('viajud.cases.register.title')} />}>
      <KeyboardAwareScrollView
        contentContainerStyle={[styles.body, { paddingBottom: Math.max(insets.bottom, space(6)) }]}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
      >
        <Text color="mutedForeground">{t('viajud.cases.register.description')}</Text>
        <Field
          label={t('viajud.cases.register.number')}
          hint={isCaseNumber(number) ? undefined : t('app.cases.register.digits')}
        >
          <Input
            value={number}
            onChangeText={(text) => useRegistration.setState({ number: formatCaseNumber(text) })}
            onSubmitEditing={() => void registerCase()}
            readOnly={searching}
            autoFocus={!searching}
            keyboardType="number-pad"
            autoComplete="off"
            autoCorrect={false}
            placeholder="0000000-00.0000.0.00.0000"
          />
        </Field>
        {searching ? (
          <NoteBox tone="progress">
            <Text>{t('viajud.cases.register.searching')}</Text>
            <Text color="mutedForeground">{t('app.cases.register.canClose')}</Text>
          </NoteBox>
        ) : null}
        {error ? <NoteBox tone="error">{error}</NoteBox> : null}
        <Button
          block
          label={t('viajud.cases.register.action')}
          loading={searching}
          disabled={!isCaseNumber(number)}
          onPress={() => void registerCase()}
        />
      </KeyboardAwareScrollView>
    </Screen>
  )
}

const useStyles = createStyles(() => ({ body: { padding: space(4), gap: space(4) } }))
