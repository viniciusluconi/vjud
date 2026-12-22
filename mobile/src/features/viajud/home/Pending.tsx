import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import type { NoticeFilter, ViajudHome } from '@/api/types/viajud'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { routes } from '@/navigation/routes'
import { createStyles, radius, space, type ColorName } from '@/theme'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { useCourts } from '../courts'
import { count } from '../format'
import { Dot } from './Dot'

// What needs attention first, then the normal path of the work.
const LINES = [
  ['erro', 'destructive'],
  ['conferir', 'warning'],
  ['novas', 'primary'],
  ['andamento', 'mutedForeground'],
  ['prontas', 'success'],
  ['sem_peca', 'mutedForeground'],
  ['minhas', 'mutedForeground']
] as const satisfies [NoticeFilter, ColorName][]

/** Pending is how the notices on the lists are, with the way to each court's list already filtered. */
export function Pending({ pending }: { pending: ViajudHome['pendentes'] }) {
  return (
    <Card title={t('viajud.home.situation')}>
      {LINES.map(([filter, color]) => (
        <Line key={filter} filter={filter} color={color} group={pending[filter]} />
      ))}
    </Card>
  )
}

function Line({
  filter,
  color,
  group
}: {
  filter: NoticeFilter
  color: ColorName
  group: ViajudHome['pendentes'][NoticeFilter] | undefined
}) {
  const styles = useStyles()
  const { labelOf } = useCourts()
  const total = group?.total ?? 0
  const courts = Object.entries(group?.por_sistema ?? {})
  const name = t(`viajud.filter.${filter}`)
  const open = (system: string) => router.navigate(routes.notices(system, filter))
  // With one court the line itself opens its list; with more, each has its own button under it.
  const only = courts.length === 1 ? courts[0]![0] : null
  return (
    <>
      <Pressable
        onPress={only ? () => open(only) : undefined}
        accessibilityRole={only ? 'button' : 'text'}
        accessibilityLabel={`${name}: ${count(total)}`}
        style={({ pressed }) => [styles.line, only && pressed && styles.pressed]}
      >
        <Dot size={8} color={total ? color : 'border'} />
        <Text
          color={total ? 'foreground' : 'mutedForeground'}
          numberOfLines={1}
          style={styles.name}
        >
          {name}
        </Text>
        <Text weight="semibold" tabular color={total ? 'foreground' : 'mutedForeground'}>
          {count(total)}
        </Text>
        <View style={!only && styles.hidden}>
          <Icon name="chevron-right-rounded" size={16} color="mutedForeground" />
        </View>
      </Pressable>
      {courts.length > 1 ? (
        <View style={styles.courts}>
          {courts.map(([system, amount]) => (
            <Button
              key={system}
              size="xs"
              variant="secondary"
              label={labelOf(system)}
              count={count(amount)}
              accessibilityLabel={`${name}, ${labelOf(system)}: ${count(amount)}`}
              onPress={() => open(system)}
            />
          ))}
        </View>
      ) : null}
    </>
  )
}

const useStyles = createStyles((colors) => ({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2.5),
    minHeight: 40,
    marginHorizontal: -space(2),
    paddingHorizontal: space(2),
    borderRadius: radius.xl,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  name: { flex: 1 },
  hidden: { opacity: 0 },
  courts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(1.5),
    paddingLeft: space(4),
    paddingBottom: space(2)
  }
}))
