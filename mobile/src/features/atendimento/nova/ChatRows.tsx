import type { WhatsAppContact } from '@/api/types/atendimento'
import { PersonRow, PHOTO } from '@/features/contatos/people'
import { t } from '@/i18n'
import { formatPhone } from '@/lib/phone'
import { fullName } from '@/lib/text'
import { Avatar } from '@/ui/Avatar'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'

// Who can be written to by the linked phone. A touch goes to where one writes to them.

interface RowProps {
  /** As the photos beside it. */
  photo?: number
  /** Said under the name, after the number: the inbox the message leaves from. */
  detail?: string
  /** It was touched, and the chat is on its way. */
  busy: boolean
  disabled: boolean
  onPress: () => void
}

/** ContactRow is a contact WhatsApp reaches. Whoever wrote without being saved goes by their number. */
export function ContactRow({
  contact,
  says,
  photo = PHOTO,
  detail,
  busy,
  ...row
}: RowProps & {
  contact: WhatsAppContact
  /** Says at the end what a touch does, among rows that do something else. */
  says?: boolean
}) {
  const phone = formatPhone(contact.phone_number, contact.phone_number_country_code)
  const name = fullName(contact) || phone
  return (
    <PersonRow
      {...row}
      photo={<Avatar name={name} uri={contact.avatar_url} size={photo} />}
      name={name}
      end={busy || says ? <Write busy={busy} /> : undefined}
    >
      <Detail parts={[phone !== name && phone, detail]} />
    </PersonRow>
  )
}

/** NumberRow is a number that is nobody's here. */
export const NumberRow = ({
  number,
  photo = PHOTO,
  detail,
  busy,
  ...row
}: RowProps & { number: string }) => (
  <PersonRow
    {...row}
    photo={<Avatar name={number} size={photo} />}
    name={formatPhone(number)}
    end={<Write busy={busy} />}
  >
    <Detail parts={[detail]} />
  </PersonRow>
)

function Detail({ parts }: { parts: (string | false | undefined)[] }) {
  const text = parts.filter(Boolean).join(' · ')
  if (!text) return null
  return (
    <Text color="mutedForeground" numberOfLines={1}>
      {text}
    </Text>
  )
}

const Write = ({ busy }: { busy: boolean }) =>
  busy ? (
    <Spinner size={20} color="mutedForeground" />
  ) : (
    <Text weight="semibold" color="primaryText">
      {t('conversation.newChat.message')}
    </Text>
  )
