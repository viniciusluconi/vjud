import type { Ref, RefObject } from 'react'

import { t } from '@/i18n'
import { useCan } from '@/session/store'
import type { InputHandle } from '@/ui/Input'
import { ContactSuggestions } from './ContactSuggestions'
import type { EmailProblems } from './create'
import { chooseEmailContact, editEmail, typeAddress, type EmailDraft } from './draft'
import { CopyButtons, CopyRows, FormRow, RowInput } from './rows'

/** EmailRecipients is who gets the e-mail: a contact or a new address, the copies and the person's name. */
export function EmailRecipients({
  draft,
  problems,
  fields: { to, cc, bcc, firstName }
}: {
  draft: EmailDraft
  problems: EmailProblems
  fields: Record<'to' | 'cc' | 'bcc' | 'firstName', RefObject<InputHandle | null>>
}) {
  const mayFind = useCan('contacts:read')
  const known = draft.contact !== null
  return (
    <>
      <FormRow
        label={t('globals.terms.to')}
        error={problems.to}
        trailing={<CopyButtons copies={draft} onChange={editEmail} />}
      >
        <RowInput
          ref={to}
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
      <ContactSuggestions
        typed={known ? '' : draft.to}
        needs="email"
        onChoose={chooseEmailContact}
      />
      <CopyRows copies={draft} errors={problems} fields={{ cc, bcc }} onChange={editEmail} />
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
