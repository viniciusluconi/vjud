import { useEffect } from 'react'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { NoteBox } from '@/ui/Card'
import { Header, HeaderAction } from '@/ui/Header'
import { Input } from '@/ui/Input'
import { Group } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { KeyboardAwareScrollView } from '@/ui/scroll'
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
  const { number, searching, error } = useRegistration()
  useEffect(openRegistration, [])
  useUnsaved(Boolean(number) && !searching)
  useAnnounce(searching && t('viajud.cases.register.searching'))
  return (
    <Screen
      header={
        <Header
          leave="close"
          title={t('viajud.cases.register.title')}
          main={
            <HeaderAction
              icon="check-rounded"
              label={t('viajud.cases.register.action')}
              loading={searching}
              disabled={!isCaseNumber(number)}
              onPress={() => void registerCase()}
            />
          }
        />
      }
    >
      <KeyboardAwareScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
      >
        <Text color="mutedForeground" style={styles.about}>
          {t('viajud.cases.register.description')}
        </Text>
        <Group
          title={t('viajud.cases.register.number')}
          footer={isCaseNumber(number) ? undefined : t('app.cases.register.digits')}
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
            accessibilityLabel={t('viajud.cases.register.number')}
            placeholder="0000000-00.0000.0.00.0000"
            style={styles.field}
          />
        </Group>
        {searching ? (
          <NoteBox tone="progress">
            <Text>{t('viajud.cases.register.searching')}</Text>
            <Text color="mutedForeground">{t('app.cases.register.canClose')}</Text>
          </NoteBox>
        ) : null}
        {error ? <NoteBox tone="error">{error}</NoteBox> : null}
      </KeyboardAwareScrollView>
    </Screen>
  )
}

const useStyles = createStyles(() => ({
  page: {
    gap: space(5),
    paddingHorizontal: space(4),
    paddingTop: space(2),
    paddingBottom: space(6)
  },
  about: { paddingHorizontal: space(4) },
  // The row is the field.
  field: { minHeight: 52, paddingHorizontal: space(5), backgroundColor: 'transparent' }
}))
