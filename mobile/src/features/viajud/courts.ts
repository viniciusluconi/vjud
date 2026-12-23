import { queryOptions, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { create } from 'zustand'

import { viajudApi } from '@/api/viajud'
import type { CourtLists, CourtSystem } from '@/api/types/viajud'
import { useCan } from '@/session/store'
import { isEproc, isProjudi, listIsBusy } from '@/shared/viajud'

// The courts Viajud works with and the state of their lists. The server says which courts exist and which have
// an access; nothing here names them.

export const viajudKeys = {
  all: ['viajud'] as const,
  state: ['viajud', 'estado'] as const,
  home: ['viajud', 'inicio'] as const,
  /** Every court's list. */
  queues: ['viajud', 'fila'] as const,
  notices: (system: string) => ['viajud', 'fila', system] as const,
  /** Every page of the cases. */
  casePages: ['viajud', 'processos'] as const,
  /** Every open case. */
  openCases: ['viajud', 'processo'] as const,
  case: (id: number) => ['viajud', 'processo', id] as const,
  calculation: ['viajud', 'calculo'] as const,
  indexes: ['viajud', 'indices'] as const,
  rules: ['viajud', 'regras'] as const
}

// The lists' state comes along with the home and with each court's list: the last answer is what counts.
const useLists = create<{ lists: CourtLists }>(() => ({ lists: {} }))

const keepLists = (lists: CourtLists | null | undefined) => {
  if (lists) useLists.setState({ lists })
}

export const resetCourts = () => useLists.setState({ lists: {} })

// While a court is being read the server sends nothing until the end, so the screen asks how it is going.
const BUSY_INTERVAL = 4000
const pollWhileBusy = (lists: CourtLists | undefined) =>
  Object.values(lists ?? {}).some(listIsBusy) ? BUSY_INTERVAL : false

export const stateQuery = queryOptions({
  queryKey: viajudKeys.state,
  queryFn: ({ signal }) => viajudApi.getState({ signal }),
  staleTime: 5 * 60_000
})

export const homeQuery = queryOptions({
  queryKey: viajudKeys.home,
  queryFn: async ({ signal }) => {
    const home = await viajudApi.getHome({ signal })
    keepLists(home.listas)
    return home
  },
  refetchInterval: ({ state }) => pollWhileBusy(state.data?.listas)
})

export const noticesQuery = (system: string) =>
  queryOptions({
    queryKey: viajudKeys.notices(system),
    queryFn: async ({ signal }) => {
      const queue = await viajudApi.getNotices(system, { signal })
      keepLists(queue.listas)
      return queue
    },
    enabled: system !== '',
    refetchInterval: ({ state }) => pollWhileBusy(state.data?.listas)
  })

export type Courts = ReturnType<typeof courtsOf>

/** What to call a system while the server has not said its name. */
const softwareOf = (id: string) => (isEproc(id) ? 'eproc' : isProjudi(id) ? 'Projudi' : id)

/** courtsOf answers what the screens ask about the courts. */
export function courtsOf(systems: CourtSystem[], lists: CourtLists) {
  const systemById = (id: string) => systems.find((system) => system.id === id)
  // Appeal courts come on the list of their first-instance court, so they have no list of their own.
  const desks = systems.filter((system) => !system.grupo)
  const originsOf = (id: string) => [
    id,
    ...systems.filter((system) => system.grupo === id).map((system) => system.id)
  ]
  return {
    systems,
    lists,
    desks,
    activeDesks: desks.filter((system) => system.configurado),
    systemById,
    originsOf,
    /** Names a court and its system, for titles and menus: "TJPR · Projudi". */
    labelOf: (id: string) => {
      const system = systemById(id)
      return system ? `${system.tribunal} · ${system.curto || system.nome}` : id
    },
    /** Names a system within a sentence, as the server writes it: "eproc (TJSC)". */
    nameOf: (id: string) => systemById(id)?.nome || softwareOf(id),
    courtOf: (id: string) => systemById(id)?.tribunal ?? '',
    /** Its list, or one that comes on it, is being read or waits its turn. */
    isBusy: (id: string) => originsOf(id).some((origin) => listIsBusy(lists[origin])),
    totalOf: (id: string) =>
      originsOf(id).reduce((total, origin) => total + (lists[origin]?.total ?? 0), 0)
  }
}

const NONE: CourtSystem[] = []

/** useCourts gives the courts and their lists. `loaded` is false until the server says which courts exist. */
export function useCourts() {
  const allowed = useCan('viajud:read')
  const query = useQuery({ ...stateQuery, enabled: allowed })
  const lists = useLists((state) => state.lists)
  const systems = query.data?.sistemas ?? NONE
  const courts = useMemo(() => courtsOf(systems, lists), [systems, lists])
  return { ...courts, loaded: query.data !== undefined, query }
}
