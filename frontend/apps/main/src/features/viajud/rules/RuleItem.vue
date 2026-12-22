<template>
  <li
    class="flex items-start gap-3 py-4 first:pt-1 last:pb-0"
    :class="{ 'rounded-lg bg-accent px-3': isNew }"
  >
    <Switch
      class="mt-0.5"
      :checked="active"
      :disabled="!canWrite || saving"
      :aria-label="t('viajud.rules.activate', { text: rule.texto })"
      @update:checked="(value) => save({ ativo: value })"
    />
    <div class="min-w-0 flex-1 space-y-1.5">
      <ToneBadge :tone="active ? 'new' : 'plain'">{{
        rule.escopo || t('viajud.rules.general')
      }}</ToneBadge>
      <form v-if="editing" class="space-y-2" @submit.prevent="saveText">
        <Textarea ref="field" v-model="text" rows="5" :aria-label="t('viajud.rules.text')" />
        <div class="flex gap-2">
          <Button type="submit" size="sm" :is-loading="saving" :disabled="!text.trim()">
            {{ t('globals.messages.save') }}
          </Button>
          <Button type="button" size="sm" variant="ghost" @click="editing = false">
            {{ t('globals.messages.cancel') }}
          </Button>
        </div>
      </form>
      <p
        v-else
        class="text-sm leading-relaxed [overflow-wrap:anywhere]"
        :class="{ 'text-muted-foreground': !active }"
      >
        {{ rule.texto }}
      </p>
      <p class="text-xs text-muted-foreground">
        {{ [rule.origem, rule.autor, format.when(rule.criado_em)].filter(Boolean).join(' · ') }}
      </p>
    </div>
    <DropdownMenu v-if="canWrite && !editing">
      <DropdownMenuTrigger as-child>
        <Button size="icon-sm" variant="ghost" :aria-label="t('globals.messages.moreActions')">
          <IconMoreVert aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem @select="edit"
          ><IconEdit aria-hidden="true" />{{ t('globals.messages.edit') }}</DropdownMenuItem
        >
        <DropdownMenuItem class="text-destructive focus:text-destructive" @select="remove">
          <IconDelete aria-hidden="true" />{{ t('globals.messages.delete') }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </li>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconEdit from '~icons/material-symbols/edit-outline-rounded'
import IconMoreVert from '~icons/material-symbols/more-vert-outline-rounded'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { Switch } from '@shared-ui/components/ui/switch'
import { Textarea } from '@shared-ui/components/ui/textarea'
import ToneBadge from '../components/ToneBadge.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { useViajudFormat } from '../composables/useViajudFormat'
import { useViajudToast } from '../composables/useViajudToast'

const props = defineProps({
  // { id, texto, escopo, ativo, origem, autor, criado_em }
  rule: { type: Object, required: true },
  canWrite: { type: Boolean, default: false },
  isNew: { type: Boolean, default: false }
})
const emit = defineEmits(['changed'])

const { t } = useI18n()
const format = useViajudFormat()
const toast = useViajudToast()
const { ask } = useViajudActions()
const editing = ref(false)
const saving = ref(false)
const text = ref('')
const field = ref(null)
const active = computed(() => Boolean(props.rule.ativo))

const save = async (body) => {
  saving.value = true
  try {
    await api.updateRule(props.rule.id, body)
    emit('changed')
    return true
  } catch (error) {
    toast.error(error)
    return false
  } finally {
    saving.value = false
  }
}
const edit = async () => {
  text.value = props.rule.texto
  editing.value = true
  await nextTick()
  // After the menu gives the focus back to its button.
  setTimeout(() => field.value?.$el?.focus(), 50)
}
const saveText = async () => {
  if (await save({ texto: text.value })) {
    editing.value = false
    toast.success(t('viajud.rules.updated'))
  }
}
const remove = async () => {
  const sure = await ask({
    title: t('viajud.rules.delete.title'),
    description: t('viajud.rules.delete.description'),
    action: t('globals.messages.delete'),
    destructive: true
  })
  if (!sure) return
  try {
    await api.deleteRule(props.rule.id)
    emit('changed')
  } catch (error) {
    toast.error(error)
  }
}
</script>
