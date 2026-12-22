import { useState } from 'react'
import { View } from 'react-native'

import { t } from '@/i18n'
import { isoDayToBR } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { Bars } from './Bars'
import { Dot } from './Dot'
import { NumbersTable } from './NumbersTable'
import { SERIES, type Day } from './series'

const TABLE_HEIGHT = 400

/** Chart is what was settled in each of the last days, as bars or as a table. */
export function Chart({ series }: { series: Day[] }) {
  const styles = useStyles()
  const [asTable, setAsTable] = useState(false)
  const days = series.length
  if (!series.some((day) => day.peticoes || day.renuncias)) {
    return (
      <Card title={t('viajud.home.chart.title')}>
        <EmptyState
          icon="task-outline-rounded"
          title={t('viajud.home.chart.empty', { days })}
          description={t('viajud.home.chart.emptyDescription')}
        />
      </Card>
    )
  }
  return (
    <Card
      title={t('viajud.home.chart.title')}
      actions={
        <View style={styles.actions}>
          <Text size="xs" color="mutedForeground">
            {t('viajud.home.chart.period', { days })}
          </Text>
          <Button
            size="xs"
            variant="outline"
            label={t(asTable ? 'viajud.home.chart.showChart' : 'viajud.home.chart.showTable')}
            onPress={() => setAsTable(!asTable)}
          />
        </View>
      }
    >
      {asTable ? (
        <View style={styles.table}>
          <NumbersTable
            maxHeight={TABLE_HEIGHT}
            head={[t('globals.terms.day'), ...SERIES.map(({ name }) => name), t('viajud.total')]}
            widths={[5, 5.5, 5.5, 2.5]}
            lines={[...series].reverse().map(({ dia, peticoes, renuncias }) => ({
              name: isoDayToBR(dia),
              numbers: [peticoes, renuncias, peticoes + renuncias]
            }))}
          />
        </View>
      ) : (
        <>
          <View style={styles.legend} accessibilityElementsHidden>
            {SERIES.map(({ field, name, color }) => (
              <View key={field} style={styles.name}>
                <Dot color={color} />
                <Text size="xs" color="mutedForeground">
                  {name}
                </Text>
              </View>
            ))}
          </View>
          <Bars series={series} />
        </>
      )}
    </Card>
  )
}

const useStyles = createStyles(() => ({
  actions: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  table: { marginHorizontal: -space(4) },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: space(4),
    rowGap: space(1),
    marginBottom: space(3)
  },
  name: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) }
}))
