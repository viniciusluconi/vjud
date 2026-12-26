<template>
  <!-- WhatsApp Web's "Edit contact": a dialog in the middle of the page with the contact's fields. -->
  <Dialog :open="open" @update:open="$emit('update:open', $event)">
    <DialogContent class="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ t('contact.editContact') }}</DialogTitle>
        <DialogDescription class="sr-only">{{ t('contact.editContact') }}</DialogDescription>
      </DialogHeader>
      <div v-if="fetching" class="flex justify-center py-10">
        <Spinner />
      </div>
      <ContactForm
        v-else
        :formLoading="saving"
        :onSubmit="onSubmit"
        :submitLabel="t('globals.messages.save')"
      />
    </DialogContent>
  </Dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useForm } from 'vee-validate'
import { revealFormError } from '@shared-ui/utils/inView'
import { toTypedSchema } from '@vee-validate/zod'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@shared-ui/components/ui/dialog'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import ContactForm from './ContactForm.vue'
import { createFormSchema } from './formSchema.js'
import api from '@main/api'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents'

const props = defineProps({
  open: { type: Boolean, default: false },
  contactId: { type: [Number, String], default: null }
})
const emit = defineEmits(['update:open', 'saved'])

const { t } = useI18n()
const emitter = useEmitter()
const fetching = ref(false)
const saving = ref(false)

const form = useForm({
  validationSchema: toTypedSchema(createFormSchema(t))
})

const showError = (error) =>
  emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
    variant: 'destructive',
    description: handleHTTPError(error).message
  })

// The form starts from the contact as saved, so fields the dialog does not show (photo, blocked)
// are sent back unchanged.
watch(
  () => props.open,
  async (open) => {
    if (!open || !props.contactId) return
    fetching.value = true
    form.resetForm()
    try {
      const { data } = await api.getContact(props.contactId)
      form.setValues(data.data, false)
    } catch (error) {
      showError(error)
      emit('update:open', false)
    } finally {
      fetching.value = false
    }
  }
)

const onSubmit = form.handleSubmit(async (values) => {
  saving.value = true
  try {
    const { data } = await api.updateContact(props.contactId, { ...values })
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description: t('globals.messages.savedSuccessfully') })
    emit('saved', data.data)
    emit('update:open', false)
  } catch (error) {
    showError(error)
  } finally {
    saving.value = false
  }
}, revealFormError)
</script>
