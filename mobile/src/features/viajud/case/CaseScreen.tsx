import { router, useLocalSearchParams } from 'expo-router'
import { startTransition, useEffect, useEffectEvent, useState, type ReactElement } from 'react'
import { View } from 'react-native'

import type { CaseDetail } from '@/api/types/viajud'
import { useScreenQuery } from '@/api/useScreenQuery'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { caseActions, type CaseTab } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Header } from '@/ui/Header'
import { Screen, useSize } from '@/ui/Screen'
import { ErrorNote, QueryView } from '@/ui/states'
import { useCaseAgent } from '../agent'
import { useCaseAction, type CaseActionState } from '../components/case'
import { useCourts, viajudKeys } from '../courts'
import { AnalysisTab } from './AnalysisTab'
import { CaseAlerts } from './CaseAlerts'
import { CaseHeader, CaseNumber } from './CaseHeader'
import type { PageFrame } from './CasePage'
import { CaseSummary } from './CaseSummary'
import { CaseTabs } from './CaseTabs'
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
            title={number ? <CaseNumber centred number={number} /> : t('viajud.case.title')}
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

  const screen = useSize()
  const top = useSize()
  const bar = useSize()
  const [summary, setSummary] = useState(0)
  const pages = usePages(active, setChosen, { screen: screen.height, top: top.height, summary })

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

  const frameOf = (tab: CaseTab): PageFrame => ({
    ...pages.handleOf(tab),
    top: (
      <View {...top.view} style={styles.top}>
        {error ? <ErrorNote error={error} onRetry={() => void onRefresh()} /> : null}
        <View onLayout={({ nativeEvent: { layout } }) => setSummary(layout.y + layout.height)}>
          <CaseSummary item={item} actions={actions} state={state} />
        </View>
        <CaseAlerts alerts={alertsOf(item, agent.userId, nameOf(item.sistema))} />
      </View>
    ),
    barHeight: bar.height,
    onRefresh
  })
  const pageOf: Record<CaseTab, (frame: PageFrame) => ReactElement> = {
    analise: (frame) => <AnalysisTab key="analise" item={item} frame={frame} />,
    peca: (frame) => <PetitionTab key="peca" item={item} frame={frame} state={state} />,
    peticoes: (frame) => <VersionsTab key="peticoes" item={item} frame={frame} />,
    intimacoes: (frame) => <NoticesTab key="intimacoes" item={item} frame={frame} state={state} />,
    autos: (frame) => <FilesTab key="autos" item={item} frame={frame} />
  }

  return (
    <Screen
      header={
        <CaseHeader
          item={item}
          actions={actions}
          state={state}
          compact={pages.position !== 'top'}
        />
      }
    >
      <View {...screen.view} style={styles.pages}>
        {tabs
          .filter(({ value }) => ready || value === active)
          .map(({ value }) => pageOf[value](frameOf(value)))}
        <CaseTabs
          items={tabs}
          active={active}
          onChange={pages.open}
          size={bar}
          topHeight={top.height}
          scrolled={pages.scrolled}
          stuck={pages.position === 'stuck'}
        />
      </View>
    </Screen>
  )
}

const useStyles = createStyles(() => ({
  pages: { flex: 1 },
  top: { gap: space(3), paddingHorizontal: space(4), paddingTop: space(1), paddingBottom: space(4) }
}))
