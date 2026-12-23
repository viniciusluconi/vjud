import AsyncStorage from '@react-native-async-storage/async-storage'
import { queryOptions } from '@tanstack/react-query'
import { create } from 'zustand'

import type { NoticeFilter } from '@/api/types/viajud'
import { onSignOut } from '@/session'
import { filterById, SITUATIONS, type CasesOrder, type Situation } from '@/shared/viajud'

// The open list: its filters, its order and what is selected, kept while the person reads a case. Each court
// starts with everything shown.

const LAST_COURT = 'vjud.ultimoTribunal'

/** The court whose list was open the last time. Only its id stays on the phone. */
export const lastCourtQuery = queryOptions({
  queryKey: ['ultimo-tribunal'],
  queryFn: () => AsyncStorage.getItem(LAST_COURT).catch(() => null),
  staleTime: Infinity
})

export interface Desk {
  system: string
  /** Grows each time a list opens from its start, so the screen goes back to the top. */
  opened: number
  search: string
  order: CasesOrder
  direction: 'asc' | 'desc'
  filter: NoticeFilter
  situations: readonly Situation[]
  /** The selected cases, by id. They stay selected while a filter hides them. */
  selected: ReadonlySet<number>
}

const EVERYTHING = {
  search: '',
  order: 'prazo',
  direction: 'asc',
  filter: 'todas',
  situations: SITUATIONS
} as const satisfies Partial<Desk>

const NONE: ReadonlySet<number> = new Set()

const closed = (): Desk => ({ system: '', opened: 0, ...EVERYTHING, selected: NONE })

export const useDesk = create<Desk>(closed)

onSignOut(() => useDesk.setState(closed()))

/**
 * openDesk opens the list of a court. A link with a filter, from the home or from a notice of new ones, shows
 * just that filter, so the list has the number the link promised.
 */
export function openDesk(system: string, filter?: string) {
  const { system: current, opened } = useDesk.getState()
  if (system === current && !filter) return
  useDesk.setState({
    ...closed(),
    system,
    opened: opened + 1,
    filter: filterById(filter).id
  })
  if (system !== current) void AsyncStorage.setItem(LAST_COURT, system).catch(() => undefined)
}

export const showEverything = () => useDesk.setState(EVERYTHING)

/** isArranged tells that what is behind the button of the order is not as it starts. */
export const isArranged = ({ order, direction, situations }: Desk) =>
  order !== EVERYTHING.order ||
  direction !== EVERYTHING.direction ||
  situations.length < SITUATIONS.length

export const isFiltered = (desk: Desk) =>
  desk.search !== EVERYTHING.search || desk.filter !== EVERYTHING.filter || isArranged(desk)

/** orderBy chooses an order from its start and, when it is already the one in use, turns it around. */
export const orderBy = (order: CasesOrder) =>
  useDesk.setState((desk) => ({
    order,
    direction: desk.order === order && desk.direction === 'asc' ? 'desc' : 'asc'
  }))

/** toggleSituation shows or hides a situation. The list is never without one: the last stays. */
export const toggleSituation = (situation: Situation) =>
  useDesk.setState(({ situations }) => {
    const next = SITUATIONS.filter((other) => situations.includes(other) !== (other === situation))
    return next.length ? { situations: next } : {}
  })

export const select = (ids: number[], chosen = true) =>
  useDesk.setState(({ selected }) => {
    const next = new Set(selected)
    ids.forEach((id) => (chosen ? next.add(id) : next.delete(id)))
    return { selected: next }
  })

export const clearSelection = () => useDesk.setState({ selected: NONE })

/** keepSelected takes out of the selection what the person can no longer act on. */
export const keepSelected = (free: ReadonlySet<number>) =>
  useDesk.setState(({ selected }) =>
    [...selected].every((id) => free.has(id))
      ? {}
      : { selected: new Set([...selected].filter((id) => free.has(id))) }
  )
