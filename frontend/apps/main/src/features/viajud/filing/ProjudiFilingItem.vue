<template>
  <section class="space-y-4 rounded-lg border border-border p-4">
    <div class="space-y-2">
      <h4 class="ui-subheading tabular-nums">{{ item.numero }}</h4>
      <p class="text-xs text-muted-foreground">
        {{ t('viajud.case.version', { version: item.versao }) }} ·
        {{ t('viajud.count.notices', { count: item.intimacoes }, item.intimacoes) }}
      </p>
      <ul class="space-y-1">
        <li v-for="file in item.arquivos" :key="file.caminho">
          <PdfLink :name="file.nome" @open="openFile(viewerFile(file))" />
        </li>
      </ul>
    </div>

    <div class="space-y-2">
      <p :id="typeId" class="text-sm font-semibold">{{ t('viajud.filing.projudi.type') }}</p>
      <ComboBox
        v-model="item.tipo"
        align="start"
        :items="item.tipos"
        :disabled="disabled"
        :placeholder="t('viajud.filing.projudi.chooseType')"
        :aria-labelledby="typeId"
        button-class="h-auto min-h-10 whitespace-normal rounded-lg font-normal [&_.truncate]:whitespace-normal"
      />
      <p class="text-xs text-muted-foreground">
        {{
          t(
            item.sugerido ? 'viajud.filing.projudi.suggested' : 'viajud.filing.projudi.notSuggested'
          )
        }}
      </p>
      <NoteBox v-if="item.semCiencia" tone="warning">{{
        t('viajud.filing.projudi.unread')
      }}</NoteBox>
    </div>

    <CheckLine v-model="item.urgente" :disabled="disabled">
      {{ t('viajud.filing.projudi.urgent') }}
      <template #hint>{{ t('viajud.filing.projudi.urgentHint') }}</template>
    </CheckLine>

    <div class="space-y-3">
      <div
        v-for="(extra, index) in item.anexos"
        :key="extra.key"
        class="space-y-2 rounded-lg bg-muted p-3"
      >
        <div class="flex items-start gap-2">
          <PdfLink
            class="min-w-0 flex-1"
            :name="extra.nome"
            @open="openFile({ name: extra.nome, url: extra.url })"
          />
          <ToneBadge>{{ t('viajud.filing.projudi.others') }}</ToneBadge>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            :disabled="disabled"
            :aria-label="t('viajud.filing.removePdf', { name: extra.nome })"
            @click="remove(index)"
          >
            <IconClose aria-hidden="true" />
          </Button>
        </div>
        <p
          v-if="!extra.token"
          class="flex items-center gap-1.5 text-xs text-muted-foreground"
          role="status"
        >
          <Spinner size="xs" :absolute="false" />{{ t('viajud.filing.uploading') }}
        </p>
        <div class="space-y-1.5">
          <Label :for="extra.key">{{ t('viajud.filing.description') }}</Label>
          <Input
            :id="extra.key"
            v-model="extra.descricao"
            maxlength="120"
            :disabled="disabled"
            :placeholder="t('viajud.filing.descriptionPlaceholder')"
          />
        </div>
      </div>
      <AddPdfs
        :disabled="disabled || item.anexos.length >= MAX_PROJUDI_EXTRAS"
        :label="t('viajud.filing.addPdfsTo', { number: item.numero })"
        @add="add"
      >
        {{ t('viajud.filing.projudi.extrasHint') }}
      </AddPdfs>
    </div>
  </section>
</template>

<script setup>
import { onBeforeUnmount, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import ComboBox from '@shared-ui/components/ui/combobox/ComboBox.vue'
import { Input } from '@shared-ui/components/ui/input'
import { Label } from '@shared-ui/components/ui/label'
import { Spinner } from '@shared-ui/components/ui/spinner'
import CheckLine from '../components/CheckLine.vue'
import NoteBox from '../components/NoteBox.vue'
import ToneBadge from '../components/ToneBadge.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { errorMessage, useViajudToast } from '../composables/useViajudToast'
import { MAX_PROJUDI_EXTRAS } from '../lib/filing'
import { viewerFile } from '../lib/files'
import PdfLink from './PdfLink.vue'
import AddPdfs from './AddPdfs.vue'

defineProps({ disabled: { type: Boolean, default: false } })
// From projudiItem; the dialog reads it back when sending.
const item = defineModel({ type: Object, required: true })

const { t } = useI18n()
const toast = useViajudToast()
const { openFile } = useViajudActions()
const typeId = useId()
let count = 0

// Each PDF goes to the server as soon as it is picked; the order to file carries only its token.
const upload = async (extra, file) => {
  const form = new FormData()
  form.append('arquivo', file, file.name)
  try {
    const { data } = await api.uploadFilingPdf(item.value.id, form)
    extra.token = data.data.token
  } catch (error) {
    const index = item.value.anexos.indexOf(extra)
    if (index >= 0) remove(index)
    toast.error(`${file.name}: ${errorMessage(error)}`)
  }
}

const add = (files) => {
  const room = MAX_PROJUDI_EXTRAS - item.value.anexos.length
  if (files.length > room) toast.warning(t('viajud.filing.tooMany', { count: MAX_PROJUDI_EXTRAS }))
  for (const file of files.slice(0, room)) {
    item.value.anexos.push({
      key: `${typeId}-extra-${++count}`,
      nome: file.name,
      url: URL.createObjectURL(file),
      token: '',
      descricao: ''
    })
    upload(item.value.anexos.at(-1), file)
  }
}

const remove = (index) => {
  URL.revokeObjectURL(item.value.anexos[index].url)
  item.value.anexos.splice(index, 1)
}
onBeforeUnmount(() => item.value.anexos.forEach((extra) => URL.revokeObjectURL(extra.url)))
</script>
