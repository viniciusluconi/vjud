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
  type CaseAction,
  type NoticeRow
} from '@/shared/viajud'
import { createStyles, greyFill, space } from '@/theme'
import { BLOCK_RADIUS, Separator } from '@/ui/Card'
import { Checkbox } from '@/ui/controls'
import { Text } from '@/ui/Text'
import { openCase } from '../actions'
import { useCaseAgent } from '../agent'
import { CaseStateBadge, DeadlineBlock, ToneBadge } from '../components/badges'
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
  const { lock } = caseActions(item, agent)
  const actionsOf = (row: NoticeRow, isFirst: boolean) => rowActions(item, row, agent, isFirst)
  return (
    <Pressable
      onPress={() => openCase(item.id)}
      accessible={false}
      style={({ pressed }) => [styles.card, selected && styles.selected, pressed && styles.pressed]}
    >
      <View style={styles.head}>
        <Hold>
          <Checkbox
            checked={selected}
            onChange={(checked) => select([item.id], checked)}
            disabled={!isSelectable(item, agent.userId)}
            label={t('viajud.notices.selectCase', { number: item.numero })}
          />
        </Hold>
        <View style={styles.title} accessible accessibilityRole="button">
          {/* Large letters would break it anywhere: it grows only while it fits in its line. */}
          <Text
            size="base"
            weight="semibold"
            tabular
            numberOfLines={1}
            adjustsFontSizeToFit
            style={styles.number}
          >
            {item.numero}
          </Text>
          {describeCase(item, court).map((line) => (
            <Text key={line} size="xs" color="mutedForeground" numberOfLines={2}>
              {line}
            </Text>
          ))}
        </View>
        <Hold style={styles.menu}>
          <CaseMenuButton item={item} actions={actionsOf(rows[0]!, true).others} state={state} />
        </Hold>
      </View>
      <Tags item={item} appeal={appeal} />
      {rows.map((row, index) => (
        <View key={row.key} style={styles.notice}>
          {index ? <Separator /> : null}
          <Event item={item} notice={row.notice} />
          <Period item={item} notice={row.notice} live={deadlineIsLive(item, row.act)} />
          {/* On Projudi each notice has its own waiver, and so its own state; on eproc the case has one. */}
          {index === 0 || isProjudi(item.sistema) ? (
            <>
              <State item={item} act={row.act} />
              <NextStep item={item} action={actionsOf(row, index === 0).primary} state={state} />
            </>
          ) : null}
        </View>
      ))}
      <Separator />
      <Hold>
        <CaseOwner spread item={item} lock={lock} state={state} free={t('viajud.owner.free')} />
      </Hold>
    </Pressable>
  )
}

function Tags({ item, appeal }: { item: ViajudCase; appeal: boolean }) {
  const styles = useStyles()
  const second = appeal || item.intimacoes.some((notice) => notice.grau === 2)
  const { prazo_correndo: running, prazo_aberto: open, nova_intimacao: fresh } = item
  if (!second && !running && !open && !fresh) return null
  return (
    <View style={styles.badges}>
      {second ? <ToneBadge label={t('viajud.tag.secondInstance')} /> : null}
      {running ? <ToneBadge tone="error" label={t('viajud.tag.running')} /> : null}
      {open ? <ToneBadge tone="attention" label={t('viajud.tag.open')} /> : null}
      {fresh ? <ToneBadge tone="new" label={t('viajud.tag.newNotice')} /> : null}
      {running ? (
        <Text size="xs" color="destructive">
          {t('viajud.tag.runningHint')}
        </Text>
      ) : null}
      {open ? (
        <Text size="xs" color="warningText">
          {t('viajud.tag.openHint')}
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
  const { final_prazo: end, prazo: term } = notice
  return (
    <View style={styles.periods}>
      {reading && !end ? (
        <DeadlineBlock
          label={t('viajud.notice.readUntil')}
          value={reading}
          live={live && !item.ciencia_protocolo}
        />
      ) : null}
      {end || term || !reading ? (
        <DeadlineBlock
          label={t('viajud.notice.deadline')}
          value={end || term}
          start={courtDay(notice.inicio_prazo)}
          live={live && Boolean(end)}
        />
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

function NextStep({
  item,
  action,
  state
}: {
  item: ViajudCase
  action: CaseAction | null
  state: CaseActionState
}) {
  if (!action) return null
  return (
    <Hold>
      <CaseActionButton
        item={item}
        action={action}
        state={state}
        variant={FILLED.includes(action.action) ? 'default' : 'outline'}
      />
    </Hold>
  )
}

const useStyles = createStyles((colors) => ({
  card: {
    gap: space(3),
    marginTop: space(3),
    padding: space(4),
    borderRadius: BLOCK_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: colors.card
  },
  selected: { backgroundColor: colors.successSoft },
  pressed: { backgroundColor: greyFill(colors) },
  head: { flexDirection: 'row', gap: space(3) },
  title: { flex: 1, minWidth: 0 },
  // Beside the menu, which is over the end of the first line.
  number: { paddingRight: space(6) },
  menu: { position: 'absolute', top: -6, right: -space(2) },
  notice: { gap: space(3) },
  periods: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  state: { gap: space(1.5) },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(1.5) }
}))
