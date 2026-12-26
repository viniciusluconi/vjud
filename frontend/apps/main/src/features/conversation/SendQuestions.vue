<!-- What is asked before a message leaves. ask() resolves to true only when the agent chose to send it anyway. -->
<template>
  <AlertDialog
    v-for="{ name, title, description } in questions"
    :key="name"
    :open="asking === name"
    @update:open="answer(name, false)"
  >
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ title }}</AlertDialogTitle>
        <AlertDialogDescription>{{ description }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ t('globals.messages.cancel') }}</AlertDialogCancel>
        <!-- Not an AlertDialogAction: it closes the dialog, which is a no here, before its own click is heard. -->
        <Button type="button" @click="answer(name, true)">{{ t('replyBox.sendAnyway') }}</Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@shared-ui/components/ui/button'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@shared-ui/components/ui/alert-dialog'

const props = defineProps({
  contactEmail: { type: String, default: '' }
})

const { t } = useI18n()

const questions = computed(() => [
  {
    name: 'missingTags',
    title: t('replyBox.missingTagsTitle'),
    description: t('replyBox.missingTagsDescription')
  },
  {
    name: 'contactEmail',
    title: t('replyBox.contactEmailMissing'),
    description: t('replyBox.contactEmailMissingDescription', { email: props.contactEmail })
  }
])

const asking = ref('')
let resolveAnswer = () => {}

const ask = (name) => {
  dismiss()
  return new Promise((resolve) => {
    resolveAnswer = resolve
    asking.value = name
  })
}

// The dialog on its way out may still be clicked, with the next question already up.
const answer = (name, yes) => {
  if (asking.value !== name) return
  asking.value = ''
  resolveAnswer(yes)
}

const dismiss = () => answer(asking.value, false)
onBeforeUnmount(dismiss)

defineExpose({ ask, dismiss })
</script>
