import type { ReactNode } from 'react'
import { Pressable } from 'react-native'

import type { ContactSearchResult, MessageResult } from '@/api/types/atendimento'
import { knownContact } from '@/features/contatos/queries'
import { t } from '@/i18n'
import { listTime } from '@/lib/dates'
import { formatPhone } from '@/lib/phone'
import { fullName } from '@/lib/text'
import { matchPreview } from '@/shared/atendimento'
import { Avatar } from '@/ui/Avatar'
import { Text } from '@/ui/Text'
import { officeName } from '../conversa/messageActions'
import { foundLine } from '../lista/preview'
import { PHOTO, RowLayout } from '../lista/RowLayout'
import { Highlighted } from './Highlighted'

// The results that are not a conversation, in the layout of its row.

interface RowProps<T> {
  item: T
  term: string
  onPress: () => void
}

/** MessageRow is a message found: whose conversation it is in, when it was written, how far it got and its passage. */
export function MessageRow({
  item,
  term,
  today,
  onPress
}: RowProps<MessageResult> & { today: Date }) {
  const { contact, conversation_subject: subject } = item
  const name = fullName(contact) || contact.email || t('globals.terms.contact')
  const time = listTime(item.created_at, today)
  const { text: passage, signs } = foundLine(item)
  const text = matchPreview(passage, term)
  // The contact's own name is already over it.
  const author =
    item.type === 'incoming' ? undefined : officeName({ name: fullName(item.sender) }, undefined)
  return (
    <ResultRow
      label={[
        name,
        time,
        ...signs.map((sign) => sign.label),
        author ? `${author}: ${text}` : text,
        subject
      ]}
      onPress={onPress}
    >
      {(pressed) => (
        <RowLayout
          filled={pressed}
          name={name}
          time={time}
          subject={subject ? <Highlighted text={subject} term={term} /> : undefined}
          signs={signs}
          preview={
            <>
              {author ? (
                <Text weight="medium" color="mutedForeground">
                  {author}:{' '}
                </Text>
              ) : null}
              <Highlighted text={text} term={term} />
            </>
          }
          lines={2}
        />
      )}
    </ResultRow>
  )
}

/** ContactRow is somebody of the office's contacts, with how to reach them. */
export function ContactRow({ item, term, onPress }: RowProps<ContactSearchResult>) {
  const name = fullName(item) || item.email || t('globals.terms.contact')
  const phone = formatPhone(item.phone_number, item.phone_number_country_code)
  const id = item.external_user_id
  const lines = [phone, item.email, id].filter((line) => Boolean(line)) as string[]
  return (
    <ResultRow
      label={[name, phone, item.email, id && `${t('globals.terms.contactExternalId')}: ${id}`]}
      onPress={onPress}
    >
      {(pressed) => (
        <RowLayout
          filled={pressed}
          photo={
            // The search does not bring the photo. The list of contacts, once it was open, has it.
            <Avatar name={name} uri={knownContact(item.id)?.avatar_url} size={PHOTO} />
          }
          name={<Highlighted text={name} term={term} />}
          preview={<Highlighted text={lines.join('\n')} term={term} />}
          lines={Math.max(2, lines.length)}
        />
      )}
    </ResultRow>
  )
}

const ResultRow = ({
  label,
  onPress,
  children
}: {
  /** Read aloud. What is not known is left out. */
  label: (string | false | null | undefined)[]
  onPress: () => void
  children: (pressed: boolean) => ReactNode
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label.filter(Boolean).join(', ')}
  >
    {({ pressed }) => children(pressed)}
  </Pressable>
)
