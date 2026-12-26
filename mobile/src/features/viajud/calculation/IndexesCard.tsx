import { useQuery } from '@tanstack/react-query'
import { Pressable, View } from 'react-native'

import type { IndexStatus, SeriesStatus } from '@/api/types/calculo'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useToday } from '@/lib/clock'
import { indexDecimals } from '@/shared/viajud'
import { createStyles, greyFill, space } from '@/theme'
import { present, type OverlayProps } from '@/ui/overlay'
import { Group } from '@/ui/rows'
import { Sheet } from '@/ui/Sheet'
import { SheetList } from '@/ui/SheetFrame'
import { Loading } from '@/ui/Spinner'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { viajudKeys } from '../courts'
import { number, when } from '../format'
import { ActionRow } from './parts'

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
  const today = useToday()
  const updated = status.atualizado_em
    ? t('viajud.indexes.updatedAt', { when: when(status.atualizado_em, today) })
    : t('viajud.indexes.neverUpdated')
  return (
    <Group title={t('viajud.indexes.title')} footer={`${updated} ${t('viajud.indexes.automatic')}`}>
      {status.series.map((series) => (
        <SeriesRow key={series.serie} series={series} />
      ))}
      {canUpdate ? (
        <ActionRow
          icon="refresh-rounded"
          label={t('globals.messages.update')}
          loading={updating}
          onPress={onUpdate}
        />
      ) : null}
    </Group>
  )
}

function SeriesRow({ series }: { series: SeriesStatus }) {
  const styles = useStyles()
  const { serie, nome, meses, inicio, fim, ultimo_valor: last, fonte, falhou: failed } = series
  const latest = fim ? `${month(fim)}: ${percent(serie, last)}` : t('viajud.indexes.noData')
  return (
    <Pressable
      disabled={!meses}
      onPress={() => void present((overlay) => <SeriesTable {...overlay} series={series} />)}
      accessibilityRole="button"
      accessibilityLabel={[
        t('viajud.indexes.see', { name: nome }),
        latest,
        failed && t('viajud.indexes.failed')
      ]
        .filter(Boolean)
        .join('. ')}
      accessibilityState={{ disabled: !meses }}
      style={({ pressed }) => [styles.series, pressed && styles.pressed]}
    >
      <View style={styles.about}>
        <View style={styles.sides}>
          <View style={styles.name}>
            <Text size="base">{nome}</Text>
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
        </View>
        {failed ? (
          <Text size="xs" color="warningText">
            {t('viajud.indexes.failed')}
          </Text>
        ) : null}
      </View>
      {meses ? <Icon name="chevron-right-rounded" size={14} color="mutedForeground" /> : null}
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
        <SheetList
          data={query.data}
          keyExtractor={(row) => row.competencia}
          contentContainerStyle={styles.table}
          stickyHeaderIndices={[0]}
          ListHeaderComponent={
            <View style={[styles.row, styles.head]}>
              <Text weight="semibold" color="mutedForeground" style={styles.month}>
                {t('viajud.indexes.month')}
              </Text>
              <Text weight="semibold" color="mutedForeground" align="right" style={styles.rate}>
                {t('viajud.indexes.rate')}
              </Text>
              <Text weight="semibold" color="mutedForeground" align="right" style={styles.source}>
                {t('viajud.indexes.source')}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.row} accessible>
              <Text size="base" tabular style={styles.month}>
                {month(item.competencia)}
              </Text>
              <Text size="base" tabular align="right" style={styles.rate}>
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
  series: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 60,
    paddingHorizontal: space(5),
    paddingVertical: space(2)
  },
  pressed: { backgroundColor: greyFill(colors) },
  about: { flex: 1, gap: space(1) },
  // With large letters the value goes under the name.
  sides: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space(2),
    rowGap: space(1)
  },
  name: { flexGrow: 1, flexShrink: 1 },
  value: { marginLeft: 'auto' },
  table: { paddingHorizontal: space(4) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 44,
    paddingVertical: space(2),
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border
  },
  head: { backgroundColor: colors.popover },
  month: { flexGrow: 1, flexBasis: space(12) },
  rate: { flexGrow: 1, flexBasis: space(14) },
  source: { flexGrow: 2, flexShrink: 1, flexBasis: space(20) }
}))
