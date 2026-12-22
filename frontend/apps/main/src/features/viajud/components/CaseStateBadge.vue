<template>
  <ToneBadge :tone="STATE_TONES[state]">
    {{ STATE_TONES[state] ? t(`viajud.state.${state}`) : state }}
  </ToneBadge>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { STATE_TONES } from '../lib/cases'
import ToneBadge from './ToneBadge.vue'

defineProps({ state: { type: String, required: true } })
const { t } = useI18n()
</script>
