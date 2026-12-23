import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import type { NoticeFilter, ViajudHome } from '@/api/types/viajud'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { routes } from '@/navigation/routes'
import { createStyles, greyFill, space, type ColorName } from '@/theme'
import { touched } from '@/ui/anchor'
import { showMenu } from '@/ui/menus'
import { Group } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { useCourts } from '../courts'
import { count } from '../format'
import { Lines } from './Lines'
import { Section } from './Section'
import { TILE, Tile } from './Tile'

// What needs attention first, then the normal path of the work.
const LINES = [
  ['erro', 'warning-rounded', 'destructive'],
  ['conferir', 'fact-check-outline-rounded', 'warning'],
  ['novas', 'mail-outline-rounded', 'primary'],
  ['andamento', 'schedule-rounded', 'mutedForeground'],
  ['prontas', 'description-outline-rounded', 'success'],
  ['sem_peca', 'draft-outline-rounded', 'mutedForeground'],
  ['minhas', 'person-rounded', 'mutedForeground']
] as const satisfies [NoticeFilter, IconName, ColorName][]

const GAP = space(3)

/** Pending is how the notices on the lists are, with the way to each court's list already filtered. */
export function Pending({ pending }: { pending: ViajudHome['pendentes'] }) {
  return (
    <Section title={t('viajud.home.situation')}>
      <Group>
        <Lines from={space(4) + TILE + GAP}>
          {LINES.map(([filter, icon, color]) => (
            <Line key={filter} filter={filter} icon={icon} color={color} group={pending[filter]} />
          ))}
        </Lines>
      </Group>
    </Section>
  )
}

function Line({
  filter,
  icon,
  color,
  group
}: {
  filter: NoticeFilter
  icon: IconName
  color: ColorName
  group: ViajudHome['pendentes'][NoticeFilter] | undefined
}) {
  const styles = useStyles()
  const { labelOf, desks } = useCourts()
  const total = group?.total ?? 0
  const placeOf = (system: string) => desks.findIndex(({ id }) => id === system)
  const courts = Object.entries(group?.por_sistema ?? {}).sort(
    ([one], [other]) => placeOf(one) - placeOf(other)
  )
  const name = t(`viajud.filter.${filter}`)
  const open = (system: string) => router.navigate(routes.notices(system, filter))
  // With one court the line leads to its list; with more, it asks which.
  const choose = () =>
    courts.length === 1
      ? open(courts[0]![0])
      : void showMenu({
          title: name,
          items: courts.map(([system, amount]) => ({
            label: labelOf(system),
            hint: t('viajud.count.notices', { count: count(amount) }, amount),
            onPress: () => open(system)
          }))
        })
  return (
    <Pressable
      onPress={(event) => {
        touched(event)
        choose()
      }}
      disabled={!courts.length}
      accessibilityRole={courts.length ? 'button' : 'text'}
      accessibilityLabel={`${name}: ${count(total)}`}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
    >
      <Tile icon={icon} color={total ? color : undefined} />
      <Text size="base" color={total ? 'foreground' : 'mutedForeground'} style={styles.name}>
        {name}
      </Text>
      <Text size="base" color="mutedForeground" tabular>
        {count(total)}
      </Text>
      <View style={!courts.length && styles.hidden}>
        <Icon
          name={courts.length > 1 ? 'unfold-more-rounded' : 'chevron-right-rounded'}
          size={14}
          color="mutedForeground"
        />
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
    minHeight: 52,
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  pressed: { backgroundColor: greyFill(colors) },
  name: { flex: 1 },
  hidden: { opacity: 0 }
}))
