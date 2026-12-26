<template>
  <Dialog :open="open" @update:open="(value) => !value && close()">
    <DialogContent
      class="flex max-h-[calc(100dvh-1.5rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:w-screen max-sm:rounded-none max-sm:border-0"
      @interact-outside.prevent
    >
      <DialogHeader
        class="shrink-0 border-b border-border px-5 py-3 pr-14 text-left max-sm:pt-[max(0.75rem,env(safe-area-inset-top))]"
      >
        <DialogTitle>{{ t('viajud.screen.title', { system: store.nameOf(system) }) }}</DialogTitle>
        <DialogDescription class="truncate text-xs">{{
          address || t('viajud.screen.opening')
        }}</DialogDescription>
      </DialogHeader>
      <div class="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        <NoteBox tone="warning">{{ t('viajud.screen.warning') }}</NoteBox>
        <NoteBox v-if="error" tone="error">{{ error }}</NoteBox>
        <div
          class="relative aspect-[1366/900] w-full overflow-hidden rounded-lg border border-border bg-muted"
        >
          <img
            v-if="image"
            :src="image"
            class="size-full cursor-crosshair select-none"
            :alt="t('viajud.screen.image')"
            draggable="false"
            @click="click"
          />
          <Spinner v-if="!image && !error" />
          <span
            v-if="busy && image"
            class="absolute right-2 top-2 rounded-full bg-[var(--chat-composer)] p-1.5 shadow-float"
            role="status"
            :aria-label="t('viajud.screen.working')"
          >
            <Spinner size="sm" :absolute="false" />
          </span>
        </div>

        <form class="flex flex-wrap items-center gap-2" @submit.prevent="type">
          <Input
            v-model="text"
            class="min-w-0 flex-1 basis-60"
            autocomplete="off"
            :aria-label="t('viajud.screen.text')"
            :placeholder="t('viajud.screen.text')"
          />
          <Button type="submit" variant="outline" :disabled="busy || !text">{{
            t('viajud.screen.type')
          }}</Button>
        </form>
        <div class="flex flex-wrap gap-2">
          <Button
            v-for="key in KEYS"
            :key="key"
            size="sm"
            variant="outline"
            :disabled="busy"
            @click="act('tecla', { tecla: key })"
          >
            {{ t(`viajud.screen.key.${key}`) }}
          </Button>
          <Button
            size="sm"
            variant="outline"
            :disabled="busy"
            @click="act('rolar', { dy: SCROLL })"
          >
            <IconDown aria-hidden="true" />{{ t('viajud.screen.scrollDown') }}
          </Button>
          <Button
            size="sm"
            variant="outline"
            :disabled="busy"
            @click="act('rolar', { dy: -SCROLL })"
          >
            <IconUp aria-hidden="true" />{{ t('viajud.screen.scrollUp') }}
          </Button>
          <Button size="sm" variant="outline" :disabled="busy" @click="act('inicio')">{{
            t('viajud.screen.toLogin')
          }}</Button>
          <Button size="sm" variant="outline" @click="showCode">{{
            t('viajud.screen.code')
          }}</Button>
          <span
            v-if="code"
            class="inline-flex items-center gap-2 font-mono text-base font-semibold tabular-nums"
            role="status"
          >
            {{ code.codigo }}
            <span class="font-sans text-xs font-normal text-muted-foreground">
              {{ t('viajud.screen.codeLeft', { count: code.restante }) }}
            </span>
          </span>
        </div>
      </div>
      <footer
        class="flex shrink-0 justify-between gap-2 border-t border-border px-5 py-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <Button variant="ghost" class="text-destructive" :disabled="busy" @click="endSession">
          {{ t('viajud.screen.end') }}
        </Button>
        <Button variant="outline" :disabled="busy" @click="refresh">
          <IconRefresh aria-hidden="true" />{{ t('viajud.screen.refresh') }}
        </Button>
      </footer>
    </DialogContent>
  </Dialog>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconDown from '~icons/material-symbols/arrow-downward-rounded'
import IconRefresh from '~icons/material-symbols/refresh-outline-rounded'
import IconUp from '~icons/material-symbols/arrow-upward-rounded'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@shared-ui/components/ui/dialog'
import { Input } from '@shared-ui/components/ui/input'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { parseBlobError } from '@shared-ui/utils/file'
import { useViajudStore } from '@main/stores/viajud'
import NoteBox from '../components/NoteBox.vue'
import { errorMessage, useViajudToast } from '../composables/useViajudToast'

// The robot's browser window, in its own pixels: a click on the picture is sent in this scale.
const SCREEN = { width: 1366, height: 900 }
const KEYS = ['Enter', 'Tab', 'Backspace']
const SCROLL = 500
// How long after one picture the next is asked for, while the page is in view.
const LIVE_MS = 3000

const props = defineProps({
  system: { type: String, required: true },
  // Asks for a confirmation: ({ title, description, action, destructive }) => Promise<boolean>
  ask: { type: Function, required: true }
})
const emit = defineEmits(['close'])

const { t } = useI18n()
const store = useViajudStore()
const toast = useViajudToast()
const open = ref(false)
const image = ref('')
const address = ref('')
const error = ref('')
const text = ref('')
const busy = ref(false)
const code = ref(null)
let closed = false
let liveTimer = null
let codeTimer = null
let capturing = false

const schedule = () => {
  clearTimeout(liveTimer)
  // After a failure it waits for the agent: the robot may be busy with another case.
  if (!closed && !error.value)
    liveTimer = setTimeout(() => (document.hidden ? schedule() : capture()), LIVE_MS)
}

const capture = async () => {
  if (capturing || closed) return
  capturing = true
  clearTimeout(liveTimer)
  try {
    const response = await api.getCourtScreen(props.system)
    if (closed) return
    const next = URL.createObjectURL(response.data)
    if (image.value) URL.revokeObjectURL(image.value)
    image.value = next
    address.value = response.headers['x-url'] || ''
    error.value = ''
  } catch (failure) {
    if (!closed) error.value = errorMessage(await parseBlobError(failure))
  } finally {
    capturing = false
    schedule()
  }
}
const refresh = () => {
  error.value = ''
  return capture()
}

const act = async (action, body) => {
  if (busy.value) return
  busy.value = true
  try {
    await api.courtAction(props.system, action, body)
  } catch (failure) {
    toast.error(failure)
  } finally {
    busy.value = false
    refresh()
  }
}

const click = (event) => {
  const { width, height } = event.currentTarget.getBoundingClientRect()
  act('clicar', {
    x: (event.offsetX / width) * SCREEN.width,
    y: (event.offsetY / height) * SCREEN.height
  })
}
const type = async () => {
  const typed = text.value
  if (!typed) return
  text.value = ''
  await act('digitar', { texto: typed })
}

const showCode = async () => {
  clearInterval(codeTimer)
  try {
    const { data } = await api.getCourtCode(props.system)
    code.value = { ...data.data }
    codeTimer = setInterval(() => {
      code.value.restante--
      if (code.value.restante > 0) return
      clearInterval(codeTimer)
      code.value = null
    }, 1000)
  } catch (failure) {
    toast.error(failure)
  }
}

const endSession = async () => {
  const sure = await props.ask({
    title: t('viajud.screen.endConfirm.title'),
    description: t('viajud.screen.endConfirm.description'),
    action: t('viajud.screen.endConfirm.action'),
    destructive: true
  })
  if (!sure) return
  try {
    await api.courtAction(props.system, 'fechar')
    close()
  } catch (failure) {
    toast.error(failure)
  }
}

const close = () => {
  open.value = false
  emit('close')
}
onMounted(() => {
  open.value = true
  capture()
})
onBeforeUnmount(() => {
  closed = true
  clearTimeout(liveTimer)
  clearInterval(codeTimer)
  if (image.value) URL.revokeObjectURL(image.value)
})
</script>
