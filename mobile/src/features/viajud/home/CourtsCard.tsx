import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import type { Periods, ViajudHome } from '@/api/types/viajud'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { routes } from '@/navigation/routes'
import { createStyles, greyFill, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Group } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { useViajudAgent } from '../agent'
import { Hold } from '../components/Hold'
import { useCourts } from '../courts'
import { count } from '../format'
import { courtStatus } from '../status'
import { useListRefresh } from '../useListRefresh'
import { Section } from './Section'

/** CourtsCard is each court with an access: how its list is, what is pending there and what was settled. */
export function CourtsCard({ done }: { done: ViajudHome['cumpridas']['por_sistema'] }) {
  const { activeDesks } = useCourts()
  return (
    <Section title={t('viajud.home.courts')}>
      <Group>
        {activeDesks.map(({ id }) => (
          <Court key={id} id={id} done={done[id]} />
        ))}
      </Group>
    </Section>
  )
}

function Court({ id, done }: { id: string; done: Periods | undefined }) {
  const styles = useStyles()
  const courts = useCourts()
  const { canWrite } = useViajudAgent()
  const { asking, refreshSystem } = useListRefresh()
  const { labelOf, totalOf, isBusy } = courts
  const status = courtStatus(id, courts, useToday())
  return (
    <Pressable
      onPress={() => router.navigate(routes.notices(id))}
      accessible={false}
      style={({ pressed }) => [styles.court, pressed && styles.pressed]}
    >
      <View style={styles.row}>
        <View style={styles.about} accessible accessibilityRole="button">
          <Text size="base">{labelOf(id)}</Text>
          {status ? (
            <View style={styles.status}>
              {status.busy ? <Spinner size={14} color="mutedForeground" /> : null}
              <Text
                weight={status.color ? 'medium' : 'normal'}
                color={status.color ?? 'mutedForeground'}
                style={styles.shrink}
              >
                {status.text}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.pending} accessible>
          <Text size="lg" weight="semibold" tabular>
            {count(totalOf(id))}
          </Text>
          <Text size="12" color="mutedForeground">
            {t('viajud.home.pendingShort')}
          </Text>
        </View>
        {canWrite ? (
          <Hold>
            <IconButton
              icon="refresh-rounded"
              label={`${t('viajud.list.refresh')} · ${labelOf(id)}`}
              size="icon-sm"
              variant="secondary"
              loading={asking}
              disabled={isBusy(id)}
              onPress={() => void refreshSystem(id)}
            />
          </Hold>
        ) : null}
      </View>
      {status?.more ? <Detail>{status.more}</Detail> : null}
      {status?.next ? <Detail>{`${t('viajud.list.next')} ${status.next}`}</Detail> : null}
      {done?.mes || done?.semana ? (
        <Detail>
          {t('app.viajud.home.settled', {
            today: count(done.hoje),
            week: count(done.semana),
            month: count(done.mes)
          })}
        </Detail>
      ) : null}
    </Pressable>
  )
}

const Detail = ({ children }: { children: string }) => (
  <Text size="xs" color="mutedForeground" numberOfLines={3}>
    {children}
  </Text>
)

const useStyles = createStyles((colors) => ({
  court: { paddingHorizontal: space(4), paddingVertical: space(3) },
  pressed: { backgroundColor: greyFill(colors) },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  about: { flex: 1, minWidth: 0 },
  status: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  shrink: { flexShrink: 1 },
  pending: { alignItems: 'flex-end' }
}))
