import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { FlatList, Pressable, View } from 'react-native'

import { api } from '@/api/client'
import { agentsQuery, teamsQuery } from '@/api/people'
import type { ConversationResult, CursorPage, MacroCompact } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { fullName, oneLine } from '@/lib/text'
import { useDebounced } from '@/lib/useDebounced'
import { shortcutName } from '@/shared/atendimento'
import { createStyles, greyFill, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { Text } from '@/ui/Text'
import { foldText } from '@web/viajud/text'
import { findTrigger, type Trigger } from './editing'
import { findReplies, macroTextQuery } from './macros'
import { Panel } from './Panel'
import { fromHtml, mentionToken, referenceToken, type Token } from './text'
import type { Composer } from './useComposer'

const LIMIT = 10
const MIN_REFERENCE = 3

/**
 * Suggestions opens over the field while something with "/", "@" or "#" is being written: quick replies, who to
 * mention and other conversations.
 */
export function Suggestions({ composer }: { composer: Composer }) {
  const { content, selection, kind } = composer
  const trigger = findTrigger(content.text, selection, {
    note: kind === 'private_note',
    tokens: content.tokens
  })
  if (!trigger) return null
  if (trigger.kind === '/') return <Replies composer={composer} trigger={trigger} />
  if (trigger.kind === '@') return <People composer={composer} trigger={trigger} />
  return <Conversations composer={composer} trigger={trigger} />
}

interface Props {
  composer: Composer
  trigger: Trigger
}

function Options<T>({
  data,
  keyOf,
  children
}: {
  data: T[]
  keyOf: (item: T) => string
  children: (item: T) => ReactNode
}) {
  const styles = useStyles()
  return (
    <FlatList
      data={data}
      keyExtractor={keyOf}
      keyboardShouldPersistTaps="always"
      alwaysBounceVertical={false}
      contentContainerStyle={styles.list}
      renderItem={({ item }) => <>{children(item)}</>}
    />
  )
}

function Option({
  onPress,
  label,
  children,
  row
}: {
  onPress: () => void
  label: string
  children: ReactNode
  row?: boolean
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.option, row && styles.row, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  )
}

const Nothing = ({ children }: { children: string }) => {
  const styles = useStyles()
  return (
    <Text color="mutedForeground" style={styles.nothing}>
      {children}
    </Text>
  )
}

// ---------------------------------------------------------------- "/"

function Replies({ composer, trigger }: Props) {
  const styles = useStyles()
  const { macros } = composer.place
  const { data } = useQuery({
    queryKey: ['respostas-rapidas', macros, trigger.query],
    queryFn: () => findReplies(macros, trigger.query),
    placeholderData: keepPreviousData
  })
  if (!data) return null
  if (!data.length) {
    // What was typed after the slash is not a shortcut.
    if (trigger.query) return null
    return (
      <Panel title={t('quickReply.title')}>
        <View style={styles.empty}>
          <Text>{t('quickReply.empty')}</Text>
          <Text color="mutedForeground">{t('quickReply.emptyHelp')}</Text>
        </View>
      </Panel>
    )
  }
  return (
    <Panel title={t('quickReply.title')}>
      <Options data={data} keyOf={(reply) => String(reply.id)}>
        {(reply) => <Reply reply={reply} onPress={() => void composer.pickMacro(reply, trigger)} />}
      </Options>
    </Panel>
  )
}

function Reply({ reply, onPress }: { reply: MacroCompact; onPress: () => void }) {
  const { data: html } = useQuery(macroTextQuery(reply.id))
  const preview = html ? oneLine(fromHtml(html, { rich: false }).text) : ''
  const shortcut = `/${shortcutName(reply)}`
  return (
    <Option onPress={onPress} label={[shortcut, preview].filter(Boolean).join(': ')}>
      <Text weight="semibold" numberOfLines={1}>
        {shortcut}
      </Text>
      <Text color="mutedForeground" numberOfLines={1}>
        {preview}
      </Text>
    </Option>
  )
}

// ---------------------------------------------------------------- "@"

interface Person {
  key: string
  name: string
  token: Token
  team: boolean
  photo?: string | null
  emoji?: string | null
}

function People({ composer, trigger }: Props) {
  const styles = useStyles()
  const { data: agents } = useQuery(agentsQuery)
  const { data: teams } = useQuery(teamsQuery)
  if (!agents && !teams) return null

  const people: Person[] = [
    ...(agents ?? [])
      .filter((agent) => agent.type === 'agent' && agent.enabled)
      .map((agent) => ({
        key: `agent-${agent.id}`,
        name: fullName(agent),
        token: mentionToken({ id: agent.id, type: 'agent' }, fullName(agent)),
        team: false,
        photo: agent.avatar_url
      })),
    ...(teams ?? []).map((team) => ({
      key: `team-${team.id}`,
      name: team.name,
      token: mentionToken({ id: team.id, type: 'team' }, team.name),
      team: true,
      emoji: team.emoji
    }))
  ]
  const term = foldText(trigger.query.trim())
  const found = people.filter(({ name }) => foldText(name).includes(term)).slice(0, LIMIT)
  if (!found.length) {
    // A sentence after the "@" is not a name.
    if (/\s/.test(trigger.query)) return null
    return (
      <Panel>
        <Nothing>{t('globals.messages.noResultsFound')}</Nothing>
      </Panel>
    )
  }
  return (
    <Panel>
      <Options data={found} keyOf={(person) => person.key}>
        {({ name, token, team, photo, emoji }) => {
          const type = team ? t('globals.terms.team', 1) : t('globals.terms.agent', 1)
          return (
            <Option
              row
              label={`${name}, ${type}`}
              onPress={() => composer.insert(`${token.text} `, token, trigger)}
            >
              {team ? (
                <Text size="lg" style={styles.emoji}>
                  {emoji || '👥'}
                </Text>
              ) : (
                <Avatar name={name} uri={photo} size={30} />
              )}
              <Text size="base" numberOfLines={1} style={styles.name}>
                {name}
              </Text>
              <Text size="xs" color="mutedForeground">
                {type}
              </Text>
            </Option>
          )
        }}
      </Options>
    </Panel>
  )
}

// ---------------------------------------------------------------- "#"

function Conversations({ composer, trigger }: Props) {
  const number = useDebounced(trigger.query)
  const enough = number.length >= MIN_REFERENCE
  const { data } = useQuery({
    queryKey: ['conversa-por-numero', number],
    queryFn: async ({ signal }) => {
      const { results } = await api.get<CursorPage<ConversationResult>>(
        '/api/v1/search/conversations',
        { query: { query: number, page_size: LIMIT }, signal }
      )
      // The search also finds the number inside other things.
      return results.filter((conversation) => conversation.reference_number === number)
    },
    enabled: enough
  })
  if (trigger.query.length < MIN_REFERENCE) {
    return (
      <Panel>
        <Nothing>{t('search.minQueryLength', { length: MIN_REFERENCE })}</Nothing>
      </Panel>
    )
  }
  if (!data) return null
  if (!data.length) {
    return (
      <Panel>
        <Nothing>{t('globals.messages.noResultsFound')}</Nothing>
      </Panel>
    )
  }
  return (
    <Panel>
      <Options data={data} keyOf={(conversation) => conversation.uuid}>
        {({ uuid, reference_number: reference, subject, contact }) => {
          const token = referenceToken(uuid, reference)
          const about = subject || fullName(contact)
          return (
            <Option
              label={[token.text, about].filter(Boolean).join(', ')}
              onPress={() => composer.insert(`${token.text} `, token, trigger)}
            >
              <Text weight="medium">{token.text}</Text>
              {about ? (
                <Text color="mutedForeground" numberOfLines={1}>
                  {about}
                </Text>
              ) : null}
            </Option>
          )
        }}
      </Options>
    </Panel>
  )
}

const useStyles = createStyles((colors) => ({
  list: { padding: space(1.5) },
  // The corners follow the panel's, which is 6 around it.
  option: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: space(2.5),
    paddingVertical: space(2),
    borderRadius: 20,
    borderCurve: 'continuous'
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: space(3) },
  pressed: { backgroundColor: greyFill(colors) },
  name: { flex: 1 },
  emoji: { width: 30, textAlign: 'center' },
  nothing: { paddingHorizontal: space(4), paddingVertical: space(3.5) },
  empty: { gap: 2, paddingHorizontal: space(4), paddingBottom: space(4) }
}))
