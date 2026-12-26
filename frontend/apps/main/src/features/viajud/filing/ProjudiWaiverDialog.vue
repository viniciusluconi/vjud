<template>
  <CourtDialog
    :title="t('viajud.waiver.projudi.title')"
    :loading="loading"
    :error="error"
    @close="$emit('close')"
  >
    <p v-if="preview?.motivo" class="text-sm font-semibold tabular-nums">{{ preview.numero }}</p>
    <template v-else-if="preview">
      <section class="space-y-3">
        <h3 class="ui-subheading tabular-nums">{{ preview.numero }}</h3>
        <div class="rounded-lg border border-border p-4">
          <NoticeDetails :notice="preview.ato" :item="{ sistema: 'projudi' }" />
        </div>
        <p v-if="preview.justificativa" class="text-sm [overflow-wrap:anywhere]">
          {{ preview.justificativa }}
        </p>
        <p v-if="preview.restantes" class="text-sm text-muted-foreground">
          {{ t('viajud.waiver.projudi.others', { count: preview.restantes }, preview.restantes) }}
        </p>
      </section>
      <NoteBox v-if="preview.outras_sem_ciencia" tone="warning">
        {{
          t(
            'viajud.waiver.projudi.opensOthers',
            { count: preview.outras_sem_ciencia },
            preview.outras_sem_ciencia
          )
        }}
      </NoteBox>
      <ClientPending v-if="preview.conferir_cliente" v-model="clientChecked" :preview="preview" />
      <NoteBox tone="warning">
        {{ t('viajud.waiver.projudi.authorize') }}
        <template v-if="preview.tem_peca">{{ t('viajud.waiver.keepsPetition') }}</template>
        <template v-if="preview.tem_peca && preview.restantes">{{
          t('viajud.waiver.projudi.newVersion')
        }}</template>
      </NoteBox>
    </template>
    <template v-if="preview && !preview.motivo" #footer>
      <Button
        variant="destructive"
        :is-loading="sending"
        :disabled="!waiverReady(preview, clientChecked)"
        @click="confirm"
      >
        {{ t('viajud.waiver.projudi.confirm') }}
      </Button>
    </template>
  </CourtDialog>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import NoteBox from '../components/NoteBox.vue'
import NoticeDetails from '../components/NoticeDetails.vue'
import { projudiWaiverPayload, waiverReady } from '../lib/filing'
import ClientPending from './ClientPending.vue'
import CourtDialog from './CourtDialog.vue'
import { useWaiver } from './useWaiver'

const props = defineProps({
  caseId: { type: Number, required: true },
  // The key (`chave`) of the only notice whose deadline is waived.
  noticeKey: { type: String, required: true }
})
const emit = defineEmits(['close'])

const { t } = useI18n()
const { preview, loading, error, clientChecked, sending, send } = useWaiver({
  checking: t('viajud.waiver.projudi.checking'),
  preview: () => api.previewProjudiWaiver({ id: props.caseId, chave: props.noticeKey }),
  close: () => emit('close')
})
const confirm = () => {
  if (waiverReady(preview.value, clientChecked.value)) {
    send(() => api.waiveProjudi(projudiWaiverPayload(preview.value, clientChecked.value)))
  }
}
</script>
