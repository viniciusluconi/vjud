<template>
  <ViajudPage :title="t('viajud.nav.calculation')">
    <Spinner v-if="!options && !error" />
    <NoteBox v-if="error" tone="error">
      <p>{{ error }}</p>
      <Button size="sm" variant="outline" @click="load">{{ t('viajud.action.tryAgain') }}</Button>
    </NoteBox>
    <div
      v-if="options"
      class="mx-auto grid w-full max-w-[1400px] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]"
    >
      <div class="min-w-0 space-y-4">
        <CalculationForm
          v-model="calculation.form"
          :options="options"
          :running="running"
          @calculate="calculate"
          @document="createDocument"
          @clear="clear"
        />
        <CalculationResult
          v-if="calculation.result"
          ref="result"
          :result="calculation.result"
          :files="calculation.files"
        />
      </div>
      <IndexesCard
        v-if="options.status_indices"
        :status="options.status_indices"
        :can-update="store.agent.canWrite"
        :updating="updating"
        @update="updateIndexes"
      />
    </div>
  </ViajudPage>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import api from '@main/api/viajud'
import { useViajudStore } from '@main/stores/viajud'
import CalculationForm from '@main/features/viajud/calculation/CalculationForm.vue'
import CalculationResult from '@main/features/viajud/calculation/CalculationResult.vue'
import IndexesCard from '@main/features/viajud/calculation/IndexesCard.vue'
import { calculation } from '@main/features/viajud/calculation/calculationState'
import NoteBox from '@main/features/viajud/components/NoteBox.vue'
import ViajudPage from '@main/features/viajud/components/ViajudPage.vue'
import { errorMessage, useViajudToast } from '@main/features/viajud/composables/useViajudToast'
import { calculationPayload, newCalculation } from '@main/features/viajud/lib/calculation'

// The update runs on the server and gives no notice of its end, so the tables are read until it is over.
const INDEX_CHECK_MS = 3000

const { t } = useI18n()
const store = useViajudStore()
const toast = useViajudToast()
const options = ref(null)
const error = ref('')
const running = ref('')
const updating = ref(false)
const result = ref(null)
let updateTimer = null

const load = async () => {
  try {
    const { data } = await api.getCalculationOptions()
    calculation.form ??= newCalculation(data.data)
    options.value = data.data
    error.value = ''
  } catch (failure) {
    error.value = errorMessage(failure)
  }
}
onMounted(load)
onBeforeUnmount(() => {
  updating.value = false
  clearTimeout(updateTimer)
})

const run = async (kind, request, read) => {
  if (running.value) return
  running.value = kind
  try {
    const { data } = await request(calculationPayload(calculation.form))
    const { result: answer, files } = read(data.data)
    calculation.result = answer
    calculation.files = files
    await nextTick()
    result.value?.show()
  } catch (failure) {
    toast.error(failure)
  } finally {
    running.value = ''
  }
}
const calculate = () => run('calculate', api.calculate, (data) => ({ result: data, files: [] }))
const createDocument = () =>
  run('document', api.createStatement, (data) => ({
    result: data.resultado,
    files: data.arquivos || []
  }))

const clear = () =>
  Object.assign(calculation, { form: newCalculation(options.value), result: null, files: [] })

const followUpdate = () => {
  updateTimer = setTimeout(async () => {
    await load()
    if (!updating.value) return
    const { atualizando, series } = options.value.status_indices
    if (atualizando) return followUpdate()
    updating.value = false
    if (series.some((one) => one.falhou)) toast.error(t('viajud.indexes.updateFailed'))
  }, INDEX_CHECK_MS)
}

const updateIndexes = async () => {
  updating.value = true
  try {
    await api.updateIndexes()
    toast.info(t('viajud.indexes.updating'))
    followUpdate()
  } catch (failure) {
    updating.value = false
    toast.error(failure)
  }
}
</script>
