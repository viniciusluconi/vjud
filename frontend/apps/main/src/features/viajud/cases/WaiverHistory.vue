<template>
  <SectionCard :title="t('viajud.history.waivers')">
    <ul class="divide-y divide-border/60 text-sm">
      <li
        v-for="record in item.renuncias"
        :key="record.id"
        class="space-y-1.5 py-3 first:pt-1 last:pb-0"
      >
        <p class="font-semibold [overflow-wrap:anywhere]">{{ record.ato?.evento }}</p>
        <p class="text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {{
            [record.ato?.data_envio, record.ato?.linhas?.[0] || record.ato?.parte_juizo]
              .filter(Boolean)
              .join(' · ')
          }}
        </p>
        <NoteBox
          v-if="['incerto', 'falhou'].includes(record.estado)"
          :tone="record.estado === 'incerto' ? 'warning' : 'error'"
        >
          {{ record.mensagem }}
        </NoteBox>
        <p v-else-if="record.mensagem">{{ record.mensagem }}</p>
        <p v-if="record.recibo" class="font-semibold">
          {{ t('viajud.message.receipt', { receipt: record.recibo }) }}
        </p>
        <p class="text-xs text-muted-foreground">
          {{ [format.when(record.atualizado_em), record.usuario].filter(Boolean).join(' · ') }}
        </p>
        <SettleActions
          v-if="canReconcile(record, store.agent)"
          :item="item"
          :record="record"
          waiver
        />
      </li>
    </ul>
  </SectionCard>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { useViajudStore } from '@main/stores/viajud'
import NoteBox from '../components/NoteBox.vue'
import SectionCard from '../components/SectionCard.vue'
import { useViajudFormat } from '../composables/useViajudFormat'
import { canReconcile } from '../lib/cases'
import SettleActions from './SettleActions.vue'

defineProps({ item: { type: Object, required: true } })
const { t } = useI18n()
const store = useViajudStore()
const format = useViajudFormat()
</script>
