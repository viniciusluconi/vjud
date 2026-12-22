<template>
  <div class="min-w-0 space-y-1">
    <div class="flex flex-wrap items-center gap-1.5">
      <CaseStateBadge :state="caseState(item, act)" />
      <ToneBadge
        v-if="item.resumo?.gerar_peca === false && item.resumo.depende_do_cliente"
        tone="attention"
      >
        {{ t('viajud.tag.dependsOnClient') }}
      </ToneBadge>
    </div>
    <p
      v-if="text"
      class="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]"
      :title="text"
    >
      {{ text }}
    </p>
    <p
      v-for="receipt in row.receipts(item, act)"
      :key="receipt"
      class="text-xs text-muted-foreground"
    >
      {{ t('viajud.message.receipt', { receipt }) }}
    </p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CaseStateBadge from '../components/CaseStateBadge.vue'
import ToneBadge from '../components/ToneBadge.vue'
import { caseState } from '../lib/cases'
import { useNoticeRow } from './useNoticeRow'

const props = defineProps({
  item: { type: Object, required: true },
  // The waiver of the row's notice; undefined when the row is about the whole case.
  act: { type: Object, default: undefined }
})
const { t } = useI18n()
const row = useNoticeRow()
const text = computed(() => row.message(props.item, props.act))
</script>
