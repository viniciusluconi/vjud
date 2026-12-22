import { useState, type ReactNode } from 'react'
import { View } from 'react-native'

import type { Channel, Conversation, CustomAttribute } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { WhatsAppIcon } from '@/icons/WhatsAppIcon'
import { formatDay } from '@/lib/dates'
import { createStyles, space } from '@/theme'
import { fonts } from '@/theme/typography'
import { Button } from '@/ui/Button'
import { Text } from '@/ui/Text'
import { Attributes } from './Attributes'
import { SlaBadge } from './SlaBadge'

const moment = (date: string | null) => (date ? formatDay(date, 'd MMM yyyy, HH:mm:ss') : '-')

const RATINGS: Record<number, { emoji: string; name: TextKey }> = {
  1: { emoji: '😢', name: 'globals.terms.poor' },
  2: { emoji: '😕', name: 'globals.terms.fair' },
  3: { emoji: '😊', name: 'globals.terms.good' },
  4: { emoji: '😃', name: 'globals.terms.great' },
  5: { emoji: '🤩', name: 'globals.terms.excellent' }
}

/** Information is what the system knows about the conversation, and the fields the office added to it. */
export function Information({
  conversation,
  attributes
}: {
  conversation: Conversation
  attributes: CustomAttribute[]
}) {
  const styles = useStyles()
  const rating = RATINGS[conversation.csat_rating ?? 0]
  return (
    <View style={styles.facts}>
      {conversation.inbox_name ? (
        <Fact label={t('globals.terms.inbox')}>
          <View style={styles.inbox}>
            <ChannelIcon channel={conversation.inbox_channel} />
            <Text align="right" style={styles.shrink}>
              {conversation.inbox_name}
            </Text>
          </View>
        </Fact>
      ) : null}
      {conversation.subject ? (
        <Fact label={t('globals.terms.subject')}>{conversation.subject}</Fact>
      ) : null}
      <Fact label={t('globals.terms.referenceNumber')}>{conversation.reference_number}</Fact>
      <Fact label={t('globals.terms.initiatedAt')}>{moment(conversation.created_at)}</Fact>
      <Fact
        label={t('globals.terms.firstReplyAt')}
        due={conversation.first_response_deadline_at}
        done={conversation.first_reply_at}
      >
        {moment(conversation.first_reply_at)}
      </Fact>
      <Fact
        label={t('globals.terms.lastReplyAt')}
        due={conversation.next_response_deadline_at}
        done={conversation.next_response_met_at}
      >
        {moment(conversation.last_reply_at)}
      </Fact>
      {conversation.closed_at ? (
        <Fact label={t('globals.terms.closedAt')}>{moment(conversation.closed_at)}</Fact>
      ) : null}
      {conversation.sla_policy_name ? (
        <Fact label={t('globals.terms.slaPolicy')}>{conversation.sla_policy_name}</Fact>
      ) : null}
      <Attributes
        uuid={conversation.uuid}
        attributes={attributes}
        values={conversation.custom_attributes}
      />
      {conversation.csat_responded_at && rating ? (
        <Fact label={t('globals.terms.csatRating')}>
          <View style={styles.inbox}>
            <Text size="lg">{rating.emoji}</Text>
            <Text>{t(rating.name)}</Text>
            <Text size="xs" color="mutedForeground" tabular>
              {conversation.csat_rating}/5
            </Text>
          </View>
        </Fact>
      ) : null}
      {conversation.csat_responded_at && conversation.csat_feedback ? (
        <Feedback text={conversation.csat_feedback} />
      ) : null}
    </View>
  )
}

function Fact({
  label,
  due,
  done = null,
  children
}: {
  label: string
  /** When it should have happened, for what has a deadline. */
  due?: string | null
  done?: string | null
  children: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={styles.fact}>
      <View style={styles.label}>
        <Text color="mutedForeground">{label}</Text>
        {due ? <SlaBadge due={due} done={done} /> : null}
      </View>
      <View style={styles.value}>
        {typeof children === 'string' ? (
          <Text align="right" selectable>
            {children}
          </Text>
        ) : (
          children
        )}
      </View>
    </View>
  )
}

const LONG_FEEDBACK = 160

function Feedback({ text }: { text: string }) {
  const styles = useStyles()
  const [all, setAll] = useState(false)
  const long = text.length > LONG_FEEDBACK
  return (
    <View style={styles.feedback}>
      <Text color="mutedForeground">{t('globals.terms.csatFeedback')}</Text>
      <Text selectable numberOfLines={long && !all ? 3 : undefined} style={styles.italic}>
        {text}
      </Text>
      {long ? (
        <Button
          variant="link"
          size="sm"
          label={t(all ? 'globals.messages.showLess' : 'globals.messages.showMore')}
          onPress={() => setAll(!all)}
          style={styles.more}
        />
      ) : null}
    </View>
  )
}

function ChannelIcon({ channel }: { channel: Channel }) {
  if (channel === 'whatsapp') return <WhatsAppIcon size={14} color="mutedForeground" />
  return (
    <Icon
      name={channel === 'livechat' ? 'chat-bubble-outline-rounded' : 'mail-outline-rounded'}
      size={14}
      color="mutedForeground"
    />
  )
}

const useStyles = createStyles(() => ({
  facts: { gap: space(3) },
  fact: { flexDirection: 'row', gap: space(4) },
  label: { flex: 2, gap: space(1) },
  value: { flex: 3, minWidth: 0, alignItems: 'flex-end' },
  inbox: { flexDirection: 'row', alignItems: 'center', gap: space(1.5), maxWidth: '100%' },
  shrink: { flexShrink: 1 },
  feedback: { gap: space(2) },
  italic: { fontFamily: fonts.italic },
  more: { alignSelf: 'flex-start' }
}))
