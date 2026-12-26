<template>
  <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
    <div class="min-w-0">
      <PetitionViewer
        v-if="pdf"
        :key="`${pdf.caminho}|${item.versao}`"
        v-model:expanded="expanded"
        :file="viewerFile(pdf)"
      />
      <div
        v-else
        class="box flex min-h-[18rem] items-center justify-center bg-card lg:min-h-[32rem]"
      >
        <EmptyState :icon="IconPetition" :title="missing.title" :description="missing.description">
          <Button v-if="missing.docx" @click="actions.openFile(viewerFile(missing.docx))">
            {{ t('viajud.petition.openWord') }}
          </Button>
        </EmptyState>
      </div>
    </div>

    <aside class="min-w-0 space-y-4">
      <AdjustPetition v-if="canAdjust" :item="item" :disabled="!editable" />
      <SectionCard v-if="item.arquivos?.length" :title="t('globals.terms.file', 2)">
        <template v-if="item.arquivos.length > 1" #actions>
          <Button size="xs" variant="ghost" @click="actions.run({ action: 'zip' }, item)">
            <IconDownload aria-hidden="true" />
            {{ t('viajud.action.downloadAll') }}
          </Button>
        </template>
        <FileList :files="item.arquivos" />
      </SectionCard>
      <CaseOrientation :key="item.id" :item="item" :disabled="!editable" />
      <SuggestedRule
        v-if="store.agent.canWrite && item.resultado?.regra_sugerida?.trim()"
        :item="item"
      />
    </aside>
  </div>
</template>

<script setup>
import { computed, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconPetition from '~icons/material-symbols/edit-document-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { useViajudStore } from '@main/stores/viajud'
import EmptyState from '../components/EmptyState.vue'
import FileList from '../components/FileList.vue'
import SectionCard from '../components/SectionCard.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { IN_PROGRESS, isSelectable } from '../lib/cases'
import { petitionDocx, petitionPdf, viewerFile } from '../lib/files'
import AdjustPetition from './AdjustPetition.vue'
import CaseOrientation from './CaseOrientation.vue'
import PetitionViewer from './PetitionViewer.vue'
import SuggestedRule from './SuggestedRule.vue'

const props = defineProps({ item: { type: Object, required: true } })
// The petition over the whole window.
const expanded = defineModel('expanded', { type: Boolean, default: false })
const { t } = useI18n()
const store = useViajudStore()
const actions = useViajudActions()

const pdf = computed(() => petitionPdf(props.item.arquivos))
// A petition that gets ready with the tab open shows in the page: the agent may be typing beside it.
watchEffect(() => {
  if (expanded.value && !pdf.value) expanded.value = false
})
const editable = computed(
  () => store.agent.canWrite && isSelectable(props.item, store.agent.userId)
)
const canAdjust = computed(
  () => store.agent.canWrite && props.item.resultado?.gerar_peca !== undefined
)

// Why there is no petition to show, in the order the agent would ask.
const missing = computed(() => {
  const docx = petitionDocx(props.item.arquivos)
  if (docx) {
    return {
      docx,
      title: t('viajud.petition.onlyWord'),
      description: t('viajud.petition.onlyWordDescription')
    }
  }
  if (IN_PROGRESS.has(props.item.status)) {
    return {
      title: t('viajud.petition.preparing'),
      description: t('viajud.petition.preparingDescription')
    }
  }
  if (props.item.resultado?.gerar_peca === false) {
    return { title: t('viajud.petition.none'), description: t('viajud.petition.noneDescription') }
  }
  return { title: t('viajud.petition.notYet'), description: t('viajud.petition.notYetDescription') }
})
</script>
