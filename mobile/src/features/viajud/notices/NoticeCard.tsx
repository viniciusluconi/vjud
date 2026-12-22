import { Pressable, View } from 'react-native'

import type { Notice, ViajudCase } from '@/api/types/viajud'
import { t } from '@/i18n'
import {
  caseActions,
  caseState,
  courtDay,
  deadlineIsLive,
  isProjudi,
  isSelectable,
  rowActions,
  type NoticeRow
} from '@/shared/viajud'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Checkbox } from '@/ui/controls'
import { Text } from '@/ui/Text'
import { openCase } from '../actions'
import { useCaseAgent } from '../agent'
import { CaseStateBadge, DeadlineDate, ToneBadge } from '../components/badges'
import {
  CaseActionButton,
  CaseMenuButton,
  CaseOwner,
  useCaseAction,
  type CaseActionState
} from '../components/case'
import { Hold } from '../components/Hold'
import { select } from './desk'
import { describeCase, describeNotice, receiptsOf, stateMessage } from './rows'

// A list full of filled buttons has no main one: only filing and what needs checking stand out.
const FILLED = ['protocolar', 'conferir']

interface Props {
  item: ViajudCase
  /** The notices of the case the filters let through. */
  rows: NoticeRow[]
  selected: boolean
  /** The acronym of its court, whose last letters are the state. */
  court: string
  /** It comes from an appeal court. */
  appeal: boolean
}

/** NoticeCard is a case on a court's list, once, with each of its notices. A touch opens the case. */
export function NoticeCard({ item, rows, selected, court, appeal }: Props) {
  const styles = useStyles()
  const agent = useCaseAgent()
  const state = useCaseAction(item)
  const about = describeCase(item, court)
  const { lock } = caseActions(item, agent)
  return (
    <Pressable
      onPress={() => openCase(item.id)}
      accessible={false}
      style={({ pressed }) => [styles.card, selected && styles.selected, pressed && styles.pressed]}
    >
      <View style={styles.head}>
        <Hold style={styles.check}>
          <Checkbox
            checked={selected}
            onChange={(checked) => select([item.id], checked)}
            disabled={!isSelectable(item, agent.userId)}
            label={t('viajud.notices.selectCase', { number: item.numero })}
          />
        </Hold>
        <View style={styles.title} accessible accessibilityRole="button">
          <Text weight="semibold" tabular>
            {item.numero}
          </Text>
          {about.map((line) => (
            <Text key={line} size="xs" color="mutedForeground" numberOfLines={1}>
              {line}
            </Text>
          ))}
        </View>
      </View>
      <Tags item={item} appeal={appeal} />
      {rows.map((row, index) => (
        <View key={row.key} style={styles.notice}>
          <Event item={item} notice={row.notice} />
          <Period item={item} notice={row.notice} live={deadlineIsLive(item, row.act)} />
          {/* On Projudi each notice has its own waiver, and so its own state; on eproc the case has one. */}
          {index === 0 || isProjudi(item.sistema) ? (
            <>
              <State item={item} act={row.act} />
              <Actions item={item} row={row} first={index === 0} state={state} />
            </>
          ) : null}
        </View>
      ))}
      <Hold style={styles.owner}>
        <CaseOwner item={item} lock={lock} state={state} free={t('viajud.owner.free')} />
      </Hold>
    </Pressable>
  )
}

function Tags({ item, appeal }: { item: ViajudCase; appeal: boolean }) {
  const styles = useStyles()
  const second = appeal || item.intimacoes.some((notice) => notice.grau === 2)
  if (!second && !item.prazo_correndo && !item.nova_intimacao) return null
  return (
    <View style={styles.tags}>
      {second ? <ToneBadge label={t('viajud.tag.secondInstance')} /> : null}
      {item.prazo_correndo ? <ToneBadge tone="error" label={t('viajud.tag.running')} /> : null}
      {item.nova_intimacao ? <ToneBadge tone="new" label={t('viajud.tag.newNotice')} /> : null}
      {item.prazo_correndo ? (
        <Text size="xs" color="destructive">
          {t('viajud.tag.runningHint')}
        </Text>
      ) : null}
    </View>
  )
}

function Event({ item, notice }: { item: ViajudCase; notice: Notice }) {
  const about = describeNotice(item, notice)
  if (!notice.evento && !about) return null
  return (
    <View>
      {notice.evento ? <Text numberOfLines={3}>{notice.evento}</Text> : null}
      {about ? (
        <Text size="xs" color="mutedForeground">
          {about}
        </Text>
      ) : null}
    </View>
  )
}

/** Period is the deadline to answer; while the notice is unread, the last day to read it. */
function Period({ item, notice, live }: { item: ViajudCase; notice: Notice; live: boolean }) {
  const styles = useStyles()
  const reading = courtDay(notice.ultimo_dia_ciencia)
  const start = courtDay(notice.inicio_prazo)
  const { final_prazo: end, prazo: term } = notice
  if (!end && !term && !reading) return <DeadlineDate value={null} />
  return (
    <View style={styles.periods}>
      {reading && !end ? (
        <View>
          <Text size="xs" color="mutedForeground">
            {t('viajud.notice.readUntil')}
          </Text>
          <DeadlineDate value={reading} live={live && !item.ciencia_protocolo} />
        </View>
      ) : null}
      {end || term ? (
        <View>
          <Text size="xs" color="mutedForeground">
            {t('viajud.notice.deadline')}
          </Text>
          {end && start ? (
            <Text size="xs" color="mutedForeground" tabular>
              {t('viajud.deadline.from', { date: start })}
            </Text>
          ) : null}
          {end ? <DeadlineDate value={end} live={live} /> : <Text>{term}</Text>}
        </View>
      ) : null}
    </View>
  )
}

function State({ item, act }: { item: ViajudCase; act: NoticeRow['act'] }) {
  const styles = useStyles()
  const { resumo: summary } = item
  const message = stateMessage(item, act)
  return (
    <View style={styles.state}>
      <View style={styles.badges}>
        <CaseStateBadge state={caseState(item, act)} />
        {summary?.gerar_peca === false && summary.depende_do_cliente ? (
          <ToneBadge tone="attention" label={t('viajud.tag.dependsOnClient')} />
        ) : null}
      </View>
      {message ? (
        <Text size="xs" color="mutedForeground" numberOfLines={2}>
          {message}
        </Text>
      ) : null}
      {receiptsOf(item, act).map((receipt) => (
        <Text key={receipt} size="xs" color="mutedForeground">
          {t('viajud.message.receipt', { receipt })}
        </Text>
      ))}
    </View>
  )
}

function Actions({
  item,
  row,
  first,
  state
}: {
  item: ViajudCase
  row: NoticeRow
  first: boolean
  state: CaseActionState
}) {
  const styles = useStyles()
  const { primary, others } = rowActions(item, row, useCaseAgent(), first)
  if (!primary && !others.length) return null
  return (
    <Hold style={styles.actions}>
      {primary ? (
        <CaseActionButton
          item={item}
          action={primary}
          state={state}
          variant={FILLED.includes(primary.action) ? 'default' : 'outline'}
          style={styles.action}
        />
      ) : null}
      <CaseMenuButton item={item} actions={others} state={state} />
    </Hold>
  )
}

const useStyles = createStyles((colors) => {
  const line = { borderTopWidth: 1, borderTopColor: withAlpha(colors.border, 0.6) }
  return {
    card: {
      marginTop: space(3),
      padding: space(3.5),
      borderRadius: radius.lg,
      borderCurve: 'continuous',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card
    },
    selected: { borderColor: withAlpha(colors.primary, 0.5), backgroundColor: colors.accent },
    pressed: { backgroundColor: colors.chatHover },
    head: { flexDirection: 'row', gap: space(3) },
    check: { paddingTop: 2 },
    title: { flex: 1 },
    tags: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: space(1),
      marginTop: space(2)
    },
    notice: { gap: space(2.5), marginTop: space(3), paddingTop: space(3), ...line },
    periods: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space(6), rowGap: space(1) },
    state: { gap: space(1) },
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5) },
    actions: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
    action: { minHeight: 40 },
    owner: { marginTop: space(3), paddingTop: space(2.5), alignItems: 'flex-start', ...line }
  }
})
