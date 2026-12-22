<template>
  <SectionCard :title="t('viajud.home.errors')">
    <template v-if="total > errors.length" #actions>
      <span class="text-xs text-muted-foreground">
        {{ t('viajud.home.latestOf', { shown: errors.length, total: format.count(total) }) }}
      </span>
    </template>
    <HomeCaseList v-if="rows.length" v-slot="{ row }" :rows="rows">
      <CaseStateBadge :state="row.state" />
      <span class="mt-0.5 block text-xs text-muted-foreground">{{ row.when }}</span>
    </HomeCaseList>
    <EmptyState v-else :icon="IconCheck" :title="t('viajud.home.noErrors')" />
  </SectionCard>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheck from '~icons/material-symbols/check-circle-outline-rounded'
import { useViajudStore } from '@main/stores/viajud'
import CaseStateBadge from '../components/CaseStateBadge.vue'
import EmptyState from '../components/EmptyState.vue'
import SectionCard from '../components/SectionCard.vue'
import { useViajudFormat } from '../composables/useViajudFormat'
import HomeCaseList from './HomeCaseList.vue'

const props = defineProps({
  // [{ id, sistema, numero, estado, mensagem, atualizado_em }], newest first
  errors: { type: Array, required: true },
  total: { type: Number, default: 0 }
})

const { t } = useI18n()
const store = useViajudStore()
const format = useViajudFormat()
const rows = computed(() =>
  props.errors.map((error) => ({
    key: error.id,
    id: error.id,
    number: error.numero,
    text: error.mensagem || store.labelOf(error.sistema),
    state: error.estado,
    when: format.when(error.atualizado_em)
  }))
)
</script>
