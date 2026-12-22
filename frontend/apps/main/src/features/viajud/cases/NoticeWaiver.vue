<template>
  <div v-if="act.recibo" class="flex flex-wrap items-center gap-2 pt-1">
    <CaseStateBadge state="renunciado" />
    <span class="text-muted-foreground">{{
      t('viajud.message.receipt', { receipt: act.recibo })
    }}</span>
  </div>
  <div
    v-else-if="['preparando', 'enviando'].includes(act.estado)"
    class="flex flex-wrap items-center gap-2 pt-1"
  >
    <CaseStateBadge state="renunciando" />
    <span class="text-muted-foreground">{{ act.mensagem }}</span>
  </div>
  <Button
    v-else-if="act.pode && store.agent.canFile && isSelectable(item, store.agent.userId)"
    size="sm"
    variant="outline"
    :aria-label="`${t('viajud.action.waiveThis')} · ${item.numero}`"
    @click="actions.run({ action: 'renunciar', chave: act.chave }, item)"
  >
    <IconWaive aria-hidden="true" />
    {{ t('viajud.action.waiveThis') }}
  </Button>
  <p v-else-if="act.motivo && store.agent.canFile" class="text-xs text-muted-foreground">
    {{ act.motivo }}
  </p>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import IconWaive from '~icons/material-symbols/event-busy-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { useViajudStore } from '@main/stores/viajud'
import CaseStateBadge from '../components/CaseStateBadge.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { isSelectable } from '../lib/cases'

defineProps({
  item: { type: Object, required: true },
  // The notice's entry in `renuncia_atos`.
  act: { type: Object, required: true }
})
const { t } = useI18n()
const store = useViajudStore()
const actions = useViajudActions()
</script>
