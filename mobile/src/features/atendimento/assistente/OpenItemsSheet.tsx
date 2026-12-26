import { useQuery } from '@tanstack/react-query'
import { Fragment } from 'react'
import { Pressable, View } from 'react-native'

import type { AIThreadMessage, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { useToday } from '@/lib/clock'
import { isAwaitingTeam, quoteText, threadMeta } from '@/shared/atendimento'
import { createStyles, greyFill, space } from '@/theme'
import { BLOCK_RADIUS } from '@/ui/Card'
import { present, type OverlayProps } from '@/ui/overlay'
import { SectionLabel } from '@/ui/rows'
import { Sheet } from '@/ui/Sheet'
import { SheetScroll } from '@/ui/SheetFrame'
import { EmptyState, QueryView } from '@/ui/states'
import { Text } from '@/ui/Text'
import { kindColor, kindLabel, whenText } from './thread'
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
            <SheetScroll contentContainerStyle={styles.blocks}>
              <Block title={t('aiThread.open.awaiting')} items={awaiting} onChoose={close} />
              <Block title={t('aiThread.open.scheduled')} items={scheduled} onChoose={close} />
            </SheetScroll>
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

function Block({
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
    <View>
      <SectionLabel>{title}</SectionLabel>
      <View style={styles.block}>
        {items.map((item, index) => (
          <Fragment key={item.uuid}>
            {index ? <View style={styles.line} /> : null}
            <Item item={item} onPress={() => onChoose(item.uuid)} />
          </Fragment>
        ))}
      </View>
    </View>
  )
}

/** Item is what waits: the client it is about, what it is and when, and what it says. */
function Item({ item, onPress }: { item: AIThreadMessage; onPress: () => void }) {
  const styles = useStyles()
  const today = useToday()
  const { contact, subject } = threadMeta(item)
  const scheduled = item.kind === 'schedule'
  const kind = kindLabel(item)
  const name = contact?.name || contact?.phone
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
    >
      <Icon name={ICONS[item.kind] ?? 'chat-outline-rounded'} size={22} color={kindColor(item)} />
      <View style={styles.body}>
        <Text size="base" numberOfLines={1}>
          {name || kind}
        </Text>
        <Text size="xs" color="mutedForeground" tabular>
          {name && kind ? (
            <>
              <Text size="xs" weight="semibold" color={kindColor(item)}>
                {kind}
              </Text>
              {' · '}
            </>
          ) : null}
          {whenText(scheduled ? item.due_at : item.created_at, today)}
        </Text>
        <Text size="xs" color="mutedForeground" numberOfLines={2}>
          {(scheduled && subject) || quoteText(item)}
        </Text>
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  blocks: { gap: space(6), paddingHorizontal: space(4), paddingTop: space(2) },
  block: {
    overflow: 'hidden',
    borderRadius: BLOCK_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  },
  item: {
    flexDirection: 'row',
    gap: space(3.5),
    paddingHorizontal: space(4),
    paddingVertical: space(3)
  },
  pressed: { backgroundColor: greyFill(colors) },
  body: { flex: 1, minWidth: 0 },
  line: {
    height: 0.5,
    marginLeft: space(4) + 22 + space(3.5),
    marginRight: space(4),
    backgroundColor: colors.border
  }
}))
