<template>
  <ToneBadge v-if="secondInstance" tone="plain">{{ t('viajud.tag.secondInstance') }}</ToneBadge>
  <ToneBadge v-if="item.prazo_correndo" tone="error" :title="t('viajud.tag.runningHint')">
    {{ t('viajud.tag.running') }}
  </ToneBadge>
  <ToneBadge v-if="item.prazo_aberto" tone="attention" :title="t('viajud.tag.openHint')">
    {{ t('viajud.tag.open') }}
  </ToneBadge>
  <ToneBadge v-if="item.nova_intimacao" tone="new">{{ t('viajud.tag.newNotice') }}</ToneBadge>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useViajudStore } from '@main/stores/viajud'
import ToneBadge from '../components/ToneBadge.vue'

const props = defineProps({ item: { type: Object, required: true } })
const { t } = useI18n()
const store = useViajudStore()
const secondInstance = computed(
  () =>
    store.systemById(props.item.sistema)?.grau === 2 ||
    (props.item.intimacoes || []).some((notice) => notice.grau === 2)
)
</script>
