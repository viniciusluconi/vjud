import { View } from 'react-native'

import type { CaseDetail } from '@/api/types/viajud'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { caseState, type CaseActions } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Card, Separator } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { CaseStateBadge, deadlineLook } from '../components/badges'
import { CaseActionButton, CaseOwner, type CaseActionState } from '../components/case'
import { useCourts } from '../courts'
import { courtUnitOf, datesOf, partiesOf, type CaseDate } from './page'

/** CaseSummary is the top of the page: who, where, how the case is, until when, and what to do next. */
export function CaseSummary({
  item,
  actions: { primary, lock },
  state
}: {
  item: CaseDetail
  actions: CaseActions
  state: CaseActionState
}) {
  const styles = useStyles()
  const { nameOf, courtOf } = useCourts()
  const parties = partiesOf(item)
  const place = courtUnitOf(item, courtOf(item.sistema))
  const origin = [
    nameOf(item.sistema),
    item.versao > 0 && t('viajud.case.version', { version: item.versao })
  ]
  return (
    <View style={styles.summary}>
      <Card>
        <View style={styles.about}>
          {parties ? (
            <Text size="base" weight="semibold" selectable>
              {parties}
            </Text>
          ) : null}
          {place ? (
            <Text color="mutedForeground" selectable>
              {place}
            </Text>
          ) : null}
          <View style={styles.situation}>
            <View>
              <CaseStateBadge state={caseState(item)} />
            </View>
            <Text color="mutedForeground">{origin.filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
        <Separator style={styles.line} />
        <View style={styles.next}>
          {datesOf(item).map((date) => (
            <DateFact key={date.label} date={date} />
          ))}
          <CaseOwner item={item} lock={lock} state={state} free={t('viajud.owner.free')} />
        </View>
      </Card>
      {primary ? (
        <CaseActionButton
          item={item}
          action={primary}
          state={state}
          size="lg"
          style={styles.action}
        />
      ) : null}
    </View>
  )
}

function DateFact({ date: { label, start, value, live } }: { date: CaseDate }) {
  const { note, color } = deadlineLook(value, live, useToday())
  return (
    <View>
      <Text size="xs" color="mutedForeground">
        {label}
      </Text>
      <Text tabular>
        {start ? (
          <Text color="mutedForeground" tabular>
            {t('viajud.deadline.from', { date: start })}{' '}
          </Text>
        ) : null}
        <Text weight="medium" tabular color={color}>
          {value || '—'}
        </Text>
      </Text>
      {note ? (
        <Text size="xs" weight="medium" color={color}>
          {note}
        </Text>
      ) : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  summary: { gap: space(3) },
  about: { gap: space(1) },
  situation: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space(2),
    rowGap: space(1),
    marginTop: space(1.5)
  },
  line: { marginVertical: space(3) },
  next: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: space(6),
    rowGap: space(3)
  },
  action: { alignSelf: 'stretch' }
}))
