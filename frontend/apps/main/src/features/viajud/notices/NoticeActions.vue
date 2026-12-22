<template>
  <div
    class="flex items-center gap-1"
    role="group"
    :aria-label="t('viajud.action.groupFor', { number: item.numero })"
  >
    <CaseActionButton
      v-if="actions.primary"
      :action="actions.primary"
      :case-number="item.numero"
      :variant="secondary.includes(actions.primary.action) ? 'outline' : ''"
      @run="$emit('run', $event)"
    />
    <CaseActionsMenu
      :actions="actions.others"
      :case-number="item.numero"
      @run="$emit('run', $event)"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useViajudStore } from '@main/stores/viajud'
import CaseActionButton from '../components/CaseActionButton.vue'
import CaseActionsMenu from '../components/CaseActionsMenu.vue'
import { rowActions } from '../lib/cases'

const props = defineProps({
  item: { type: Object, required: true },
  row: { type: Object, required: true },
  first: { type: Boolean, default: true }
})
defineEmits(['run'])
const { t } = useI18n()
const store = useViajudStore()

// A list full of filled buttons has no main one: only filing and what needs checking stand out.
const secondary = ['ver', 'renunciar', 'gerar', 'analisar', 'cancelar']
const actions = computed(() => rowActions(props.item, props.row, store.agent, props.first))
</script>
