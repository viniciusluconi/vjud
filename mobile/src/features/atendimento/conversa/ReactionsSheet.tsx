import { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import { useAgentById } from '@/api/people'
import type { Reaction } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { fullName } from '@/lib/text'
import { useAgent } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { Text } from '@/ui/Text'
import type { OpenConversation } from './context'
import { groupReactions, officeName } from './messageActions'

interface Options {
  reactions: Reaction[]
  conversation: OpenConversation
  /** WhatsApp still takes a reaction to this message. */
  canReact: boolean
}

/** showReactions lists who reacted. It answers what to do about it: another reaction, or none. */
export const showReactions = (options: Options) =>
  present<'add' | 'remove'>((overlay) => <ReactionsSheet {...overlay} {...options} />)

function ReactionsSheet({
  visible,
  close,
  onClosed,
  reactions,
  conversation,
  canReact
}: OverlayProps<'add' | 'remove'> & Options) {
  const styles = useStyles()
  const [emoji, setEmoji] = useState('')
  const groups = groupReactions(reactions)
  const shown = reactions
    .filter((reaction) => !emoji || reaction.emoji === emoji)
    .sort((a, b) => b.at.localeCompare(a.at))

  const tab = (value: string, label: string, count: number) => {
    const selected = value === emoji || groups.length === 1
    return (
      <Pressable
        key={value}
        onPress={() => {
          haptics.selection()
          setEmoji(value)
        }}
        hitSlop={6}
        accessibilityRole="tab"
        accessibilityLabel={`${label}: ${count}`}
        accessibilityState={{ selected }}
        style={[styles.tab, selected && styles.tabOn]}
      >
        <Text color={selected ? 'foreground' : 'mutedForeground'} tabular>
          {`${label} ${count}`}
        </Text>
      </Pressable>
    )
  }

  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('conversation.reactions.title', { count: reactions.length }, reactions.length)}
    >
      <View style={styles.tabs} accessibilityRole="tablist">
        {canReact ? (
          <Pressable
            onPress={() => close('add')}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('conversation.message.react')}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
          >
            <Icon name="add-reaction-outline-rounded" size={20} color="mutedForeground" />
          </Pressable>
        ) : null}
        {groups.length > 1 ? tab('', t('conversation.reactions.all'), reactions.length) : null}
        {groups.map((group) => tab(group.emoji, group.emoji, group.count))}
      </View>
      <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.list}>
        {shown.map((reaction) => (
          <Person
            key={reaction.from + reaction.emoji}
            reaction={reaction}
            conversation={conversation}
            onRemove={canReact && reaction.from === 'agent' ? () => close('remove') : undefined}
          />
        ))}
      </ScrollView>
    </Sheet>
  )
}

function Person({
  reaction,
  conversation,
  onRemove
}: {
  reaction: Reaction
  conversation: OpenConversation
  onRemove?: () => void
}) {
  const styles = useStyles()
  const me = useAgent()?.id
  const agentById = useAgentById()
  const ofOffice = reaction.from === 'agent'
  const name = ofOffice
    ? officeName({ id: reaction.user_id, name: reaction.name }, me)
    : fullName(conversation.contact)
  const photo = ofOffice ? agentById(reaction.user_id)?.avatar_url : conversation.contact.avatar_url
  return (
    <Pressable
      onPress={onRemove}
      disabled={!onRemove}
      accessibilityRole={onRemove ? 'button' : undefined}
      accessibilityLabel={`${name}: ${reaction.emoji}`}
      accessibilityHint={onRemove ? t('app.thread.touchToRemove') : undefined}
      style={({ pressed }) => [styles.person, pressed && styles.pressed]}
    >
      <Avatar name={ofOffice ? reaction.name : name} uri={photo} size={40} />
      <View style={styles.name}>
        <Text size="15" numberOfLines={1}>
          {name}
        </Text>
        {onRemove ? (
          <Text size="13" color="mutedForeground">
            {t('app.thread.touchToRemove')}
          </Text>
        ) : null}
      </View>
      <Text allowFontScaling={false} style={styles.emoji}>
        {reaction.emoji}
      </Text>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space(2),
    paddingHorizontal: space(4),
    paddingTop: space(3),
    paddingBottom: space(3),
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  tab: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: space(3),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.input
  },
  tabOn: { borderColor: 'transparent', backgroundColor: colors.chatSelected },
  list: { paddingHorizontal: space(2.5), paddingVertical: space(2) },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 52,
    paddingHorizontal: space(2),
    paddingVertical: space(1.5),
    borderRadius: 12,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  name: { flex: 1, minWidth: 0 },
  emoji: { fontSize: 22, lineHeight: 28 }
}))
