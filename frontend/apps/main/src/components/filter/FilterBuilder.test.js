// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, inject, nextTick, provide, ref } from 'vue'
import { createI18n } from 'vue-i18n'
import texts from '../../../../../../i18n/pt-BR.json'
import { FIELD_OPERATORS, FIELD_TYPE } from '@/constants/filterConfig'
import FilterBuilder from './FilterBuilder.vue'

// A list whose options are always there, to be chosen with a click.
vi.mock('@shared-ui/components/ui/select', () => {
  const part = { setup: (_, { slots }) => () => slots.default?.() }
  return {
    Select: {
      props: ['modelValue'],
      emits: ['update:modelValue'],
      setup (props, { emit, slots }) {
        provide('choose', (value) => emit('update:modelValue', value))
        return () => h('div', { class: 'list', 'data-value': props.modelValue }, slots.default())
      }
    },
    SelectContent: part,
    SelectGroup: part,
    SelectTrigger: part,
    SelectValue: { render: () => null },
    SelectItem: {
      props: ['value'],
      setup (props, { slots }) {
        const choose = inject('choose')
        return () => h('button', { class: 'option', onClick: () => choose(props.value) }, slots.default())
      }
    }
  }
})
vi.mock('@/components/combobox/SelectCombobox.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/combobox/SelectAgentCombobox.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/combobox/SelectTeamCombobox.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/combobox/SelectTagCombobox.vue', () => ({ default: { render: () => null } }))

const fields = [
  { field: 'ip', label: 'Endereço IP', model: 'activity_logs', type: FIELD_TYPE.TEXT, operators: FIELD_OPERATORS.TEXT },
  { field: 'created_at', label: 'Data', model: 'activity_logs', type: FIELD_TYPE.DATE, operators: FIELD_OPERATORS.DATE },
  { field: 'tags', label: 'Etiquetas', model: 'activity_logs', type: FIELD_TYPE.MULTI_SELECT, operators: FIELD_OPERATORS.MULTI_SELECT }
]
const filters = ref([])
let app

const mount = async (value) => {
  filters.value = value
  app = createApp({
    render: () => h(FilterBuilder, { fields, modelValue: filters.value, 'onUpdate:modelValue': (v) => (filters.value = v) })
  })
  app.use(createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': texts } }))
  app.mount('#app')
  await nextTick()
}
beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>'
})
afterEach(() => app.unmount())

const lists = () => [...document.querySelectorAll('.list')]
const options = (list) => [...list.querySelectorAll('.option')]
const choose = async (list, name) => {
  options(list).find((el) => el.textContent.trim() === name).click()
  await nextTick()
}

const ip = { field: 'ip', model: 'activity_logs', operator: 'equals', value: '10.0.0.1' }
const date = { field: 'created_at', model: 'activity_logs', operator: 'between', value: '2026-12-01,2026-12-25' }

it('keeps the other conditions as they were when one leaves', async () => {
  await mount([{ ...ip }, { ...date }])
  document.querySelector(`[aria-label="${texts['globals.messages.close']}"]`).click()
  await nextTick()
  expect(filters.value).toEqual([date])
})

it('starts the condition over when its field changes', async () => {
  await mount([{ ...ip }, { ...date }])
  await choose(lists()[0], 'Data')
  expect(filters.value).toEqual([{ field: 'created_at', model: 'activity_logs', operator: '', value: '' }, date])
  await choose(lists()[0], 'Etiquetas')
  expect(filters.value[0]).toEqual({ field: 'tags', model: 'activity_logs', operator: '', value: [] })
  // The same field again changes nothing.
  await choose(lists()[2], 'Data')
  expect(filters.value[1]).toEqual(date)
})

it('names the operators', async () => {
  await mount([{ ...ip }, { field: 'tags', model: 'activity_logs', operator: 'contains', value: [] }])
  expect(options(lists()[1]).map((el) => el.textContent.trim())).toEqual([
    'é igual a', 'é diferente de', 'está preenchido', 'não está preenchido', 'contém', 'não contém'
  ])
  expect(options(lists()[3]).map((el) => el.textContent.trim())).toEqual([
    'contém qualquer um de', 'não contém nenhum de', 'está preenchido', 'não está preenchido'
  ])
})
