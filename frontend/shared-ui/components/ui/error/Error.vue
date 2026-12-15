<script setup lang="ts">
import IconWarning from '~icons/material-symbols/warning-outline-rounded'
import { Alert, AlertDescription, AlertTitle } from '@shared-ui/components/ui/alert'

defineProps({
  errorMessage: String,
  border: Boolean
})
</script>

<template>
  <Alert variant="destructive" v-if="errorMessage" :class="{ 'border-0': !border }">
    <IconWarning class="w-4 h-4" aria-hidden="true" />
    <AlertTitle>{{ $t('globals.terms.error') }}</AlertTitle>
    <AlertDescription>
      {{ errorMessage }}
    </AlertDescription>
  </Alert>
</template>
