// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'

const { uploadMedia, emit } = vi.hoisted(() => ({ uploadMedia: vi.fn(), emit: vi.fn() }))
vi.mock('@main/api', () => ({ default: { uploadMedia } }))
vi.mock('@main/composables/useEmitter', () => ({ useEmitter: () => ({ emit }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }))

import PdfFileInput from './PdfFileInput.vue'

let app
let host
const picked = ref(null)

const pick = async (type) => {
  const input = host.querySelector('input[type=file]')
  const file = new File(['x'], 'boleto.pdf', { type })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  Object.defineProperty(input, 'value', { value: '', writable: true, configurable: true })
  input.dispatchEvent(new Event('change'))
  for (let i = 0; i < 10; i++) await nextTick()
}

beforeEach(() => {
  vi.clearAllMocks()
  picked.value = null
  host = document.createElement('div')
  app = createApp({
    render: () =>
      h(PdfFileInput, { modelValue: picked.value, 'onUpdate:modelValue': (v) => (picked.value = v) })
  })
  app.config.globalProperties.$t = (key) => key
  app.mount(host)
})
afterEach(() => app.unmount())

describe('PdfFileInput', () => {
  it('uploads the picked PDF, shows its name and takes it back', async () => {
    uploadMedia.mockResolvedValue({ data: { data: { id: 5, filename: 'boleto.pdf' } } })
    await pick('application/pdf')
    expect(picked.value).toEqual({ id: 5, filename: 'boleto.pdf' })
    expect(host.textContent).toContain('boleto.pdf')

    host.querySelector('button').click()
    await nextTick()
    expect(picked.value).toBeNull()
  })

  it('refuses any other file without uploading it', async () => {
    await pick('image/png')
    expect(uploadMedia).not.toHaveBeenCalled()
    expect(emit).toHaveBeenCalledOnce()
    expect(picked.value).toBeNull()
  })
})
