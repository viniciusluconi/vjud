<template>
  <!-- Drawn anew for each question, so it lands over a dialog opened after this one was mounted. -->
  <AlertDialog :key="turn" :open="open" @update:open="(value) => !value && answer(null)">
    <AlertDialogContent>
      <form class="grid gap-4" @submit.prevent="accept">
        <AlertDialogHeader>
          <AlertDialogTitle>{{ request?.title }}</AlertDialogTitle>
          <AlertDialogDescription>{{ request?.description }}</AlertDialogDescription>
        </AlertDialogHeader>
        <div v-if="request?.field" class="space-y-2">
          <Label :for="fieldId">{{ request.field }}</Label>
          <Input :id="fieldId" v-model="text" autocomplete="off" />
        </div>
        <AlertDialogFooter>
          <Button type="button" variant="outline" @click="answer(null)">
            {{ t('globals.messages.cancel') }}
          </Button>
          <Button
            type="submit"
            :variant="request?.destructive ? 'destructive' : 'default'"
            :disabled="Boolean(request?.field) && !text.trim()"
          >
            {{ request?.action }}
          </Button>
        </AlertDialogFooter>
      </form>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@shared-ui/components/ui/alert-dialog'
import { Button } from '@shared-ui/components/ui/button'
import { Input } from '@shared-ui/components/ui/input'
import { Label } from '@shared-ui/components/ui/label'

// { title, description, action, destructive, field, resolve }: `resolve` gets true, or the typed text
// when there is a `field`, and null when the agent gives up.
const model = defineModel({ type: Object, default: null })

const { t } = useI18n()
const fieldId = useId()
const text = ref('')
// The last question stays drawn while the dialog fades out.
const request = ref(null)
const turn = ref(0)
const open = computed(() => Boolean(model.value))

watch(
  model,
  (value) => {
    if (!value) return
    request.value = value
    turn.value++
    text.value = ''
  },
  { immediate: true }
)

const answer = (value) => {
  const asked = model.value
  model.value = null
  asked?.resolve(value)
}
const accept = () => {
  if (request.value?.field && !text.value.trim()) return
  answer(request.value?.field ? text.value.trim() : true)
}
</script>
