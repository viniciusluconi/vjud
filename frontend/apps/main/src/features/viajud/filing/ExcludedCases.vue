<template>
  <section v-if="cases.length" class="space-y-2">
    <h3 class="ui-subheading">{{ t('viajud.filing.excluded', { count: cases.length }) }}</h3>
    <ul class="space-y-2 text-sm">
      <li
        v-for="item in cases"
        :key="item.id"
        class="rounded-lg bg-muted px-3.5 py-2.5 [overflow-wrap:anywhere]"
      >
        <span class="font-semibold tabular-nums">{{ item.numero || `#${item.id}` }}</span>
        <span class="block text-muted-foreground">{{ item.motivo }}</span>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { useI18n } from 'vue-i18n'

// Cases left out of the act, each with the reason: [{ id, numero, motivo }]
defineProps({ cases: { type: Array, required: true } })
const { t } = useI18n()
</script>
