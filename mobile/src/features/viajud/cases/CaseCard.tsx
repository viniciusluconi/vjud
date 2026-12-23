import type { CaseRow } from '@/api/types/viajud'
import { t } from '@/i18n'
import { courtUnitName, titleCase } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { PressableCard } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { openCase } from '../actions'
import type { Courts } from '../courts'

const join = (parts: (string | false | null | undefined)[], separator = ' · ') =>
  parts.filter(Boolean).join(separator)

/** CaseCard is a case in the list: its number, its parties, where it runs and the last thing that happened. */
export function CaseCard({ item, courts }: { item: CaseRow; courts: Courts }) {
  const styles = useStyles()
  const origin = join([
    item.sistema_nome || courts.nameOf(item.sistema),
    item.versao > 0 && t('viajud.cases.petitionVersion', { version: item.versao }),
    !item.na_lista && item.origem === 'cadastro' && t('viajud.cases.byNumber')
  ])
  const parties = join([item.autor, item.reu], ' × ')
  const place = join([
    titleCase(item.classe),
    courtUnitName(item.juizo, courts.courtOf(item.sistema))
  ])
  const event = item.ultimo_evento && join([item.ultimo_evento_data, item.ultimo_evento])
  return (
    <PressableCard onPress={() => openCase(item.id)} style={styles.card}>
      <Text size="base" weight="semibold" tabular numberOfLines={1} adjustsFontSizeToFit>
        {item.numero}
      </Text>
      <Text size="xs" color="mutedForeground">
        {origin}
      </Text>
      {parties ? <Text numberOfLines={2}>{parties}</Text> : null}
      {place ? (
        <Text size="xs" color="mutedForeground" numberOfLines={2}>
          {place}
        </Text>
      ) : null}
      {event ? (
        <Text size="xs" color="mutedForeground" numberOfLines={2}>
          {event}
        </Text>
      ) : null}
    </PressableCard>
  )
}

const useStyles = createStyles(() => ({ card: { gap: space(1), marginBottom: space(3) } }))
