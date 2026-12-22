import { useQuery } from '@tanstack/react-query'
import { FlatList, Pressable, View } from 'react-native'

import type { IndexStatus, SeriesStatus } from '@/api/types/calculo'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { indexDecimals } from '@/shared/viajud'
import { createStyles, radius, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { Loading } from '@/ui/Spinner'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { viajudKeys } from '../courts'
import { number, when } from '../format'

/** "2026-11" → "11/2026" */
const month = (value: string) => `${value.slice(5, 7)}/${value.slice(0, 4)}`

const percent = (series: string, value: number | null) => `${number(value, indexDecimals(series))}%`

interface Props {
  status: IndexStatus
  canUpdate: boolean
  updating: boolean
  onUpdate: () => void
}

/** IndexesCard is what the server knows of each official index. A touch opens its last months. */
export function IndexesCard({ status, canUpdate, updating, onUpdate }: Props) {
  const styles = useStyles()
  return (
    <Card
      title={t('viajud.indexes.title')}
      actions={
        canUpdate ? (
          <Button
            size="sm"
            variant="outline"
            label={t('globals.messages.update')}
            loading={updating}
            onPress={onUpdate}
          />
        ) : undefined
      }
    >
      <View style={styles.list}>
        {status.series.map((series) => (
          <SeriesRow key={series.serie} series={series} />
        ))}
      </View>
      <Text size="xs" color="mutedForeground" style={styles.foot}>
        {status.atualizado_em
          ? t('viajud.indexes.updatedAt', { when: when(status.atualizado_em) })
          : t('viajud.indexes.neverUpdated')}{' '}
        {t('viajud.indexes.automatic')}
      </Text>
    </Card>
  )
}

function SeriesRow({ series }: { series: SeriesStatus }) {
  const styles = useStyles()
  const { serie, nome, meses, inicio, fim, ultimo_valor: last, fonte } = series
  const latest = fim ? `${month(fim)}: ${percent(serie, last)}` : t('viajud.indexes.noData')
  return (
    <Pressable
      disabled={!meses}
      onPress={() => void present((overlay) => <SeriesTable {...overlay} series={series} />)}
      accessibilityRole="button"
      accessibilityLabel={`${t('viajud.indexes.see', { name: nome })}. ${latest}`}
      accessibilityState={{ disabled: !meses }}
      style={({ pressed }) => [styles.series, pressed && styles.pressed]}
    >
      <View style={styles.name}>
        <Text weight="medium">{nome}</Text>
        <Text size="xs" color="mutedForeground">
          {fonte || t('viajud.indexes.noData')}
        </Text>
      </View>
      {fim ? (
        <View style={styles.value}>
          <Text tabular align="right">
            {month(fim)}:{' '}
            <Text weight="semibold" tabular>
              {percent(serie, last)}
            </Text>
          </Text>
          <Text size="xs" color="mutedForeground" tabular align="right">
            {t('viajud.indexes.months', { count: meses, year: inicio?.slice(0, 4) }, meses)}
          </Text>
        </View>
      ) : (
        <Text color="mutedForeground">—</Text>
      )}
    </Pressable>
  )
}

/** SeriesTable is the last 36 months of an index, as the official source publishes them. */
function SeriesTable({
  series: { serie, nome },
  visible,
  close,
  onClosed
}: OverlayProps<void> & { series: SeriesStatus }) {
  const styles = useStyles()
  const query = useQuery({
    queryKey: [...viajudKeys.indexes, serie],
    queryFn: async ({ signal }) => (await viajudApi.getIndexes(serie, { signal })).tabela
  })
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={nome}
      description={t('viajud.indexes.table')}
      tall
    >
      {query.data ? (
        <FlatList
          data={query.data}
          keyExtractor={(row) => row.competencia}
          contentContainerStyle={styles.table}
          stickyHeaderIndices={[0]}
          ListHeaderComponent={
            <View style={[styles.row, styles.head]}>
              <Text weight="medium" color="mutedForeground" style={styles.month}>
                {t('viajud.indexes.month')}
              </Text>
              <Text weight="medium" color="mutedForeground" align="right" style={styles.rate}>
                {t('viajud.indexes.rate')}
              </Text>
              <Text weight="medium" color="mutedForeground" align="right" style={styles.source}>
                {t('viajud.indexes.source')}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.row} accessible>
              <Text tabular style={styles.month}>
                {month(item.competencia)}
              </Text>
              <Text tabular align="right" style={styles.rate}>
                {percent(serie, item.valor)}
              </Text>
              <Text size="xs" color="mutedForeground" align="right" style={styles.source}>
                {item.fonte}
              </Text>
            </View>
          )}
        />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Loading />
      )}
    </Sheet>
  )
}

const useStyles = createStyles((colors) => ({
  // The names line up with the card's title, and what is touched is a little wider.
  list: { marginHorizontal: -space(2) },
  series: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space(3),
    minHeight: 44,
    padding: space(2),
    borderRadius: radius.xl,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  name: { flex: 1 },
  value: { flexShrink: 0 },
  foot: { marginTop: space(2) },
  table: { paddingHorizontal: space(4) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingHorizontal: space(2),
    paddingVertical: space(2),
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  head: { minHeight: 40, backgroundColor: colors.popover },
  month: { flexGrow: 1, flexBasis: space(12) },
  rate: { flexGrow: 1, flexBasis: space(12) },
  source: { flexGrow: 2, flexShrink: 1, flexBasis: space(20) }
}))
