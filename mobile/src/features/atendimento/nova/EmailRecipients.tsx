import { useRef, type Ref } from 'react'

import { t } from '@/i18n'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import type { InputHandle } from '@/ui/Input'
import { ContactSuggestions, useSuggestions } from './ContactSuggestions'
import type { EmailProblems } from './create'
import { chooseEmailContact, editEmail, typeAddress, type EmailDraft } from './draft'
import { FormRow, RowInput } from './rows'

/** EmailRecipients is who gets the e-mail: a contact or a new address, the copies and the person's name. */
export function EmailRecipients({
  draft,
  problems
}: {
  draft: EmailDraft
  problems: EmailProblems
}) {
  const styles = useStyles()
  const mayFind = useCan('contacts:read')
  const firstName = useRef<InputHandle>(null)
  const known = draft.contact !== null
  const contacts = useSuggestions(known ? '' : draft.to, ({ email }) => Boolean(email))
  return (
    <>
      <FormRow
        label={t('globals.terms.to')}
        error={problems.to}
        trailing={
          <>
            {draft.cc === null ? (
              <Button
                size="sm"
                variant="ghost"
                label={t('replyBox.cc')}
                onPress={() => editEmail({ cc: '' })}
                style={styles.copy}
              />
            ) : null}
            {draft.bcc === null ? (
              <Button
                size="sm"
                variant="ghost"
                label={t('replyBox.bcc')}
                onPress={() => editEmail({ bcc: '' })}
                style={styles.copy}
              />
            ) : null}
          </>
        }
      >
        <RowInput
          label={t('globals.terms.to')}
          placeholder={t(mayFind ? 'conversation.searchContact' : 'globals.terms.email')}
          value={draft.to}
          onChangeText={typeAddress}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => firstName.current?.focus()}
        />
      </FormRow>
      {contacts.length ? (
        <ContactSuggestions contacts={contacts} onChoose={chooseEmailContact} />
      ) : null}
      <CopiesRow
        label={t('replyBox.cc')}
        remove={t('replyBox.removeCC')}
        value={draft.cc}
        error={problems.cc}
        onChange={(cc) => editEmail({ cc })}
      />
      <CopiesRow
        label={t('replyBox.bcc')}
        remove={t('replyBox.removeBCC')}
        value={draft.bcc}
        error={problems.bcc}
        onChange={(bcc) => editEmail({ bcc })}
      />
      <NameRow
        ref={firstName}
        firstName={draft.firstName}
        lastName={draft.lastName}
        locked={known}
        error={problems.firstName}
        onChange={editEmail}
      />
    </>
  )
}

function CopiesRow({
  label,
  remove,
  value,
  error,
  onChange
}: {
  label: string
  remove: string
  /** Null while it is not wanted. */
  value: string | null
  error?: string
  onChange: (value: string | null) => void
}) {
  if (value === null) return null
  return (
    <FormRow
      label={label}
      error={error}
      trailing={
        <IconButton
          size="icon-sm"
          icon="close-rounded"
          label={remove}
          color="mutedForeground"
          onPress={() => onChange(null)}
        />
      }
    >
      <RowInput
        autoFocus
        label={label}
        placeholder={t('replyBox.emailAddresess')}
        value={value}
        onChangeText={onChange}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />
    </FormRow>
  )
}

/** NameRow is the person's name. Who is already a contact keeps theirs. */
export function NameRow({
  ref,
  firstName,
  lastName,
  locked,
  error,
  onChange
}: {
  ref?: Ref<InputHandle>
  firstName: string
  lastName: string
  locked: boolean
  error?: string
  onChange: (change: { firstName: string } | { lastName: string }) => void
}) {
  return (
    <FormRow label={t('globals.terms.name')} error={error}>
      <RowInput
        ref={ref}
        label={t('globals.terms.firstName')}
        placeholder={t('globals.terms.firstName')}
        value={firstName}
        disabled={locked}
        autoCapitalize="words"
        onChangeText={(text) => onChange({ firstName: text })}
      />
      <RowInput
        label={t('globals.terms.lastName')}
        placeholder={t('globals.terms.lastName')}
        value={lastName}
        disabled={locked}
        autoCapitalize="words"
        onChangeText={(text) => onChange({ lastName: text })}
      />
    </FormRow>
  )
}

const useStyles = createStyles(() => ({ copy: { paddingHorizontal: space(2) } }))
