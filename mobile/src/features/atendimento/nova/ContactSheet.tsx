import type { Href } from 'expo-router'
import { useRef, useState } from 'react'
import { View } from 'react-native'

import { FieldRow, RowInput } from '@/features/contatos/FieldRow'
import { PhoneField } from '@/features/contatos/PhoneField'
import { t } from '@/i18n'
import { countryOf, HOME_COUNTRY } from '@/lib/phone'
import { digitsOf } from '@/lib/text'
import { parseTypedNumber } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import type { InputHandle, InputProps } from '@/ui/Input'
import { present, type OverlayProps } from '@/ui/overlay'
import { Group } from '@/ui/rows'
import { Sheet } from '@/ui/Sheet'
import { useGrouped } from '../compositor/SheetPage'
import { chatWithNumber, type TypedNumber } from './newChat'

/** writeToNew asks the name and the number of somebody new, and gives where one writes to them. */
export const writeToNew = (inbox: number, typed: TypedNumber | null) =>
  present<Href>((overlay) => <ContactSheet {...overlay} inbox={inbox} typed={typed} />)

// The iPhone would suggest the data of who is holding it.
const FIELD: InputProps = {
  autoCorrect: false,
  textContentType: 'none',
  autoComplete: 'off',
  returnKeyType: 'next',
  submitBehavior: 'submit'
}

/** The number without the code, which is beside the field. */
const nationalOf = ({ country, number }: TypedNumber) =>
  digitsOf(number).slice(digitsOf(countryOf(country)?.code).length)

/** ContactSheet is WhatsApp's own "Novo contato". They only become a contact with the first message. */
function ContactSheet({
  visible,
  close,
  onClosed,
  inbox,
  typed
}: OverlayProps<Href> & { inbox: number; typed: TypedNumber | null }) {
  const styles = useStyles()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [country, setCountry] = useState(typed?.country ?? HOME_COUNTRY)
  const [written, setWritten] = useState(() => (typed ? nationalOf(typed) : ''))
  const [busy, setBusy] = useState(false)
  const last = useRef<InputHandle>(null)
  const phone = useRef<InputHandle>(null)
  const number = parseTypedNumber(written, country)
  const ready = number !== null && firstName.trim() !== ''

  const write = async () => {
    if (!number) return
    setBusy(true)
    // What goes wrong is said over the sheet, which keeps what was typed.
    const route = await chatWithNumber(number, inbox, { firstName, lastName })
    setBusy(false)
    if (route) close(route)
  }

  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('contact.new')}
      action={
        <IconButton
          header
          variant={ready || busy ? 'default' : 'secondary'}
          icon="check-rounded"
          label={t('conversation.newChat.message')}
          loading={busy}
          disabled={!ready}
          onPress={() => void write()}
        />
      }
      locked={busy}
      style={useGrouped()}
    >
      <View style={styles.content} pointerEvents={busy ? 'none' : 'auto'}>
        <Group>
          <FieldRow label={t('globals.terms.name')}>
            <RowInput
              {...FIELD}
              autoFocus
              autoCapitalize="words"
              accessibilityLabel={t('globals.terms.name')}
              value={firstName}
              onChangeText={setFirstName}
              onSubmitEditing={() => last.current?.focus()}
            />
          </FieldRow>
          <FieldRow label={t('globals.terms.lastName')} field={last}>
            <RowInput
              ref={last}
              {...FIELD}
              autoCapitalize="words"
              accessibilityLabel={t('globals.terms.lastName')}
              value={lastName}
              onChangeText={setLastName}
              onSubmitEditing={() => phone.current?.focus()}
            />
          </FieldRow>
          <PhoneField
            field={phone}
            country={country}
            onCountry={setCountry}
            number={written}
            onNumber={setWritten}
          />
        </Group>
      </View>
    </Sheet>
  )
}

const useStyles = createStyles(() => ({
  content: { paddingHorizontal: space(4), paddingTop: space(1) }
}))
