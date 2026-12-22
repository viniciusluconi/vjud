import { reactive } from 'vue'
import { SITUATIONS } from '../lib/cases'

const defaults = () => ({
  search: '',
  order: 'prazo',
  direction: 'asc',
  filter: 'todas',
  situations: [...SITUATIONS],
  page: 1,
  scroll: 0
})

// The open list, kept while the agent reads a case, so it comes back as it was: same filters, same
// place. Each court starts with everything shown.
export const desk = reactive({ system: '', items: [], perPage: 50, ...defaults() })

export function openDesk(system) {
  if (desk.system === system) return
  Object.assign(desk, { system, items: [], ...defaults() })
}

export const resetFilters = () => Object.assign(desk, defaults())

/** orderBy picks an order from its start: the nearest deadline, or A. */
export const orderBy = (order) => Object.assign(desk, { order, direction: 'asc' })

/** toggleOrder is a click on a column: orders by it and, when it already does, turns it around. */
export const toggleOrder = (order) => {
  if (desk.order === order) desk.direction = desk.direction === 'asc' ? 'desc' : 'asc'
  else orderBy(order)
}

export const hasFilters = () =>
  desk.filter !== 'todas' ||
  desk.order !== 'prazo' ||
  desk.direction !== 'asc' ||
  Boolean(desk.search)
