import { useRef, type ComponentRef } from 'react'
import { ScrollView, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native'

import type { NoticeFilter, ViajudCase } from '@/api/types/viajud'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import {
  countNotices,
  FILTERS,
  inSituation,
  isEproc,
  SITUATIONS,
  type NoticeRow,
  type Situation
} from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { SearchField } from '@/ui/Input'
import { Text } from '@/ui/Text'
import { isArranged, isFiltered, showEverything, useDesk } from './desk'
import { openOptions } from './OptionsSheet'

/** Search is the field to look for a case in the list, beside the button of its order and situations. */
export function Search({ system, items }: { system: string; items: ViajudCase[] }) {
  const styles = useStyles()
  const desk = useDesk()
  const countIn = (situation: Situation) =>
    countNotices(
      items.filter((item) => inSituation(item, [situation])),
      [situation]
    )
  return (
    <View style={styles.search}>
      <SearchField
        value={desk.search}
        onChangeText={(search) => useDesk.setState({ search })}
        placeholder={t('viajud.notices.search')}
        style={styles.field}
      />
      <IconButton
        icon="tune-rounded"
        label={t(
          isArranged(desk) ? 'app.viajud.notices.optionsChanged' : 'app.viajud.notices.options'
        )}
        variant="outline"
        onPress={() =>
          openOptions({
            software: isEproc(system) ? 'eproc' : 'projudi',
            counts: Object.fromEntries(
              SITUATIONS.map((situation) => [situation, countIn(situation)])
            ) as Record<Situation, number>
          })
        }
      >
        {isArranged(desk) ? <View style={styles.mark} /> : null}
      </IconButton>
    </View>
  )
}

// How much of the filter before the chosen one stays in sight.
const PEEK = space(10)

/** Filters is a button for each state the list has cases in, with how many notices. */
export function Filters({ items, userId }: { items: ViajudCase[]; userId: number }) {
  const styles = useStyles()
  const { filter: chosen, situations } = useDesk()
  const { width } = useWindowDimensions()
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null)
  const listed = items.filter((item) => inSituation(item, situations))
  const shown = FILTERS.map(({ id, test }) => ({
    id,
    count: countNotices(
      listed.filter((item) => test(item, userId)),
      situations
    )
  })).filter(({ id, count }) => id === 'todas' || id === chosen || count)
  // The filter of a link may be past the edge of the screen.
  const show = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    if (layout.x + layout.width < width - PEEK) return
    scroller.current?.scrollTo({ x: layout.x - PEEK, animated: false })
  }
  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollsToTop={false}
      keyboardShouldPersistTaps="handled"
      style={styles.filters}
      contentContainerStyle={styles.filtersContent}
    >
      {shown.map(({ id, count }) => (
        <View key={id} onLayout={id === chosen ? show : undefined}>
          <Button
            size="sm"
            variant={id === chosen ? 'default' : 'secondary'}
            label={t(`viajud.filter.${id}`)}
            count={count}
            selected={id === chosen}
            onPress={() => choose(id)}
          />
        </View>
      ))}
    </ScrollView>
  )
}

function choose(filter: NoticeFilter) {
  haptics.selection()
  useDesk.setState({ filter })
}

/** CountLine is how much the filters let through, with the way back to the whole list. */
export function CountLine({ cases }: { cases: { rows: NoticeRow[] }[] }) {
  const styles = useStyles()
  const filtered = useDesk(isFiltered)
  const notices = cases.reduce((total, { rows }) => total + rows.length, 0)
  const text = t('viajud.count.notices', { count: notices }, notices)
  return (
    <View style={styles.count}>
      <Text color="mutedForeground">
        {cases.length < notices
          ? t('viajud.count.inCases', { notices: text, count: cases.length }, cases.length)
          : text}
      </Text>
      {filtered ? (
        <Button
          size="xs"
          variant="link"
          label={t('globals.messages.clearFilters')}
          onPress={showEverything}
        />
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  search: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  field: { flex: 1 },
  mark: {
    position: 'absolute',
    top: 1,
    right: 1,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.card,
    backgroundColor: colors.primary
  },
  filters: { flexGrow: 0, marginHorizontal: -space(4) },
  filtersContent: { gap: space(1.5), paddingHorizontal: space(4) },
  count: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    minHeight: 28,
    columnGap: space(4)
  }
}))
