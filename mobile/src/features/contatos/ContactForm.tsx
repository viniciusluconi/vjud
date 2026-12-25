import { useRef, useState } from 'react'
import { View } from 'react-native'

import type { ContactFull } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { countryOf, flagOf, HOME_COUNTRY } from '@/lib/phone'
import { createStyles, space } from '@/theme'
import { Header, HeaderAction } from '@/ui/Header'
import type { InputHandle, InputProps } from '@/ui/Input'
import { pickOne } from '@/ui/menus'
import { Group } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { KeyboardAwareScrollView } from '@/ui/scroll'
import { useUnsaved } from '@/ui/useUnsaved'
import { checkRecord, recordOf, type ContactRecord } from './contact'
import { DataRow } from './DataRow'
import { FieldRow, RowInput } from './FieldRow'
import { countryOptions, PhoneField } from './PhoneField'

const BLANK: ContactRecord = {
  first_name: '',
  last_name: '',
  email: '',
  phone_number: '',
  phone_number_country_code: '',
  country: ''
}

/** A new number is Brazilian until another country is chosen. One kept without a country stays as it is. */
function startOf(stored?: ContactFull): ContactRecord {
  const record = stored ? recordOf(stored) : BLANK
  return record.phone_number || record.phone_number_country_code
    ? record
    : { ...record, phone_number_country_code: HOME_COUNTRY }
}

// The iPhone would suggest the data of who is holding it, not the contact's.
const FIELD: InputProps = {
  autoCorrect: false,
  textContentType: 'none',
  autoComplete: 'off',
  returnKeyType: 'next',
  submitBehavior: 'submit'
}

interface Props {
  title: string
  /** The contact being changed, as it is in the server. Without one, the form is for a new contact. */
  stored?: ContactFull
  submitLabel: string
  /** Sends what was typed. `leave` lets the screen close without asking about it. */
  onSubmit: (record: ContactRecord, leave: () => void) => Promise<void>
}

/** ContactForm is the screen with a contact's record in fields. */
export function ContactForm({ title, stored, submitLabel, onSubmit }: Props) {
  const styles = useStyles()
  const [start] = useState(() => startOf(stored))
  const [record, setRecord] = useState(start)
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const firstName = useRef<InputHandle>(null)
  const lastName = useRef<InputHandle>(null)
  const email = useRef<InputHandle>(null)
  const phone = useRef<InputHandle>(null)

  const change = (field: Partial<ContactRecord>) => setRecord((typed) => ({ ...typed, ...field }))
  const changed = (Object.keys(start) as (keyof ContactRecord)[]).some(
    (field) => record[field] !== start[field]
  )
  const leave = useUnsaved(changed)
  // Checked when it is sent; from then on each field is told right as it is corrected.
  const errors = submitted ? checkRecord(record, stored) : {}
  const country = countryOf(record.country)

  const submit = async () => {
    setSubmitted(true)
    const wrong = checkRecord(record, stored)
    if (Object.keys(wrong).length) {
      haptics.error()
      const first = wrong.first_name ? firstName : wrong.email ? email : phone
      first.current?.focus()
      return
    }
    setBusy(true)
    await onSubmit(record, leave)
    setBusy(false)
  }
  const chooseCountry = async () => {
    const iso = await pickOne({
      title: t('globals.terms.country'),
      options: countryOptions,
      selected: record.country
    })
    if (iso !== undefined) change({ country: iso })
  }

  return (
    <Screen
      header={
        <Header
          title={title}
          leave="close"
          main={
            <HeaderAction
              icon="check-rounded"
              label={submitLabel}
              loading={busy}
              onPress={() => void submit()}
            />
          }
        />
      }
    >
      <KeyboardAwareScrollView
        // What is wrong with a field is under it, and is seen too.
        bottomOffset={space(16)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={styles.page}
      >
        <View style={[styles.groups, busy && styles.busy]} pointerEvents={busy ? 'none' : 'auto'}>
          <Group>
            <FieldRow
              label={t('globals.terms.firstName')}
              error={errors.first_name}
              field={firstName}
            >
              <RowInput
                ref={firstName}
                {...FIELD}
                accessibilityLabel={t('globals.terms.firstName')}
                onSubmitEditing={() => lastName.current?.focus()}
                value={record.first_name}
                onChangeText={(text) => change({ first_name: text })}
                autoCapitalize="words"
                autoFocus={!stored}
              />
            </FieldRow>
            <FieldRow label={t('globals.terms.lastName')} field={lastName}>
              <RowInput
                ref={lastName}
                {...FIELD}
                accessibilityLabel={t('globals.terms.lastName')}
                onSubmitEditing={() => email.current?.focus()}
                value={record.last_name}
                onChangeText={(text) => change({ last_name: text })}
                autoCapitalize="words"
              />
            </FieldRow>
          </Group>
          <Group>
            <FieldRow label={t('globals.terms.email')} error={errors.email} field={email}>
              <RowInput
                ref={email}
                {...FIELD}
                accessibilityLabel={t('globals.terms.email')}
                onSubmitEditing={() => phone.current?.focus()}
                value={record.email}
                onChangeText={(text) => change({ email: text })}
                keyboardType="email-address"
                autoCapitalize="none"
                spellCheck={false}
              />
            </FieldRow>
            <PhoneField
              field={phone}
              country={record.phone_number_country_code}
              onCountry={(iso) => change({ phone_number_country_code: iso })}
              number={record.phone_number}
              onNumber={(text) => change({ phone_number: text })}
              error={errors.phone_number}
            />
          </Group>
          <Group>
            <DataRow
              stacked
              label={t('globals.terms.country')}
              color={country ? 'foreground' : 'mutedForeground'}
              mark="unfold-more-rounded"
              onPress={() => void chooseCountry()}
              accessibilityLabel={t('globals.terms.country')}
              accessibilityValue={country?.name ?? t('globals.terms.select')}
            >
              {country ? `${flagOf(country.iso)} ${country.name}` : t('globals.terms.select')}
            </DataRow>
          </Group>
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  )
}

const useStyles = createStyles(() => ({
  page: { paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(6) },
  groups: { gap: space(6) },
  busy: { opacity: 0.5 }
}))
