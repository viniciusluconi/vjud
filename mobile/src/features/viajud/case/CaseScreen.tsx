import { router, useLocalSearchParams } from 'expo-router'
import { startTransition, useEffect, useEffectEvent, useState, type ReactElement } from 'react'
import { View } from 'react-native'

import type { CaseDetail } from '@/api/types/viajud'
import { useScreenQuery } from '@/api/useScreenQuery'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { caseActions, caseState, type CaseAction, type CaseTab } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Tabs } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { copyText } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { ErrorNote, QueryView } from '@/ui/states'
import { Text } from '@/ui/Text'
import { ACTION_ICONS, actionName } from '../actions'
import { useCaseAgent } from '../agent'
import { CaseStateBadge } from '../components/badges'
import {
  CaseMenuButton,
  CaseOwner,
  isRunning,
  useCaseAction,
  type CaseActionState
} from '../components/case'
import { useCourts, viajudKeys } from '../courts'
import { AnalysisTab } from './AnalysisTab'
import { CaseAlerts } from './CaseAlerts'
import type { PageFrame } from './CasePage'
import { CaseSummary } from './CaseSummary'
import { caseDraft } from './drafts'
import { FilesTab } from './FilesTab'
import { knownNumber } from './known'
import { NoticesTab } from './NoticesTab'
import { alertsOf, caseTabs, firstTab, rowToAct, tabToShow } from './page'
import { PetitionTab } from './PetitionTab'
import { usePages } from './usePages'
import { VersionsTab } from './VersionsTab'

/** CaseScreen is the page of a case: what was found in it, its petition, its versions, its notices and its files. */
export function CaseScreen() {
  const { id: param, aba: tab } = useLocalSearchParams<{ id: string; aba?: string }>()
  const id = Number(param)
  const query = useScreenQuery({
    queryKey: viajudKeys.case(id),
    queryFn: ({ signal }) => viajudApi.getCase(id, { signal })
  })
  if (!query.data) {
    const number = knownNumber(id)
    return (
      <Screen
        header={
          <Header
            leave="back"
            title={number ? <CaseNumber>{number}</CaseNumber> : t('viajud.case.title')}
          />
        }
      >
        <QueryView query={query}>{() => null}</QueryView>
      </Screen>
    )
  }
  return (
    <CaseView
      key={id}
      item={query.data}
      asked={tab}
      error={query.error}
      onRefresh={() => query.refetch()}
    />
  )
}

function CaseView({
  item,
  asked,
  error,
  onRefresh
}: {
  item: CaseDetail
  /** The tab the address asks for. */
  asked: string | undefined
  /** Why the last update failed. */
  error: Error | null
  onRefresh: () => Promise<unknown>
}) {
  const styles = useStyles()
  const agent = useCaseAgent()
  const { nameOf } = useCourts()
  const tabs = caseTabs(item)
  const isTab = (name: string | undefined): name is CaseTab =>
    tabs.some(({ value }) => value === name)
  const [chosen, setChosen] = useState(() => (isTab(asked) ? asked : firstTab(item)))
  const active = tabToShow(item, chosen)
  const pages = usePages(active, setChosen)

  // This same page may be asked for again, at another tab.
  const openAsked = useEffectEvent((name: string | undefined) => {
    if (!name) return
    if (isTab(name)) pages.open(name)
    // Once: the same tab may be asked for again after the person has gone to another.
    router.setParams({ aba: undefined })
  })
  useEffect(() => openAsked(asked), [asked])

  // The other tabs are drawn behind the open one, so changing to them is immediate.
  const [ready, setReady] = useState(false)
  useEffect(() => startTransition(() => setReady(true)), [])

  const actions = caseActions(item, agent, { onPage: true })
  const orders = useCaseAction(item, () => ({
    orientation: caseDraft(item.id).orientation ?? undefined
  }))
  const state: CaseActionState = {
    ...orders,
    // What is done in another tab of this page only leads there.
    run: async (action) =>
      action.tab ? pages.openAt(action.tab, rowToAct(item, action)) : orders.run(action)
  }

  const top = (
    <View
      style={styles.top}
      onLayout={({ nativeEvent }) => pages.setTopHeight(nativeEvent.layout.height)}
    >
      {error ? <ErrorNote error={error} onRetry={() => void onRefresh()} /> : null}
      <View
        onLayout={({ nativeEvent: { layout } }) => pages.setSummaryEnd(layout.y + layout.height)}
      >
        <CaseSummary item={item} actions={actions} state={state} />
      </View>
      <CaseAlerts alerts={alertsOf(item, agent.userId, nameOf(item.sistema))} />
    </View>
  )
  const frameOf = (tab: CaseTab): PageFrame => ({
    ...pages.handleOf(tab),
    top,
    bar: (
      <View
        key="tabs"
        style={[styles.bar, pages.position === 'stuck' && styles.barStuck]}
        onLayout={({ nativeEvent }) => pages.setBarHeight(nativeEvent.layout.height)}
      >
        <Tabs items={tabs} value={active} onChange={pages.open} />
      </View>
    ),
    onRefresh
  })
  const pageOf: Record<CaseTab, (frame: PageFrame) => ReactElement> = {
    analise: (frame) => <AnalysisTab key="analise" item={item} frame={frame} />,
    peca: (frame) => <PetitionTab key="peca" item={item} frame={frame} state={state} />,
    peticoes: (frame) => <VersionsTab key="peticoes" item={item} frame={frame} />,
    intimacoes: (frame) => <NoticesTab key="intimacoes" item={item} frame={frame} state={state} />,
    autos: (frame) => <FilesTab key="autos" item={item} frame={frame} />
  }

  const compact = pages.position !== 'top'
  return (
    <Screen
      header={
        <Header
          leave="back"
          title={<CaseTitle item={item} compact={compact} />}
          actions={
            compact ? (
              <CompactActions
                item={item}
                primary={actions.primary}
                others={actions.others}
                state={state}
              />
            ) : null
          }
        />
      }
    >
      <View
        style={styles.pages}
        onLayout={({ nativeEvent }) => pages.setHeight(nativeEvent.layout.height)}
      >
        {tabs
          .filter(({ value }) => ready || value === active)
          .map(({ value }) => pageOf[value](frameOf(value)))}
      </View>
    </Screen>
  )
}

const CaseNumber = ({ children }: { children: string }) => (
  <Text
    size="15"
    weight="bold"
    tabular
    numberOfLines={1}
    adjustsFontSizeToFit
    accessibilityRole="header"
  >
    {children}
  </Text>
)

/** CaseTitle is the case's number and, once the top of the page is out of view, how the case is and whose. */
function CaseTitle({ item, compact }: { item: CaseDetail; compact: boolean }) {
  const styles = useStyles()
  if (!compact) {
    return (
      <View style={styles.title}>
        <View style={styles.number}>
          <CaseNumber>{item.numero}</CaseNumber>
        </View>
        <IconButton
          size="icon-sm"
          icon="content-copy-outline-rounded"
          color="mutedForeground"
          label={t('viajud.case.copyNumber')}
          onPress={() => void copyText(item.numero, t('viajud.toast.numberCopied'))}
        />
      </View>
    )
  }
  return (
    <>
      <CaseNumber>{item.numero}</CaseNumber>
      <View style={styles.situation}>
        <View>
          <CaseStateBadge state={caseState(item)} />
        </View>
        {item.bloqueado_por ? <CaseOwner item={item} /> : null}
      </View>
    </>
  )
}

/** CompactActions keeps what can be done with the case at hand after its buttons scrolled away. */
function CompactActions({
  item,
  primary,
  others,
  state
}: {
  item: CaseDetail
  primary: CaseAction | null
  others: CaseAction[]
  state: CaseActionState
}) {
  return (
    <>
      {primary ? (
        <IconButton
          size="icon-sm"
          variant={primary.action === 'cancelar' ? 'outline' : 'default'}
          icon={ACTION_ICONS[primary.action]}
          label={actionName(primary, item.numero)}
          loading={isRunning(state, primary)}
          disabled={state.running !== null}
          onPress={() => void state.run(primary)}
        />
      ) : null}
      <CaseMenuButton header item={item} primary={primary} actions={others} state={state} />
    </>
  )
}

const useStyles = createStyles((colors) => ({
  pages: { flex: 1 },
  top: {
    gap: space(4),
    paddingHorizontal: space(4),
    paddingTop: space(4),
    paddingBottom: space(2)
  },
  bar: {
    paddingHorizontal: space(4),
    paddingTop: space(2),
    paddingBottom: space(2) - 1,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
    backgroundColor: colors.card
  },
  barStuck: { borderBottomColor: colors.border },
  title: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
  number: { flexShrink: 1 },
  situation: { flexDirection: 'row', alignItems: 'center', gap: space(2) }
}))
