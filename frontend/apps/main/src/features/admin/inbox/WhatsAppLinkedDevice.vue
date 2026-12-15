<template>
  <div class="box p-4 space-y-4">
    <div class="space-y-1">
      <h3 class="ui-heading">{{ $t('admin.inbox.whatsapp.linkedDevice.title') }}</h3>
      <p class="ui-description">{{ $t('admin.inbox.whatsapp.linkedDevice.description') }}</p>
    </div>

    <p class="text-sm flex items-start gap-2 text-muted-foreground">
      <TriangleAlert class="size-4 mt-0.5 shrink-0 text-destructive" />
      <span>{{ $t('admin.inbox.whatsapp.linkedDevice.risk') }}</span>
    </p>

    <div v-if="status.state === 'connected'" class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2 text-sm">
        <CircleCheck class="size-4 text-green-600" />
        <span>
          {{ $t('admin.inbox.whatsapp.linkedDevice.connected') }}
          <span v-if="status.phone" class="font-mono">+{{ status.phone }}</span>
        </span>
      </div>
      <Button variant="outline" :is-loading="busy" :disabled="busy" @click="confirmOpen = true">
        {{ $t('admin.inbox.whatsapp.linkedDevice.unlink') }}
      </Button>
    </div>

    <div v-else-if="status.state === 'connecting'" class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 class="size-4 animate-spin" />
        <span>{{ $t('admin.inbox.whatsapp.linkedDevice.connecting') }}</span>
        <span v-if="status.error">({{ status.error }})</span>
      </div>
      <Button variant="outline" :is-loading="busy" :disabled="busy" @click="confirmOpen = true">
        {{ $t('admin.inbox.whatsapp.linkedDevice.unlink') }}
      </Button>
    </div>

    <div v-else-if="status.state === 'pairing'" class="flex flex-wrap items-start gap-6">
      <div class="size-64 shrink-0 rounded-lg border bg-white p-2 flex items-center justify-center">
        <img v-if="status.qr" :src="status.qr" alt="QR code" class="size-full" />
        <Loader2 v-else class="size-6 animate-spin text-muted-foreground" />
      </div>
      <ol class="text-sm space-y-2 list-decimal pl-5 max-w-sm">
        <li>{{ $t('admin.inbox.whatsapp.linkedDevice.step1') }}</li>
        <li>{{ $t('admin.inbox.whatsapp.linkedDevice.step2') }}</li>
        <li>{{ $t('admin.inbox.whatsapp.linkedDevice.step3') }}</li>
      </ol>
    </div>

    <div v-else class="space-y-2">
      <p v-if="pairingEnded" class="text-sm text-muted-foreground">
        {{ $t('admin.inbox.whatsapp.linkedDevice.pairingEnded') }}
      </p>
      <Button :is-loading="busy" :disabled="busy" @click="link">
        {{ $t('admin.inbox.whatsapp.linkedDevice.link') }}
      </Button>
    </div>

    <AlertDialog :open="confirmOpen" @update:open="confirmOpen = $event">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ $t('admin.inbox.whatsapp.linkedDevice.unlink') }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{ $t('admin.inbox.whatsapp.linkedDevice.unlinkConfirm') }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t('globals.messages.cancel') }}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" @click="unlink">
            {{ $t('admin.inbox.whatsapp.linkedDevice.unlink') }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { CircleCheck, Loader2, TriangleAlert } from 'lucide-vue-next'
import { Button } from '@shared-ui/components/ui/button/index.js'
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
import api from '@/api'
import { useEmitter } from '@/composables/useEmitter'
import { EMITTER_EVENTS } from '@/constants/emitterEvents.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { resetWhatsAppLinkedReady } from '@main/features/conversation/useWhatsAppLinkedReady.js'

const props = defineProps({
  inboxId: { type: Number, required: true }
})

const POLL_MS = 2000

const emitter = useEmitter()
const status = ref({ state: 'unlinked' })
const busy = ref(false)
const pairingEnded = ref(false)
const confirmOpen = ref(false)
let timer = null

const showError = (err) =>
  emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
    variant: 'destructive',
    description: handleHTTPError(err).message
  })

const apply = (next) => {
  if (status.value.state === 'pairing' && next.state === 'unlinked') pairingEnded.value = true
  if (next.state !== 'unlinked') pairingEnded.value = false
  if (status.value.state !== 'connected' && next.state === 'connected') resetWhatsAppLinkedReady()
  status.value = next
  schedule()
}

// Polls while the device is pairing or connecting, then stops.
const schedule = () => {
  clearTimeout(timer)
  timer = null
  if (status.value.state === 'pairing' || status.value.state === 'connecting') {
    timer = setTimeout(refresh, POLL_MS)
  }
}

const refresh = async () => {
  try {
    const resp = await api.getWhatsAppLinkedDevice(props.inboxId)
    apply(resp.data.data)
  } catch (err) {
    showError(err)
  }
}

const link = async () => {
  busy.value = true
  try {
    const resp = await api.linkWhatsAppDevice(props.inboxId)
    apply(resp.data.data)
  } catch (err) {
    showError(err)
  } finally {
    busy.value = false
  }
}

const unlink = async () => {
  confirmOpen.value = false
  busy.value = true
  try {
    const resp = await api.unlinkWhatsAppDevice(props.inboxId)
    resetWhatsAppLinkedReady()
    apply(resp.data.data)
  } catch (err) {
    showError(err)
  } finally {
    busy.value = false
  }
}

onMounted(refresh)
onBeforeUnmount(() => clearTimeout(timer))
</script>
