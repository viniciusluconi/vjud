// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import texts from '../../../../../../i18n/pt-BR.json'

const { api, toast } = vi.hoisted(() => ({
  api: { getCalculationOptions: vi.fn(), updateIndexes: vi.fn() },
  toast: { info: vi.fn(), error: vi.fn() }
}))
vi.mock('@main/api/viajud', () => ({ default: api }))
vi.mock('@main/stores/viajud', () => ({ useViajudStore: () => ({ agent: { canWrite: true } }) }))
vi.mock('@main/features/viajud/composables/useViajudToast', () => ({
  errorMessage: String,
  useViajudToast: () => toast
}))
vi.mock('@main/features/viajud/components/ViajudPage.vue', () => ({
  default: {
    render() {
      return h('main', this.$slots.default())
    }
  }
}))
const empty = vi.hoisted(() => () => ({ default: { render: () => null } }))
vi.mock('@main/features/viajud/calculation/CalculationForm.vue', empty)
vi.mock('@main/features/viajud/calculation/CalculationResult.vue', empty)
import CalculationView from './CalculationView.vue'

const FAILED = 'A última atualização falhou. O Viajud tenta de novo sozinho.'
const serve = (atualizando, falhou) =>
  api.getCalculationOptions.mockResolvedValueOnce({
    data: {
      data: {
        status_indices: {
          atualizando,
          atualizado_em: '2026-12-22T13:00:00Z',
          series: [
            { serie: 'ipca', nome: 'IPCA (IBGE)', meses: 0, falhou },
            { serie: 'inpc', nome: 'INPC (IBGE)', meses: 0, falhou: false }
          ]
        }
      }
    }
  })

let app
afterEach(() => {
  app.unmount()
  vi.useRealTimers()
})

it('waits for the end of the update and says which index failed', async () => {
  vi.useFakeTimers()
  const root = document.createElement('div')
  serve(false, false)
  app = createApp(CalculationView)
  app.use(createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': texts } }))
  app.mount(root)
  await vi.advanceTimersByTimeAsync(0)
  expect(root.textContent).not.toContain(FAILED)

  api.updateIndexes.mockResolvedValueOnce({})
  serve(true, false)
  serve(false, true)
  const button = root.querySelector('button')
  button.click()
  await vi.advanceTimersByTimeAsync(3000)
  expect(toast.info).toHaveBeenCalledWith('Atualizando os índices…')
  expect(button.disabled).toBe(true)
  expect(toast.error).not.toHaveBeenCalled()

  await vi.advanceTimersByTimeAsync(3000)
  expect(button.disabled).toBe(false)
  expect(toast.error).toHaveBeenCalledTimes(1)
  expect(root.textContent.split(FAILED)).toHaveLength(2)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(api.getCalculationOptions).toHaveBeenCalledTimes(3)
})
