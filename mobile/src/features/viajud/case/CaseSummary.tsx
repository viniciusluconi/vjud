import { View } from 'react-native'

import type { CaseDetail } from '@/api/types/viajud'
import { t } from '@/i18n'
import { caseState, type CaseActions } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Text } from '@/ui/Text'
import { CaseStateBadge, deadlineLook } from '../components/badges'
import {
  CaseActionButton,
  CaseMenuButton,
  CaseOwner,
  type CaseActionState
} from '../components/case'
import { useCourts } from '../courts'
import { courtUnitOf, datesOf, partiesOf, type CaseDate } from './page'

/** CaseSummary is the top of the page: who, where, how the case is, until when, and what to do next. */
export function CaseSummary({
  item,
  actions,
  state
}: {
  item: CaseDetail
  actions: CaseActions
  state: CaseActionState
}) {
  const styles = useStyles()
  const { nameOf, courtOf } = useCourts()
  const { primary, others, lock } = actions
  const parties = partiesOf(item)
  const place = courtUnitOf(item, courtOf(item.sistema))
  const dates = datesOf(item)
  return (
    <View style={styles.summary}>
      <View style={styles.about}>
        {parties ? (
          <Text weight="semibold" selectable>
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
          <Text color="mutedForeground">{nameOf(item.sistema)}</Text>
          {item.versao ? (
            <Text color="mutedForeground">
              {t('viajud.case.version', { version: item.versao })}
            </Text>
          ) : null}
          <CaseOwner item={item} lock={lock} state={state} free={t('viajud.owner.free')} />
        </View>
      </View>
      {dates.length || primary || others.length ? (
        <View style={styles.next}>
          {dates.length ? (
            <View style={styles.dates}>
              {dates.map((date) => (
                <DateFact key={date.label} date={date} />
              ))}
            </View>
          ) : null}
          {primary || others.length ? (
            <View style={styles.actions}>
              {primary ? (
                <CaseActionButton
                  item={item}
                  action={primary}
                  state={state}
                  size="default"
                  style={styles.primary}
                />
              ) : null}
              <CaseMenuButton
                item={item}
                actions={others}
                state={state}
                size="icon"
                variant="outline"
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

function DateFact({ date: { label, start, value, live } }: { date: CaseDate }) {
  const { note, color } = deadlineLook(value, live)
  return (
    <View>
      <Text size="xs" color="mutedForeground">
        {label}
      </Text>
      {start ? (
        <Text size="xs" weight="medium" color="mutedForeground" tabular>
          {t('viajud.deadline.from', { date: start })}
        </Text>
      ) : null}
      <Text weight="medium" tabular color={color}>
        {value || '—'}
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
  about: { gap: space(1.5) },
  situation: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space(3),
    rowGap: space(1.5)
  },
  next: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space(6),
    rowGap: space(3)
  },
  dates: { flexDirection: 'row', gap: space(6) },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space(2), flexShrink: 1 },
  primary: { flexShrink: 1 }
}))
