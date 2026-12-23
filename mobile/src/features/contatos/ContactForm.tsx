import { useRef, useState } from 'react'
import { View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { ContactFull } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Field, Input, type InputHandle, type InputProps } from '@/ui/Input'
import { Select } from '@/ui/menus'
import { checkRecord, recordOf, type ContactRecord } from './contact'
import { countryOptions, PhoneField } from './PhoneField'
import { useUnsaved } from '@/ui/useUnsaved'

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
    : { ...record, phone_number_country_code: 'BR' }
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
  /** The contact being changed, as it is in the server. Without one, the form is for a new contact. */
  stored?: ContactFull
  submitLabel: string
  /** Sends what was typed. `leave` lets the screen close without asking about it. */
  onSubmit: (record: ContactRecord, leave: () => void) => Promise<void>
}

/** ContactForm is a contact's record in fields. */
export function ContactForm({ stored, submitLabel, onSubmit }: Props) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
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

  return (
    <KeyboardAwareScrollView
      bottomOffset={space(6)}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + space(6) }]}
    >
      <View style={[styles.fields, busy && styles.busy]} pointerEvents={busy ? 'none' : 'auto'}>
        <Field muted label={t('globals.terms.firstName')} error={errors.first_name}>
          <Input
            ref={firstName}
            {...FIELD}
            onSubmitEditing={() => lastName.current?.focus()}
            value={record.first_name}
            onChangeText={(text) => change({ first_name: text })}
            invalid={Boolean(errors.first_name)}
            autoCapitalize="words"
            autoFocus={!stored}
          />
        </Field>
        <Field muted label={t('globals.terms.lastName')}>
          <Input
            ref={lastName}
            {...FIELD}
            onSubmitEditing={() => email.current?.focus()}
            value={record.last_name}
            onChangeText={(text) => change({ last_name: text })}
            autoCapitalize="words"
          />
        </Field>
        <Field muted label={t('globals.terms.email')} error={errors.email}>
          <Input
            ref={email}
            {...FIELD}
            onSubmitEditing={() => phone.current?.focus()}
            value={record.email}
            onChangeText={(text) => change({ email: text })}
            invalid={Boolean(errors.email)}
            keyboardType="email-address"
            autoCapitalize="none"
            spellCheck={false}
          />
        </Field>
        <PhoneField
          ref={phone}
          country={record.phone_number_country_code}
          onCountry={(iso) => change({ phone_number_country_code: iso })}
          number={record.phone_number}
          onNumber={(text) => change({ phone_number: text })}
          error={errors.phone_number}
        />
        <Field muted label={t('globals.terms.country')}>
          <Select
            value={record.country}
            options={countryOptions}
            onChange={(iso) => change({ country: iso })}
            title={t('globals.terms.country')}
            placeholder={t('globals.terms.select')}
            style={styles.country}
          />
        </Field>
      </View>
      <Button block label={submitLabel} loading={busy} onPress={() => void submit()} />
    </KeyboardAwareScrollView>
  )
}

const useStyles = createStyles(() => ({
  page: { padding: space(4), paddingTop: space(6), gap: space(8) },
  fields: { gap: space(6) },
  busy: { opacity: 0.5 },
  country: { borderRadius: 999 }
}))
