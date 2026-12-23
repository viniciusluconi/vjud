import { useRouter, type Href } from 'expo-router'
import type { ReactNode } from 'react'
import { Keyboard, Pressable, View } from 'react-native'

import type {
  Channel,
  ContactSearchResult,
  ConversationResult,
  MessageResult,
  SearchContact,
  SearchPerson
} from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { relativeTime } from '@/lib/dates'
import { formatPhone } from '@/lib/phone'
import { fullName, oneLine } from '@/lib/text'
import { routes } from '@/navigation/routes'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { PriorityIcon } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { ChannelIcon } from '../ChannelIcon'
import { priorityLabel } from '../labels'
import { aroundMatch, Highlighted } from './Highlighted'

// The rows of the search, one for each kind of result.

interface RowProps<T> {
  item: T
  term: string
}

export function ConversationRow({ item, term }: RowProps<ConversationResult>) {
  return (
    <ResultRow
      href={routes.conversation(item.uuid)}
      contact={item.contact}
      time={item.last_message_at ?? item.created_at}
      subject={item.subject}
      term={term}
    >
      {item.last_message ? (
        <Highlighted
          text={oneLine(item.last_message)}
          term={term}
          color="mutedForeground"
          numberOfLines={1}
        />
      ) : null}
      <Details item={item} reference={item.reference_number} tags={item.tags} />
    </ResultRow>
  )
}

export function MessageRow({ item, term }: RowProps<MessageResult>) {
  const styles = useStyles()
  return (
    <ResultRow
      href={routes.conversation(item.conversation_uuid, item.uuid)}
      contact={item.contact}
      time={item.created_at}
      subject={item.conversation_subject}
      term={term}
    >
      {item.snippet ? (
        <Highlighted
          lead={<Text>{fullName(item.sender) || contactName(item.contact)}: </Text>}
          text={aroundMatch(oneLine(item.snippet), term)}
          term={term}
          color="mutedForeground"
          numberOfLines={2}
          style={styles.snippet}
        />
      ) : null}
      <Details item={item} reference={item.conversation_reference_number} />
    </ResultRow>
  )
}

export function ContactRow({ item, term }: RowProps<ContactSearchResult>) {
  const phone = formatPhone(item.phone_number, item.phone_number_country_code)
  return (
    <ResultRow href={routes.contact(item.id)} contact={item} term={term}>
      {phone ? (
        <Text color="mutedForeground" tabular>
          {phone}
        </Text>
      ) : null}
      {item.email ? (
        <Highlighted text={item.email} term={term} color="mutedForeground" numberOfLines={1} />
      ) : null}
      {item.external_user_id ? (
        <Detail
          icon="id-card-outline-rounded"
          label={t('globals.terms.contactExternalId')}
          text={item.external_user_id}
        />
      ) : null}
    </ResultRow>
  )
}

type Person = Pick<SearchContact, 'first_name' | 'last_name' | 'email'> & {
  avatar_url?: string | null
}

const contactName = (contact: Person) =>
  fullName(contact) || contact.email || t('globals.terms.contact')

function ResultRow({
  href,
  contact,
  time,
  subject,
  term,
  children
}: {
  href: Href
  contact: Person
  time?: string
  subject?: string | null
  term: string
  children: ReactNode
}) {
  const styles = useStyles()
  const router = useRouter()
  const name = contactName(contact)
  return (
    <Pressable
      onPress={() => {
        // The result would open under the keyboard.
        Keyboard.dismiss()
        router.navigate(href)
      }}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Avatar name={name} uri={contact.avatar_url} />
      <View style={styles.body}>
        <View style={styles.line}>
          <Highlighted
            text={name}
            term={term}
            weight="medium"
            numberOfLines={1}
            style={styles.name}
          />
          {time ? (
            <Text size="xs" color="mutedForeground" tabular>
              {relativeTime(time)}
            </Text>
          ) : null}
        </View>
        {subject ? (
          <Highlighted text={subject} term={term} size="base" weight="medium" numberOfLines={1} />
        ) : null}
        {children}
      </View>
    </Pressable>
  )
}

/** Where the conversation is and who takes care of it. */
function Details({
  item,
  reference,
  tags = []
}: {
  item: {
    priority: string | null
    inbox_name: string | null
    inbox_channel: Channel | null
    assignee: SearchPerson
    team_name: string | null
  }
  reference: string
  tags?: string[]
}) {
  const styles = useStyles()
  return (
    <View style={styles.details}>
      {item.priority ? (
        <Detail
          leading={<PriorityIcon name={item.priority} />}
          label={t('globals.terms.priority')}
          text={priorityLabel(item.priority)}
        />
      ) : null}
      <Detail text={`#${reference}`} />
      {item.inbox_name ? (
        <Detail
          leading={<ChannelIcon channel={item.inbox_channel} />}
          label={t('globals.terms.inbox')}
          text={item.inbox_name}
        />
      ) : null}
      <Detail
        icon="person-outline-rounded"
        label={t('globals.terms.assignee')}
        text={fullName(item.assignee) || t('globals.terms.unassigned')}
      />
      {item.team_name ? (
        <Detail
          icon="group-outline-rounded"
          label={t('globals.terms.team')}
          text={item.team_name}
        />
      ) : null}
      {tags.length ? (
        <View
          accessible
          accessibilityLabel={`${t('globals.terms.tag', tags.length)}: ${tags.join(', ')}`}
          style={styles.tags}
        >
          <Icon name="sell-outline-rounded" size={14} color="mutedForeground" />
          {tags.map((tag) => (
            <View key={tag} style={styles.tag}>
              <Text size="xs" color="secondaryForeground">
                {tag}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  )
}

function Detail({
  icon,
  leading,
  label,
  text
}: {
  icon?: IconName
  leading?: ReactNode
  /** What it is, for who does not see the drawing. */
  label?: string
  text: string
}) {
  const styles = useStyles()
  return (
    <View style={styles.detail}>
      {leading}
      {icon ? <Icon name={icon} size={14} color="mutedForeground" /> : null}
      <Text
        size="xs"
        color="mutedForeground"
        tabular
        numberOfLines={1}
        accessibilityLabel={label && `${label}: ${text}`}
        style={styles.name}
      >
        {text}
      </Text>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  row: {
    flexDirection: 'row',
    gap: space(4),
    paddingHorizontal: space(5),
    paddingVertical: space(4)
  },
  pressed: { backgroundColor: colors.chatHover },
  body: { flex: 1, minWidth: 0, gap: space(1) },
  line: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space(4)
  },
  name: { flexShrink: 1 },
  snippet: { lineHeight: 22 },
  details: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space(3),
    rowGap: space(1.5),
    marginTop: space(1.5)
  },
  detail: { flexDirection: 'row', alignItems: 'center', gap: space(1.5), flexShrink: 1 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(1.5) },
  tag: {
    paddingHorizontal: space(1.5),
    paddingVertical: space(0.5),
    borderRadius: 10,
    backgroundColor: colors.secondary
  }
}))
