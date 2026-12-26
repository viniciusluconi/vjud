<template>
  <div v-if="alerts.length" class="space-y-2">
    <NoteBox
      v-for="alert in alerts"
      :key="alert.key"
      :tone="alert.tone"
      :role="alert.tone === 'progress' ? 'status' : undefined"
    >
      <p>
        <strong v-if="alert.title" class="font-semibold">{{ alert.title }}</strong>
        {{ alert.text }}
      </p>
    </NoteBox>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useViajudStore } from '@main/stores/viajud'
import NoteBox from '../components/NoteBox.vue'
import { hasPetition, IN_PROGRESS, isEproc } from '../lib/cases'
import { cleanProgress } from '../lib/text'

const props = defineProps({ item: { type: Object, required: true } })
const { t } = useI18n()
const store = useViajudStore()

const alerts = computed(() => {
  const item = props.item
  const waivedInVersion =
    item.renuncia_na_versao &&
    item.presente &&
    hasPetition(item) &&
    item.renuncia_atos?.some((act) => act.estado !== 'cumprido')
  return [
    item.bloqueado_por &&
      item.bloqueado_por !== store.agent.userId && {
        key: 'owner',
        tone: 'warning',
        text: t('viajud.case.alert.owner', { name: item.bloqueado_nome || t('viajud.owner.other') })
      },
    IN_PROGRESS.has(item.status) && {
      key: 'progress',
      tone: 'progress',
      text: cleanProgress(item.mensagem) || t('viajud.case.alert.processing')
    },
    item.prazo_correndo && {
      key: 'running',
      tone: 'error',
      title: t('viajud.case.alert.runningTitle'),
      text: t('viajud.case.alert.running', { system: store.nameOf(item.sistema) })
    },
    item.prazo_aberto && {
      key: 'open',
      tone: 'warning',
      title: t('viajud.case.alert.openTitle'),
      text: [
        t('viajud.case.alert.open', { system: store.nameOf(item.sistema) }),
        // Until there is another version to file.
        isEproc(item.sistema) && item.protocolo && t('viajud.case.alert.openAgain')
      ]
        .filter(Boolean)
        .join(' ')
    },
    waivedInVersion && {
      key: 'waived',
      tone: 'warning',
      text: t('viajud.case.alert.waivedVersion')
    },
    item.status === 'erro' && {
      key: 'error',
      tone: 'error',
      text: item.mensagem || t('viajud.case.alert.failed')
    },
    item.nova_intimacao && { key: 'new', tone: 'warning', text: t('viajud.case.alert.newNotice') },
    !item.presente && { key: 'gone', tone: 'info', text: t('viajud.case.alert.offList') }
  ].filter(Boolean)
})
</script>
