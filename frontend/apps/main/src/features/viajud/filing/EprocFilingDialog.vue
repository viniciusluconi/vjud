<template>
  <CourtDialog
    ref="dialog"
    :title="t('viajud.action.fileEproc')"
    :loading="loading"
    :error="error"
    @close="$emit('close')"
  >
    <template v-if="stage === 'review'">
      <EprocFilingItem
        v-for="(item, index) in items"
        :key="item.id"
        v-model="items[index]"
        :batch="items.length > 1"
        :disabled="sending"
        :querying="queries[item.id]?.running"
        :answered="queries[item.id]?.answered"
        :failure="queries[item.id]?.error"
        :problem="problems[item.id]"
        @query="query(index)"
      />
      <ExcludedCases :cases="excluded" />
      <NoteBox v-if="items.length" tone="warning">
        {{
          t(
            items.some((item) => item.abrir)
              ? 'viajud.filing.eproc.authorizeOpening'
              : 'viajud.filing.eproc.authorize'
          )
        }}
      </NoteBox>
    </template>
    <template v-else-if="stage === 'done'">
      <p class="text-sm">{{ summary }}</p>
      <ExcludedCases :cases="excluded" />
    </template>

    <template v-if="stage === 'review' && items.length" #footer>
      <p v-if="waiting" class="mr-auto text-xs text-muted-foreground">
        {{ t('viajud.filing.eproc.waiting') }}
      </p>
      <Button :is-loading="sending" :disabled="!eprocReady(items)" @click="send">
        <IconFile aria-hidden="true" />
        {{
          t('viajud.filing.eproc.send', { count: included.length }, Math.max(1, included.length))
        }}
      </Button>
    </template>
  </CourtDialog>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconFile from '~icons/material-symbols/draw-outline-rounded'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import NoteBox from '../components/NoteBox.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { errorMessage, useViajudToast } from '../composables/useViajudToast'
import {
  applyEprocOptions,
  eprocForm,
  eprocItem,
  eprocProblem,
  eprocReady,
  resetEprocOptions
} from '../lib/filing'
import CourtDialog from './CourtDialog.vue'
import EprocFilingItem from './EprocFilingItem.vue'
import ExcludedCases from './ExcludedCases.vue'

const props = defineProps({ ids: { type: Array, required: true } })
const emit = defineEmits(['close'])

const { t } = useI18n()
const toast = useViajudToast()
const { refresh } = useViajudActions()

const dialog = ref(null)
const stage = ref('loading')
const loading = ref(t('viajud.filing.checking'))
const error = ref('')
const items = ref([])
const excluded = ref([])
const sending = ref(false)
const summary = ref('')
// By case: the query of its event at eproc, and what is missing to send it.
const queries = reactive({})
const problems = reactive({})
let closed = false
onBeforeUnmount(() => (closed = true))

const included = computed(() => items.value.filter((item) => item.incluido))
const waiting = computed(() => included.value.some((item) => queries[item.id]?.running))

// Asks eproc what the chosen event takes. An answer for an event changed meanwhile is dropped.
const query = async (index) => {
  const { id, versao, assinatura, evento } = items.value[index]
  const turn = (queries[id]?.turn || 0) + 1
  queries[id] = { turn, running: true, answered: false, error: '' }
  items.value[index] = resetEprocOptions(items.value[index])
  try {
    const { data } = await api.getEprocOptions(id, { versao, assinatura, evento })
    if (closed || queries[id].turn !== turn) return
    items.value[index] = applyEprocOptions(items.value[index], data.data)
    queries[id].answered = Boolean(items.value[index].evento)
  } catch (failure) {
    if (!closed && queries[id].turn === turn) queries[id].error = errorMessage(failure)
  } finally {
    if (queries[id].turn === turn) queries[id].running = false
  }
}

onMounted(async () => {
  try {
    const { data } = await api.previewEprocFiling(props.ids)
    excluded.value = data.data.itens.filter((item) => item.motivo)
    items.value = data.data.itens
      .filter((item) => !item.motivo)
      .map((item) => eprocItem(item, data.data))
    stage.value = 'review'
  } catch (failure) {
    error.value = errorMessage(failure)
    return
  } finally {
    loading.value = ''
  }
  // One at a time: each query takes the server's browser.
  for (let index = 0; index < items.value.length; index++) {
    if (closed) return
    if (!queries[items.value[index].id]) await query(index)
  }
})

// What was missing is checked again as the agent fills it in.
watch(
  items,
  () => {
    for (const item of items.value) {
      if (!problems[item.id]) continue
      const problem = item.incluido && eprocProblem(item)
      problems[item.id] = problem ? t(problem.key, problem.params || {}) : ''
    }
  },
  { deep: true }
)

const send = async () => {
  if (sending.value || !eprocReady(items.value)) return
  let missing = false
  for (const item of included.value) {
    const problem = eprocProblem(item)
    problems[item.id] = problem ? t(problem.key, problem.params || {}) : ''
    missing ||= Boolean(problem)
  }
  if (missing) {
    toast.error(t('viajud.filing.eproc.missing'))
    await nextTick()
    dialog.value?.showProblem()
    return
  }

  sending.value = true
  const refused = []
  let queued = 0
  for (const item of included.value) {
    try {
      await api.fileEproc(item.id, eprocForm(item))
      queued++
    } catch (failure) {
      refused.push({ id: item.id, numero: item.numero, motivo: errorMessage(failure) })
    }
  }
  sending.value = false
  summary.value = t('viajud.filing.eproc.queued', { count: queued }, queued)
  refresh()
  if (refused.length && !closed) {
    excluded.value = [...excluded.value, ...refused]
    stage.value = 'done'
    return
  }
  toast[queued ? 'success' : 'error'](
    summary.value + (refused.length ? ` ${t('viajud.filing.eproc.checkLeftOut')}` : '')
  )
  if (!closed) emit('close')
}
</script>
