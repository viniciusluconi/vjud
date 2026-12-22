<template>
  <!-- The court did not confirm: whoever sent it looks there and says what happened. -->
  <div class="flex flex-wrap gap-2">
    <Button size="sm" variant="outline" @click="settle(true)">{{ t(registerKey) }}</Button>
    <Button size="sm" variant="outline" @click="settle(false)">{{ t(absentKey) }}</Button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@shared-ui/components/ui/button'
import { useViajudActions } from '../composables/useViajudActions'
import { isEproc } from '../lib/cases'

const props = defineProps({
  item: { type: Object, required: true },
  record: { type: Object, required: true },
  // A Projudi waiver, which has its own records; an eproc one is a filing with `renuncia`.
  waiver: { type: Boolean, default: false }
})
const { t } = useI18n()
const actions = useViajudActions()
const eproc = computed(() => isEproc(props.item.sistema))
const isWaiver = computed(() => props.waiver || Boolean(props.record.renuncia))

const registerKey = computed(() =>
  !eproc.value
    ? 'viajud.settle.registerProjudi'
    : isWaiver.value
      ? 'viajud.settle.registerEprocWaiver'
      : 'viajud.settle.registerEprocPetition'
)
const absentKey = computed(() =>
  isWaiver.value
    ? 'viajud.settle.noWaiver'
    : eproc.value
      ? 'viajud.settle.noPetition'
      : 'viajud.settle.noMovement'
)
const settle = (happened) =>
  actions.settle(props.item, props.record, { waiver: props.waiver, happened })
</script>
