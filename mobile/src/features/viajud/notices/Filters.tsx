import { View } from 'react-native'

import type { ViajudCase } from '@/api/types/viajud'
import { t } from '@/i18n'
import { countNotices, FILTERS, inSituation, type NoticeRow } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { SearchField } from '@/ui/Input'
import { Text } from '@/ui/Text'
import { ChipRow } from '../components/ChipRow'
import { isArranged, isFiltered, showEverything, useDesk } from './desk'
import { openOptions } from './options'

/** Search is the field to look for a case in the list, beside the button of its order and situations. */
export function Search({ system, items }: { system: string; items: ViajudCase[] }) {
  const styles = useStyles()
  const search = useDesk((desk) => desk.search)
  const arranged = useDesk(isArranged)
  return (
    <View style={styles.search}>
      <SearchField
        value={search}
        onChangeText={(text) => useDesk.setState({ search: text })}
        placeholder={t('globals.terms.search')}
        accessibilityLabel={t('viajud.notices.search')}
        style={styles.field}
      />
      <IconButton
        icon="tune-rounded"
        label={t(arranged ? 'app.viajud.notices.optionsChanged' : 'app.viajud.notices.options')}
        // Painted while the list is not as it starts, as the filter of the iPhone's own Mail.
        variant={arranged ? 'default' : 'secondary'}
        onPress={() => openOptions(system, items)}
        style={styles.options}
      />
    </View>
  )
}

/** Filters is a chip for each state the list has cases in, with how many notices. */
export function Filters({ items, userId }: { items: ViajudCase[]; userId: number }) {
  const { filter: chosen, situations } = useDesk()
  const listed = items.filter((item) => inSituation(item, situations))
  return (
    <ChipRow
      items={FILTERS.map(({ id, test }) => ({
        value: id,
        label: t(`viajud.filter.${id}`),
        count: countNotices(
          listed.filter((item) => test(item, userId)),
          situations
        )
      })).filter(({ value, count }) => value === 'todas' || value === chosen || count)}
      value={chosen}
      onChange={(filter) => useDesk.setState({ filter })}
    />
  )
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

const useStyles = createStyles(() => ({
  search: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  field: { flex: 1 },
  // As tall as the field.
  options: { width: 44, height: 44 },
  count: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 28,
    columnGap: space(4)
  }
}))
