// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import texts from '../../../../../../../i18n/pt-BR.json'

const store = vi.hoisted(() => ({
  lists: {},
  agent: { canManage: true },
  originsOf: (id) => [id],
  nameOf: () => 'Projudi (TJPR)'
}))
vi.mock('@main/stores/viajud', () => ({ useViajudStore: () => store }))
import CaseAlerts from '../cases/CaseAlerts.vue'
import ListSummary from '../home/ListSummary.vue'
import ListStatus from './ListStatus.vue'

const READ = '2026-12-22T13:00:00Z' // 10:00 at the office
const TRIED = '2026-12-22T17:30:00Z' // 14:30
const list = (values) => ({
  navegador: { configurado: true },
  atualizado_em: READ,
  tentativa_em: TRIED,
  avisos: [],
  auto: {},
  ...values
})

let app
const show = (component, props) => {
  app?.unmount()
  const root = document.createElement('div')
  app = createApp({ render: () => h(component, props) })
  app.use(createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': texts } }))
  app.component('RouterLink', (props, { slots }) => h('a', slots.default()))
  app.mount(root)
  // With a space between the elements, which textContent joins.
  return root.innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}
const both = (values) => {
  store.lists = { projudi: list(values) }
  return [ListSummary, ListStatus].map((component) => show(component, { system: 'projudi' }))
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-22T18:00:00Z'), toFake: ['Date'] })
})
afterEach(() => {
  app?.unmount()
  app = null
  vi.useRealTimers()
})

it('says when a reading failed and how old the list is', () => {
  const [home, desk] = both({ mensagem: 'erro', avisos: ['O Projudi não respondeu.'] })
  expect(home).toBe(
    'Falhou hoje às 14:30 O Projudi não respondeu. Última leitura completa: hoje às 10:00'
  )
  expect(desk).toContain('Não foi possível atualizar a lista: O Projudi não respondeu.')
  expect(desk).toContain('Última leitura completa: hoje às 10:00')
  expect(desk).not.toContain('aviso')
})

it('says a reading was incomplete, and why', () => {
  const reason = 'carregadas 100 de 230 intimações.'
  const [home, desk] = both({ mensagem: 'parcial', avisos: [reason, 'Outro aviso.'] })
  expect(home).toContain(`Leitura incompleta hoje às 14:30 ${reason}`)
  expect(home).toContain('Última leitura completa: hoje às 10:00')
  expect(desk).toContain(`Leitura incompleta hoje às 14:30: ${reason}`)
  expect(desk).toContain('1 aviso')
})

it('does not take a robot out of reach for a court without an access', () => {
  const [home, desk] = both({ navegador: null })
  expect(home).toBe('Sem comunicação agora Última leitura completa: hoje às 10:00')
  expect(desk).toContain('O Viajud está sem comunicação com os tribunais agora.')
  expect(both({ navegador: { configurado: false }, atualizado_em: null })[0]).toBe('Sem acesso')
})

it('keeps a good reading short', () => {
  const [home, desk] = both({ mensagem: '3 processo(s)' })
  expect(home).toBe('Atualizada hoje às 10:00')
  expect(desk).toBe('Lista do Projudi (TJPR) atualizada hoje às 10:00')
})

it('warns about a deadline left open by a petition already filed', () => {
  const item = { sistema: 'eproc', status: 'concluido', presente: true, prazo_aberto: true }
  const filed = show(CaseAlerts, { item: { ...item, protocolo: 'Evento 9' } })
  expect(filed).toContain('O tribunal ainda mostra esta intimação.')
  expect(filed).toContain('gere a peça de novo')
  // With another version ready, it is filed with the usual button.
  expect(show(CaseAlerts, { item })).not.toContain('gere a peça de novo')
  expect(show(CaseAlerts, { item: { ...item, prazo_aberto: false } })).toBe('')
})
