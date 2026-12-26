<template>
  <!-- What the AI was taught to keep in mind, by who it is for, the last changed first. -->
  <div class="px-5 pb-3">
    <p class="text-sm leading-[22px] text-muted-foreground">{{ t('juno.memory.about') }}</p>
    <Button type="button" size="sm" class="mt-3" @click="emit('teach')">{{ t('juno.memory.teach') }}</Button>
  </div>
  <Spinner v-if="loading" class="pt-10" />
  <p v-else-if="failed || !memories.length" class="px-8 pt-10 text-center text-sm leading-5 text-muted-foreground">
    {{ t(failed ? 'globals.messages.somethingWentWrong' : 'juno.memory.empty') }}
  </p>
  <section v-for="group in groups" v-else :key="group.scope" class="pb-2">
    <h3 :class="PANEL_HEADING_CLASS">{{ t(`juno.memory.for.${group.scope}`) }}</h3>
    <ul class="space-y-3 px-5">
      <li v-for="memory in group.memories" :key="memory.id" class="flex items-start gap-2">
        <div class="min-w-0 flex-1 text-sm leading-5 [overflow-wrap:anywhere]">
          <p class="font-medium">{{ memory.title }}</p>
          <p class="text-muted-foreground">{{ memory.content }}</p>
          <p v-if="memory.knowledge_base_id" class="mt-1 text-xs text-muted-foreground">{{ t('juno.memory.details') }}</p>
        </div>
        <Button
          v-if="memory.can_delete"
          type="button"
          variant="ghost"
          size="icon"
          class="-mr-2 -mt-1.5 shrink-0"
          :aria-label="t('juno.memory.forget', { title: memory.title })"
          @click="askToForget(memory)"
        >
          <IconDelete aria-hidden="true" />
        </Button>
      </li>
    </ul>
  </section>

  <AlertDialog v-model:open="confirming">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t('juno.memory.forget', { title: forgetting?.title }) }}</AlertDialogTitle>
        <AlertDialogDescription>{{ t('juno.memory.forgetDescription') }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ t('globals.messages.cancel') }}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" @click="forget">{{ t('globals.messages.delete') }}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@shared-ui/components/ui/alert-dialog'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import api from '@main/api'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { PANEL_HEADING_CLASS } from '@main/features/conversation/sidebar/panelStyles'
import { useJunoStore } from '@main/stores/juno'

const SCOPES = ['everyone', 'team', 'me']

const emit = defineEmits(['teach'])
const { t } = useI18n()
const emitter = useEmitter()
const store = useJunoStore()

const memories = ref([])
const loading = ref(true)
const failed = ref(false)
const groups = computed(() =>
  SCOPES.map((scope) => ({ scope, memories: memories.value.filter((memory) => memory.scope === scope) })).filter(
    (group) => group.memories.length
  )
)

const load = async () => {
  try {
    memories.value = (await api.getJunoMemories()).data.data || []
    failed.value = false
  } catch {
    failed.value = !memories.value.length
  } finally {
    loading.value = false
  }
}
onMounted(load)
// Juno may just have learnt something.
watch(() => store.working, (working) => !working && load())

const forgetting = ref(null)
const confirming = ref(false)
const askToForget = (memory) => {
  forgetting.value = memory
  confirming.value = true
}
const forget = async () => {
  try {
    await api.deleteJunoMemory(forgetting.value.id)
    memories.value = memories.value.filter(({ id }) => id !== forgetting.value.id)
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(error).message })
  }
}
</script>
