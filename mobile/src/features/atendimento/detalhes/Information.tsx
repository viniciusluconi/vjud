import { useState } from 'react'
import { View } from 'react-native'

import type { Conversation, CustomAttribute } from '@/api/types/atendimento'
import { DataRow } from '@/features/contatos/DataRow'
import { t } from '@/i18n'
import { formatDay } from '@/lib/dates'
import { createStyles, space } from '@/theme'
import { fonts } from '@/theme/typography'
import { Button } from '@/ui/Button'
import { Group } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { ChannelIcon } from '../ChannelIcon'
import { Rating } from '../conversa/Survey'
import { AttributeRow } from './Attributes'
import { SlaBadge } from './SlaBadge'

const moment = (date: string | null) => (date ? formatDay(date, 'd MMM yyyy, HH:mm:ss') : '-')

/** Information is what the system knows about the conversation, and the fields the office added to it. */
export function Information({
  conversation,
  attributes
}: {
  conversation: Conversation
  attributes: CustomAttribute[]
}) {
  const styles = useStyles()
  const {
    first_response_deadline_at: firstDue,
    next_response_deadline_at: nextDue,
    csat_responded_at: rated
  } = conversation
  return (
    <Group title={t('conversation.sidebar.information')}>
      {conversation.inbox_name ? (
        <DataRow label={t('globals.terms.inbox')}>
          <View style={styles.inbox}>
            <ChannelIcon channel={conversation.inbox_channel} />
            <Text size="base" color="mutedForeground" style={styles.shrink}>
              {conversation.inbox_name}
            </Text>
          </View>
        </DataRow>
      ) : null}
      {conversation.subject ? (
        <DataRow label={t('globals.terms.subject')}>{conversation.subject}</DataRow>
      ) : null}
      <DataRow label={t('globals.terms.referenceNumber')}>{conversation.reference_number}</DataRow>
      <DataRow label={t('globals.terms.initiatedAt')}>{moment(conversation.created_at)}</DataRow>
      <DataRow
        label={t('globals.terms.firstReplyAt')}
        note={firstDue && <SlaBadge due={firstDue} done={conversation.first_reply_at} />}
      >
        {moment(conversation.first_reply_at)}
      </DataRow>
      <DataRow
        label={t('globals.terms.lastReplyAt')}
        note={nextDue && <SlaBadge due={nextDue} done={conversation.next_response_met_at} />}
      >
        {moment(conversation.last_reply_at)}
      </DataRow>
      {conversation.closed_at ? (
        <DataRow label={t('globals.terms.closedAt')}>{moment(conversation.closed_at)}</DataRow>
      ) : null}
      {conversation.sla_policy_name ? (
        <DataRow label={t('globals.terms.slaPolicy')}>{conversation.sla_policy_name}</DataRow>
      ) : null}
      {attributes.map((attribute) => (
        <AttributeRow
          key={attribute.id}
          uuid={conversation.uuid}
          attribute={attribute}
          value={conversation.custom_attributes?.[attribute.key]}
        />
      ))}
      {rated && conversation.csat_rating ? (
        <DataRow label={t('globals.terms.csatRating')}>
          <Rating value={conversation.csat_rating} />
        </DataRow>
      ) : null}
      {rated && conversation.csat_feedback ? <Feedback text={conversation.csat_feedback} /> : null}
    </Group>
  )
}

const LONG_FEEDBACK = 160

function Feedback({ text }: { text: string }) {
  const styles = useStyles()
  const [all, setAll] = useState(false)
  const long = text.length > LONG_FEEDBACK
  return (
    <View style={styles.feedback}>
      <Text size="base">{t('globals.terms.csatFeedback')}</Text>
      <Text
        size="base"
        color="mutedForeground"
        selectable
        numberOfLines={long && !all ? 3 : undefined}
        style={styles.italic}
      >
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

const useStyles = createStyles(() => ({
  inbox: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  shrink: { flexShrink: 1 },
  feedback: { gap: space(1), paddingHorizontal: space(5), paddingVertical: space(3) },
  italic: fonts.italic,
  more: { alignSelf: 'flex-start' }
}))
