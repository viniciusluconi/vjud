import { useQuery } from '@tanstack/react-query'
import { Pressable, ScrollView, View } from 'react-native'

import type { AIThreadMessage, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { isAwaitingTeam, quoteText, threadMeta } from '@/shared/atendimento'
import { createStyles, radius, space } from '@/theme'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { EmptyState, QueryView } from '@/ui/states'
import { Text } from '@/ui/Text'
import { kindLabel, whenText } from './thread'
import { openItemsQuery } from './threads'

/** chooseOpenItem lists what waits in a thread. It gives the message to go to, or undefined. */
export const chooseOpenItem = (assistant: number) =>
  present<UUID>((overlay) => <OpenItemsSheet {...overlay} assistant={assistant} />)

function OpenItemsSheet({
  visible,
  close,
  onClosed,
  assistant
}: OverlayProps<UUID> & { assistant: number }) {
  const styles = useStyles()
  const query = useQuery({ ...openItemsQuery(assistant), staleTime: 0 })
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('aiThread.open.title')}
    >
      <QueryView query={query}>
        {(items) => {
          const awaiting = items.filter(isAwaitingTeam).sort((a, b) => a.id - b.id)
          const scheduled = items
            .filter(({ kind }) => kind === 'schedule')
            .sort((a, b) => Date.parse(a.due_at ?? '') - Date.parse(b.due_at ?? ''))
          return awaiting.length || scheduled.length ? (
            <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.list}>
              <Group title={t('aiThread.open.awaiting')} items={awaiting} onChoose={close} />
              <Group title={t('aiThread.open.scheduled')} items={scheduled} onChoose={close} />
            </ScrollView>
          ) : (
            <EmptyState icon="checklist-rounded" title={t('aiThread.open.empty')} />
          )
        }}
      </QueryView>
    </Sheet>
  )
}

const ICONS: Partial<Record<AIThreadMessage['kind'], IconName>> = {
  confirm: 'send-outline-rounded',
  schedule: 'event-upcoming-outline-rounded'
}

function Group({
  title,
  items,
  onChoose
}: {
  title: string
  items: AIThreadMessage[]
  onChoose: (uuid: UUID) => void
}) {
  const styles = useStyles()
  if (!items.length) return null
  return (
    <>
      <Text size="xs" weight="medium" color="mutedForeground" style={styles.title}>
        {title}
      </Text>
      {items.map((item) => {
        const { contact, subject } = threadMeta(item)
        const scheduled = item.kind === 'schedule'
        return (
          <Pressable
            key={item.uuid}
            onPress={() => onChoose(item.uuid)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <Icon name={ICONS[item.kind] ?? 'chat-outline-rounded'} size={20} color="primary" />
            <View style={styles.body}>
              <View style={styles.line}>
                <Text weight="medium" numberOfLines={1} style={styles.name}>
                  {[kindLabel(item), contact?.name || contact?.phone].filter(Boolean).join(' · ')}
                </Text>
                <Text size="xs" color="mutedForeground" tabular style={styles.time}>
                  {whenText(scheduled ? item.due_at : item.created_at)}
                </Text>
              </View>
              <Text size="xs" color="mutedForeground" numberOfLines={2}>
                {(scheduled && subject) || quoteText(item)}
              </Text>
            </View>
          </Pressable>
        )
      })}
    </>
  )
}

const useStyles = createStyles((colors) => ({
  list: { paddingHorizontal: space(2), paddingTop: space(1) },
  title: { paddingHorizontal: space(2.5), paddingTop: space(3), paddingBottom: space(1) },
  item: {
    flexDirection: 'row',
    gap: space(3),
    paddingHorizontal: space(2.5),
    paddingVertical: space(2.5),
    borderRadius: radius.lg,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  body: { flex: 1, minWidth: 0 },
  line: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space(2)
  },
  name: { flexShrink: 1 },
  time: { flexShrink: 0 }
}))
