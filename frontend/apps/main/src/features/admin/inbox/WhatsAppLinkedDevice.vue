<template>
  <div class="box p-4 space-y-4">
    <div class="space-y-1">
      <h3 class="ui-heading">{{ $t('admin.inbox.whatsapp.linkedDevice.title') }}</h3>
      <p class="ui-description">{{ $t('admin.inbox.whatsapp.linkedDevice.description') }}</p>
    </div>

    <p class="text-sm flex items-start gap-2 text-muted-foreground">
      <IconWarning class="size-5 shrink-0 text-destructive" aria-hidden="true" />
      <span>{{ $t('admin.inbox.whatsapp.linkedDevice.risk') }}</span>
    </p>

    <div v-if="status.state === 'connected'" class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2 text-sm">
        <IconCheckCircle class="size-5 shrink-0 text-brand" aria-hidden="true" />
        <span>
          {{ $t('admin.inbox.whatsapp.linkedDevice.connected') }}
          <span v-if="status.phone" class="tabular-nums">{{ formatPhoneNumber(status.phone) }}</span>
        </span>
      </div>
      <Button variant="outline" :is-loading="busy" :disabled="busy" @click="confirmOpen = true">
        {{ $t('admin.inbox.whatsapp.linkedDevice.unlink') }}
      </Button>
    </div>

    <div v-else-if="status.state === 'connecting'" class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2 text-sm text-muted-foreground">
        <SpinnerRing class="size-4" />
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
        <SpinnerRing v-else class="size-6 text-muted-foreground" />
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

    <div v-if="health" class="space-y-3 border-t pt-4" data-testid="linked-health">
      <h4 class="text-sm font-semibold tracking-label text-muted-foreground">{{ $t('admin.inbox.whatsapp.linkedDevice.health.title') }}</h4>
      <div v-if="healthBlocked" class="flex flex-wrap items-start justify-between gap-3">
        <div class="flex items-start gap-2 text-sm">
          <IconGppMaybe class="size-5 shrink-0 text-destructive" aria-hidden="true" />
          <div class="space-y-0.5">
            <p class="font-semibold">{{ $t('admin.inbox.whatsapp.linkedDevice.health.blocked') }}</p>
            <p v-for="line in healthLines" :key="line" class="text-muted-foreground">{{ line }}</p>
            <p v-if="health.verdict.detail" class="text-xs text-muted-foreground">
              {{ health.verdict.detail }}
            </p>
          </div>
        </div>
        <Button
          v-if="health.verdict.code === 'awaiting_confirmation'"
          variant="outline"
          :is-loading="busy"
          :disabled="busy"
          @click="resumeOpen = true"
        >
          {{ $t('admin.inbox.whatsapp.linkedDevice.health.resume') }}
        </Button>
      </div>
      <p v-else class="text-sm flex items-center gap-2">
        <IconVerifiedUser class="size-5 shrink-0 text-brand" aria-hidden="true" />
        <span>{{ $t('admin.inbox.whatsapp.linkedDevice.health.ok') }}</span>
      </p>
      <p class="text-xs text-muted-foreground">{{ $t('admin.inbox.whatsapp.linkedDevice.health.rules') }}</p>

      <div v-if="health.restrictions?.length" class="space-y-1">
        <p class="text-xs font-semibold text-muted-foreground">
          {{ $t('admin.inbox.whatsapp.linkedDevice.health.history') }}
        </p>
        <ul class="text-sm divide-y">
          <li
            v-for="r in health.restrictions"
            :key="r.id"
            class="py-1.5 flex flex-wrap items-baseline justify-between gap-x-3"
          >
            <span>
              <span class="text-xs text-muted-foreground mr-1">
                {{ $t(`admin.inbox.whatsapp.linkedDevice.health.${r.severity}`) }} ·
                {{ formatMessageTimestamp(new Date(r.started_at)) }}
              </span>
              {{ $t(`conversation.whatsapp.linkedBlocked.reason.${r.kind}`) }}
            </span>
            <span class="text-xs text-muted-foreground">{{ restrictionState(r, t, formatMessageTimestamp) }}</span>
          </li>
        </ul>
      </div>
    </div>

    <AlertDialog :open="resumeOpen" @update:open="resumeOpen = $event">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ $t('admin.inbox.whatsapp.linkedDevice.health.resume') }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{ $t('admin.inbox.whatsapp.linkedDevice.health.resumeConfirm') }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t('globals.messages.cancel') }}</AlertDialogCancel>
          <AlertDialogAction @click="resume">
            {{ $t('admin.inbox.whatsapp.linkedDevice.health.resume') }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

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
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheckCircle from '~icons/material-symbols/check-circle-outline-rounded'
import IconGppMaybe from '~icons/material-symbols/gpp-maybe-outline-rounded'
import IconVerifiedUser from '~icons/material-symbols/verified-user-outline-rounded'
import IconWarning from '~icons/material-symbols/warning-outline-rounded'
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
import { linkedBlockLines, restrictionState } from '@main/features/conversation/whatsappLinkedBlock.js'
import { formatMessageTimestamp } from '@shared-ui/utils/datetime.js'
import { formatPhoneNumber } from '@shared-ui/utils/phone.js'
import { SpinnerRing } from '@shared-ui/components/ui/spinner'

const props = defineProps({
  inboxId: { type: Number, required: true }
})

const POLL_MS = 2000

const emitter = useEmitter()
const status = ref({ state: 'unlinked' })
const busy = ref(false)
const pairingEnded = ref(false)
const confirmOpen = ref(false)
const resumeOpen = ref(false)
const { t } = useI18n()
let timer = null
let closed = false

const health = computed(() => status.value.health || null)
// The device being disconnected or never linked shows above; here only the number's restrictions.
const healthBlocked = computed(() => {
  const v = health.value?.verdict
  return !!v && !v.allowed && !['unlinked', 'not_connected'].includes(v.code)
})
const healthLines = computed(() => {
  const v = health.value?.verdict
  if (!v) return []
  // The template hint is for agents; admins see the reason and how sending comes back.
  return linkedBlockLines({ ...v, ready: false }, t, formatMessageTimestamp).slice(0, -1)
})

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

// A failure is told once, and asking goes on: the phone may be about to connect.
let failed = false
const refresh = async () => {
  try {
    const resp = await api.getWhatsAppLinkedDevice(props.inboxId)
    failed = false
    if (!closed) apply(resp.data.data)
  } catch (err) {
    if (!failed && !closed) showError(err)
    failed = true
    if (!closed) schedule()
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

const resume = async () => {
  resumeOpen.value = false
  busy.value = true
  try {
    const resp = await api.resumeWhatsAppLinkedDevice(props.inboxId)
    resetWhatsAppLinkedReady()
    apply(resp.data.data)
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      description: t('admin.inbox.whatsapp.linkedDevice.health.resumed')
    })
  } catch (err) {
    showError(err)
  } finally {
    busy.value = false
  }
}

onMounted(refresh)
onBeforeUnmount(() => {
  closed = true
  clearTimeout(timer)
})
</script>
