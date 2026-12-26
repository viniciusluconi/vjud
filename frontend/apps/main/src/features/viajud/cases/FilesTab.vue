<template>
  <CaseColumns>
    <SectionCard :title="t('viajud.files.readInFull')" :count="inFull.length">
      <CaseDocuments v-if="inFull.length" :case-id="item.id" :documents="inFull" />
      <p v-else class="text-sm text-muted-foreground">{{ t('viajud.files.none') }}</p>
    </SectionCard>
    <FoldingCard v-if="others.length" :title="t('viajud.files.others', { count: others.length })">
      <CaseDocuments :case-id="item.id" :documents="others" />
    </FoldingCard>

    <template #side>
      <SectionCard :title="t('viajud.files.about')">
        <p class="text-sm">{{ summary }}</p>
        <p class="mt-2 text-xs text-muted-foreground">{{ t('viajud.files.explanation') }}</p>
        <Button
          v-for="file in complete"
          :key="file.caminho"
          size="sm"
          variant="outline"
          class="mt-3"
          @click="actions.openFile(viewerFile(file))"
        >
          <IconView aria-hidden="true" />
          {{ file.rotulo || t('viajud.file.processo_completo') }}
        </Button>
      </SectionCard>
      <SectionCard v-if="collection.avisos?.length" :title="t('viajud.files.warnings')">
        <NoteBox tone="warning">
          <p v-for="warning in collection.avisos" :key="warning">{{ warning }}</p>
        </NoteBox>
      </SectionCard>
    </template>
  </CaseColumns>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconView from '~icons/material-symbols/visibility-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import NoteBox from '../components/NoteBox.vue'
import SectionCard from '../components/SectionCard.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { useViajudFormat } from '../composables/useViajudFormat'
import { viewerFile } from '../lib/files'
import CaseColumns from './CaseColumns.vue'
import CaseDocuments from './CaseDocuments.vue'
import FoldingCard from './FoldingCard.vue'

const props = defineProps({ item: { type: Object, required: true } })
const { t } = useI18n()
const actions = useViajudActions()
const format = useViajudFormat()

const collection = computed(() => props.item.coleta)
const documents = computed(() => collection.value.documentos || [])
const inFull = computed(() => documents.value.filter((document) => document.integra !== false))
const others = computed(() => documents.value.filter((document) => document.integra === false))
const complete = computed(() =>
  (props.item.arquivos || []).filter((file) => file.tipo === 'processo_completo')
)
const summary = computed(() => {
  const { coletado_em: at, paginas: pages, origem: origin } = collection.value
  const count = documents.value.length
  return [
    at && t('viajud.files.fetched', { when: format.when(at) }),
    t('viajud.count.documents', { count }, count),
    pages && t('viajud.count.pages', { count: pages }, pages),
    t(origin === 'exportacao' ? 'viajud.files.fromExport' : 'viajud.files.oneByOne')
  ]
    .filter(Boolean)
    .join(' · ')
})
</script>
