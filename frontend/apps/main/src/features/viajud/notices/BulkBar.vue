<template>
  <div
    class="sticky bottom-3 z-20 mx-auto mt-4 flex w-fit max-w-full items-center gap-2 rounded-[26px] border border-border bg-popover p-1.5 pl-4 text-popover-foreground shadow-lg"
    role="toolbar"
    :aria-label="t('viajud.bulk.title')"
  >
    <span class="mr-1 whitespace-nowrap text-sm font-medium tabular-nums" role="status">
      {{ t('viajud.bulk.selected', { count: items.length }, items.length) }}
    </span>
    <Button v-if="agent.canWrite" size="sm" :disabled="busy" @click="$emit('run', 'gerar')">
      <IconGenerate aria-hidden="true" />
      {{ t('viajud.bulk.generate') }}
    </Button>
    <Button
      v-if="toFile.length"
      size="sm"
      variant="outline"
      class="max-sm:hidden"
      :disabled="busy"
      @click="$emit('run', 'protocolar')"
    >
      <IconFile aria-hidden="true" />
      {{ fileLabel }}
    </Button>
    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <Button
          size="icon-sm"
          variant="ghost"
          :disabled="busy"
          :aria-label="t('globals.messages.moreActions')"
        >
          <IconMoreVert aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top">
        <DropdownMenuItem
          v-if="toFile.length"
          class="sm:hidden"
          @select="$emit('run', 'protocolar')"
        >
          <IconFile aria-hidden="true" />{{ fileLabel }}
        </DropdownMenuItem>
        <DropdownMenuItem
          v-for="option in options"
          :key="option.action"
          @select="$emit('run', option.action)"
        >
          <component :is="ACTION_ICONS[option.action]" aria-hidden="true" />{{ option.label }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <Button
      size="icon-sm"
      variant="ghost"
      :aria-label="t('viajud.bulk.clear')"
      :title="t('viajud.bulk.clear')"
      @click="$emit('clear')"
    >
      <IconClose aria-hidden="true" />
    </Button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconFile from '~icons/material-symbols/draw-outline-rounded'
import IconGenerate from '~icons/material-symbols/edit-document-outline-rounded'
import IconMoreVert from '~icons/material-symbols/more-vert-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { useViajudStore } from '@main/stores/viajud'
import { ACTION_ICONS } from '../components/actionIcons'
import { canFilePetition, isEproc } from '../lib/cases'

const props = defineProps({
  // The selected cases, all of one system.
  items: { type: Array, required: true },
  busy: { type: Boolean, default: false }
})
defineEmits(['run', 'clear'])

const { t } = useI18n()
const store = useViajudStore()
const agent = computed(() => store.agent)

const toFile = computed(() =>
  agent.value.canFile ? props.items.filter((item) => canFilePetition(item, agent.value.userId)) : []
)
const fileLabel = computed(() =>
  t(isEproc(props.items[0]?.sistema) ? 'viajud.bulk.fileEproc' : 'viajud.bulk.fileProjudi')
)
const options = computed(() => {
  const { canWrite, userId } = agent.value
  const withFiles = props.items.filter((item) => item.arquivos?.length).length
  return [
    canWrite && { action: 'coletar', label: t('viajud.action.fetchOnly') },
    canWrite &&
      props.items.some((item) => item.tem_coleta) && {
        action: 'analisar',
        label: t('viajud.bulk.analyse')
      },
    withFiles && { action: 'zip', label: t('viajud.bulk.zip', { count: withFiles }) },
    canWrite &&
      props.items.some((item) => !item.bloqueado_por) && {
        action: 'reservar',
        label: t('viajud.action.reserve')
      },
    canWrite &&
      props.items.some((item) => item.bloqueado_por === userId) && {
        action: 'liberar',
        label: t('viajud.bulk.release')
      }
  ].filter(Boolean)
})
</script>
