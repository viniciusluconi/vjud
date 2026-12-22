<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ t('viajud.cases.register.title') }}</DialogTitle>
        <DialogDescription>{{ t('viajud.cases.register.description') }}</DialogDescription>
      </DialogHeader>
      <form class="space-y-4" @submit.prevent="submit">
        <div class="space-y-2">
          <Label for="viajud-case-number">{{ t('viajud.cases.register.number') }}</Label>
          <Input
            id="viajud-case-number"
            v-model="number"
            inputmode="numeric"
            autocomplete="off"
            placeholder="0000000-00.0000.0.00.0000"
            :readonly="saving"
          />
        </div>
        <NoteBox v-if="saving" tone="progress">{{ t('viajud.cases.register.searching') }}</NoteBox>
        <NoteBox v-if="error" tone="error">{{ error }}</NoteBox>
        <DialogFooter>
          <Button type="submit" :is-loading="saving" :disabled="digits.length !== 20">
            {{ t('viajud.cases.register.action') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@main/api/viajud'
import { Button } from '@shared-ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@shared-ui/components/ui/dialog'
import { Input } from '@shared-ui/components/ui/input'
import { Label } from '@shared-ui/components/ui/label'
import NoteBox from '../components/NoteBox.vue'
import { errorMessage, useViajudToast } from '../composables/useViajudToast'

const open = defineModel('open', { type: Boolean, default: false })
const emit = defineEmits(['registered'])

const { t } = useI18n()
const toast = useViajudToast()
const number = ref('')
const saving = ref(false)
const error = ref('')
const digits = computed(() => number.value.replace(/\D/g, ''))

watch(open, (isOpen) => {
  if (isOpen && !saving.value) {
    number.value = ''
    error.value = ''
  }
})

// The robot looks the number up at the court, which takes a while.
const submit = async () => {
  if (saving.value || digits.value.length !== 20) return
  saving.value = true
  error.value = ''
  try {
    const { data } = await api.registerCase({ numero: number.value.trim() })
    const { id, numero, novo } = data.data
    toast.success(
      t(novo ? 'viajud.cases.register.done' : 'viajud.cases.register.known', { number: numero })
    )
    // Closed while it searched: the agent has moved on, so only the message shows.
    if (open.value) {
      open.value = false
      emit('registered', id)
    }
  } catch (failure) {
    if (open.value) error.value = errorMessage(failure)
    else toast.error(failure)
  } finally {
    saving.value = false
  }
}
</script>
