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
import { Section } from './Section'
import { SERIES, type Day } from './series'

const TABLE_HEIGHT = 400

/** Chart is what was settled in each of the last days, as bars or as a table. */
export function Chart({ series }: { series: Day[] }) {
  const styles = useStyles()
  const [asTable, setAsTable] = useState(false)
  const days = series.length
  if (!series.some((day) => day.peticoes || day.renuncias)) {
    return (
      <Section title={t('viajud.home.chart.title')}>
        <Card>
          <EmptyState
            icon="task-outline-rounded"
            title={t('viajud.home.chart.empty', { days })}
            description={t('viajud.home.chart.emptyDescription')}
          />
        </Card>
      </Section>
    )
  }
  return (
    <Section
      title={t('viajud.home.chart.title')}
      aside={
        <Button
          size="sm"
          variant="ghost"
          label={t(asTable ? 'viajud.home.chart.showChart' : 'viajud.home.chart.showTable')}
          onPress={() => setAsTable(!asTable)}
        />
      }
    >
      <Card flush>
        <View style={styles.head}>
          <Text size="xs" color="mutedForeground">
            {t('viajud.home.chart.period', { days })}
          </Text>
          {asTable ? null : (
            <View style={styles.legend} accessibilityElementsHidden>
              {SERIES.map(({ field, name, color }) => (
                <View key={field} style={styles.name}>
                  <Dot color={color} />
                  <Text size="xs">{name}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
        {asTable ? (
          <NumbersTable
            maxHeight={TABLE_HEIGHT}
            head={[t('globals.terms.day'), ...SERIES.map(({ name }) => name), t('viajud.total')]}
            widths={[3.2, 6, 6, 2.8]}
            lines={[...series].reverse().map(({ dia, peticoes, renuncias }) => ({
              name: isoDayToBR(dia).slice(0, 5),
              label: isoDayToBR(dia),
              numbers: [peticoes, renuncias, peticoes + renuncias]
            }))}
          />
        ) : (
          <View style={styles.plot}>
            <Bars series={series} />
          </View>
        )}
      </Card>
    </Section>
  )
}

const useStyles = createStyles(() => ({
  head: { gap: space(2), paddingHorizontal: space(4), paddingTop: space(4) },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space(4), rowGap: space(1) },
  name: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  plot: { paddingHorizontal: space(4), paddingTop: space(3), paddingBottom: space(4) }
}))
