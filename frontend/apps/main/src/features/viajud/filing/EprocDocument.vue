<template>
  <div class="space-y-3 rounded-lg bg-muted p-3">
    <div class="flex items-start gap-2">
      <PdfLink class="min-w-0 flex-1" :name="document.nome" @open="review" />
      <Button
        v-if="document.arquivo"
        type="button"
        size="icon-xs"
        variant="ghost"
        :disabled="disabled"
        :aria-label="t('viajud.filing.removePdf', { name: document.nome })"
        @click="$emit('remove')"
      >
        <IconClose aria-hidden="true" />
      </Button>
    </div>
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="min-w-0 space-y-1.5">
        <Label :for="`${id}-type`">{{ t('viajud.filing.eproc.type') }}</Label>
        <!-- A PDF from the computer is always OUTROS, by the name eproc gives it. -->
        <p v-if="document.arquivo" :id="`${id}-type`" class="flex min-h-10 items-center">
          <ToneBadge :tone="document.tipo ? 'plain' : 'error'">
            {{ document.tipo || t('viajud.filing.eproc.othersMissing') }}
          </ToneBadge>
        </p>
        <Select v-else v-model="document.tipo" :disabled="disabled">
          <SelectTrigger :id="`${id}-type`" class="bg-card">
            <SelectValue :placeholder="t('viajud.filing.eproc.chooseType')" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem v-for="type in types" :key="type" :value="type">{{ type }}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="min-w-0 space-y-1.5">
        <Label :for="`${id}-secrecy`">{{ t('viajud.filing.eproc.secrecy') }}</Label>
        <Select v-model="document.sigilo" :disabled="disabled">
          <SelectTrigger :id="`${id}-secrecy`" class="bg-card"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="level in secrecy" :key="level" :value="level">{{
              level
            }}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
    <div v-if="needsDescription(document)" class="space-y-1.5">
      <Label :for="`${id}-description`">{{ t('viajud.filing.description') }}</Label>
      <Input
        :id="`${id}-description`"
        v-model="document.observacao"
        class="bg-card"
        maxlength="240"
        :disabled="disabled"
        :placeholder="t('viajud.filing.descriptionPlaceholder')"
      />
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Input } from '@shared-ui/components/ui/input'
import { Label } from '@shared-ui/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@shared-ui/components/ui/select'
import ToneBadge from '../components/ToneBadge.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { needsDescription } from '../lib/filing'
import { viewerFile } from '../lib/files'
import PdfLink from './PdfLink.vue'

defineProps({
  types: { type: Array, required: true },
  secrecy: { type: Array, required: true },
  disabled: { type: Boolean, default: false }
})
defineEmits(['remove'])
// { nome, caminho | arquivo, tipo, sigilo, observacao }
const document = defineModel({ type: Object, required: true })

const { t } = useI18n()
const { openFile } = useViajudActions()
const id = useId()
let url = ''

const review = () => {
  if (!document.value.arquivo) return openFile(viewerFile(document.value))
  url ||= URL.createObjectURL(document.value.arquivo)
  openFile({ name: document.value.nome, url })
}
onBeforeUnmount(() => url && URL.revokeObjectURL(url))
</script>
