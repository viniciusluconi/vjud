import { reactive } from 'vue'
import { SITUATIONS } from '../lib/cases'

const defaults = () => ({
  search: '',
  order: 'prazo',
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

export const hasFilters = () =>
  desk.filter !== 'todas' || desk.order !== 'prazo' || Boolean(desk.search)
