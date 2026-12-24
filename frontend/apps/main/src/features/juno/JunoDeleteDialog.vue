<template>
  <!-- WhatsApp's "Apagar conversa": all of it goes, and it leaves the list. -->
  <AlertDialog v-model:open="open">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t('conversation.deleteChatTitle') }}</AlertDialogTitle>
        <AlertDialogDescription>{{ t('juno.deleteChatDescription') }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ t('globals.messages.cancel') }}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" @click="deleteChat">{{ t('conversation.deleteChat') }}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup>
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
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
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useJunoStore } from '@main/stores/juno'

const open = defineModel('open', { type: Boolean, required: true })

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const emitter = useEmitter()
const store = useJunoStore()

const deleteChat = async () => {
  try {
    await store.clear()
    store.draft = ''
    if (route.name === 'inbox-juno-conversation') router.push({ name: 'inbox', params: { type: 'all' } })
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(error).message })
  }
}
</script>
