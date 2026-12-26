<template>
  <CourtDialog
    :title="t('viajud.waiver.eproc.title')"
    :loading="loading"
    :error="error"
    @close="$emit('close')"
  >
    <p v-if="preview?.motivo" class="text-sm font-semibold tabular-nums">{{ preview.numero }}</p>
    <template v-else-if="preview">
      <section class="space-y-3 text-sm">
        <h3 class="ui-subheading tabular-nums">{{ preview.numero }}</h3>
        <p>
          {{
            t(
              'viajud.waiver.eproc.deadlines',
              { count: preview.prazos.length },
              preview.prazos.length
            )
          }}
        </p>
        <ul class="space-y-2">
          <li
            v-for="deadline in preview.prazos"
            :key="deadline.seq"
            class="rounded-lg border border-border px-3.5 py-2.5 [overflow-wrap:anywhere]"
          >
            <span class="font-semibold">{{
              t('viajud.filing.eproc.eventNumber', { number: deadline.seq })
            }}</span>
            <template v-for="detail in details(deadline)" :key="detail"> · {{ detail }}</template>
            <ToneBadge v-if="deadline.pendente" tone="attention" class="ml-2">{{
              t('viajud.waiver.eproc.unopened')
            }}</ToneBadge>
          </li>
        </ul>
        <p v-if="preview.justificativa" class="[overflow-wrap:anywhere]">
          {{ preview.justificativa }}
        </p>
      </section>
      <NoteBox v-if="preview.abrir" tone="warning">
        {{ t(several ? 'viajud.waiver.eproc.willOpenSome' : 'viajud.waiver.eproc.willOpen') }}
        {{ t('viajud.waiver.eproc.howItOpens') }}
      </NoteBox>
      <ClientPending
        v-if="preview.conferir_cliente"
        v-model="clientChecked"
        :preview="preview"
        :several="several"
      />

      <section v-if="stuck.length" class="space-y-2.5 rounded-lg border border-border p-4 text-sm">
        <h3 class="ui-subheading">
          {{ t('viajud.waiver.eproc.stuck', { count: stuck.length }, stuck.length) }}
        </h3>
        <p>
          {{ t('viajud.waiver.eproc.stuckDescription', { count: stuck.length }, stuck.length) }}
        </p>
        <TextList :items="stuck.map(describePdf)" />
        <CheckLine v-model="removeStuck">
          {{ t('viajud.waiver.eproc.removeStuck', { count: stuck.length }, stuck.length) }}
          <template #hint>{{
            t('viajud.waiver.eproc.removeStuckHint', { count: stuck.length }, stuck.length)
          }}</template>
        </CheckLine>
      </section>

      <NoteBox tone="warning">
        {{ t(several ? 'viajud.waiver.eproc.authorizeMany' : 'viajud.waiver.eproc.authorize') }}
        <template v-if="preview.tem_peca">{{ t('viajud.waiver.eproc.keepsPetition') }}</template>
      </NoteBox>
    </template>
    <template v-if="preview && !preview.motivo" #footer>
      <Button
        variant="destructive"
        :is-loading="sending"
        :disabled="!waiverReady(preview, clientChecked)"
        @click="confirm"
      >
        {{
          removeStuck
            ? t('viajud.waiver.eproc.removeAndConfirm', { count: stuck.length }, stuck.length)
            : t(several ? 'viajud.waiver.eproc.confirmMany' : 'viajud.waiver.eproc.confirm')
        }}
      </Button>
    </template>
  </CourtDialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import CheckLine from '../components/CheckLine.vue'
import NoteBox from '../components/NoteBox.vue'
import TextList from '../components/TextList.vue'
import ToneBadge from '../components/ToneBadge.vue'
import { eprocWaiverPayload, waiverReady } from '../lib/filing'
import ClientPending from './ClientPending.vue'
import CourtDialog from './CourtDialog.vue'
import { useWaiver } from './useWaiver'

const props = defineProps({ caseId: { type: Number, required: true } })
const emit = defineEmits(['close'])

const { t } = useI18n()
const { preview, loading, error, clientChecked, sending, send } = useWaiver({
  checking: t('viajud.waiver.eproc.checking'),
  preview: () => api.previewEprocWaiver(props.caseId),
  close: () => emit('close')
})
const removeStuck = ref(false)
const several = computed(() => preview.value.prazos.length > 1)
// PDFs an earlier try found in eproc's selection, used in no act: eproc refuses the waiver with them there.
const stuck = computed(() => preview.value.parados || [])

const details = (deadline) =>
  [
    deadline.ato || t('viajud.notice.title'),
    deadline.data && t('viajud.waiver.eproc.sentAt', { date: deadline.data }),
    deadline.fim && t('viajud.waiver.eproc.dueAt', { date: deadline.fim })
  ].filter(Boolean)
const describePdf = (pdf) =>
  [
    pdf.nome || t('viajud.waiver.eproc.unnamedPdf'),
    pdf.tamanho,
    pdf.enviado && t('viajud.waiver.eproc.addedAt', { date: pdf.enviado }),
    pdf.processo && t('viajud.waiver.eproc.ofCase', { number: pdf.processo })
  ]
    .filter(Boolean)
    .join(' · ')

const confirm = () => {
  if (!waiverReady(preview.value, clientChecked.value)) return
  const body = eprocWaiverPayload(preview.value, {
    clientChecked: clientChecked.value,
    removeStuck: removeStuck.value
  })
  send(() => api.waiveEproc(props.caseId, body))
}
</script>
