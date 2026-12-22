<template>
  <CourtDialog
    :title="t('viajud.action.fileProjudi')"
    :loading="loading"
    :error="error"
    @close="$emit('close')"
  >
    <template v-if="stage === 'review'">
      <p v-if="certificate" class="text-sm">
        {{ t('viajud.filing.projudi.certificate') }}
        <strong class="font-semibold">{{ certificate.titular }}</strong>
        <span v-if="certificate.validade" class="text-muted-foreground">
          · {{ t('viajud.filing.projudi.validUntil', { date: format.day(certificate.validade) }) }}
        </span>
      </p>
      <NoteBox v-else tone="warning">
        <p>{{ t('viajud.filing.projudi.noCertificate') }}</p>
        <Button v-if="store.agent.canManage" size="sm" variant="outline" @click="openCertificate">
          {{ t('viajud.filing.projudi.registerCertificate') }}
        </Button>
      </NoteBox>

      <section v-if="items.length" class="space-y-3">
        <h3 class="ui-subheading">
          {{ t('viajud.filing.projudi.petitions', { count: items.length }) }}
        </h3>
        <ProjudiFilingItem
          v-for="(item, index) in items"
          :key="item.id"
          v-model="items[index]"
          :disabled="sending || !certificate"
        />
      </section>
      <ExcludedCases :cases="excluded" />
      <NoteBox v-if="certificate && items.length" tone="warning">
        {{ t('viajud.filing.projudi.authorize') }}
        {{
          t(
            items.some((item) => item.semCiencia)
              ? 'viajud.filing.projudi.authorizeUnread'
              : 'viajud.filing.projudi.authorizeRead'
          )
        }}
      </NoteBox>
    </template>

    <template v-else-if="stage === 'done'">
      <p class="text-sm">{{ summary }} {{ t('viajud.filing.follow') }}</p>
      <ExcludedCases :cases="excluded" />
    </template>

    <template v-if="stage === 'review' && certificate && items.length" #footer>
      <Button :is-loading="sending" :disabled="!projudiReady(items)" @click="send">
        <IconFile aria-hidden="true" />
        {{ t('viajud.filing.projudi.send', { count: items.length }, items.length) }}
      </Button>
    </template>
  </CourtDialog>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconFile from '~icons/material-symbols/draw-outline-rounded'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import { useViajudStore } from '@main/stores/viajud'
import NoteBox from '../components/NoteBox.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { useViajudFormat } from '../composables/useViajudFormat'
import { errorMessage, useViajudToast } from '../composables/useViajudToast'
import { catalogMatches, projudiItem, projudiPayload, projudiReady } from '../lib/filing'
import CourtDialog from './CourtDialog.vue'
import ExcludedCases from './ExcludedCases.vue'
import ProjudiFilingItem from './ProjudiFilingItem.vue'

const props = defineProps({ ids: { type: Array, required: true } })
const emit = defineEmits(['close'])

const { t } = useI18n()
const router = useRouter()
const store = useViajudStore()
const format = useViajudFormat()
const toast = useViajudToast()
const { refresh } = useViajudActions()

const stage = ref('loading')
const loading = ref(t('viajud.filing.checking'))
const error = ref('')
const certificate = ref(null)
const items = ref([])
const excluded = ref([])
const sending = ref(false)
const summary = ref('')
let closed = false
onBeforeUnmount(() => (closed = true))

// The catalogue is read at the court, one case at a time: they share the server's browser.
const prepare = async () => {
  const { data } = await api.previewProjudiFiling(props.ids)
  const preview = data.data
  certificate.value = preview.certificado
  excluded.value = preview.itens.filter((item) => item.motivo)
  for (const item of preview.itens.filter((other) => !other.motivo)) {
    if (closed) return
    loading.value = t('viajud.filing.projudi.reading', { number: item.numero })
    try {
      const catalog = (await api.getProjudiCatalog(item.id)).data.data
      if (!catalogMatches(item, catalog)) throw new Error(t('viajud.filing.versionChanged'))
      items.value.push(projudiItem(item, catalog))
    } catch (failure) {
      excluded.value.push({ ...item, motivo: errorMessage(failure) })
    }
  }
}

onMounted(async () => {
  try {
    await prepare()
    stage.value = 'review'
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    loading.value = ''
  }
})

const send = async () => {
  if (sending.value || !projudiReady(items.value)) return
  sending.value = true
  try {
    const { data } = await api.fileProjudi(projudiPayload(items.value, certificate.value.digital))
    const { enfileirados: queued, recusados: refused } = data.data
    summary.value = t('viajud.filing.queued', { count: queued.length }, queued.length)
    if (refused.length && !closed) {
      const numbers = new Map(items.value.map((item) => [item.id, item.numero]))
      excluded.value = [
        ...excluded.value,
        ...refused.map((item) => ({ ...item, numero: numbers.get(item.id) }))
      ]
      stage.value = 'done'
      return
    }
    const left = refused.length ? ` ${t('viajud.filing.leftOut', { count: refused.length })}` : ''
    toast[queued.length ? 'success' : 'warning'](summary.value + left)
    if (!closed) emit('close')
  } catch (failure) {
    // Never offer to send again from here: the order may have reached the server.
    const message = `${errorMessage(failure)} ${t('viajud.filing.checkBeforeRetry')}`
    if (closed) toast.error(message)
    else {
      stage.value = 'failed'
      error.value = message
    }
  } finally {
    sending.value = false
    refresh()
  }
}

const openCertificate = () => {
  emit('close')
  router.push({ name: 'viajud-certificate' })
}
</script>
