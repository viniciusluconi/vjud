<template>
  <AuthLayout>
    <Card id="reset-password-container">
      <CardContent class="space-y-5 p-8 max-sm:p-6">
        <div class="space-y-1 text-center">
          <CardTitle class="text-2xl font-normal leading-8">{{
            t('auth.resetPassword')
          }}</CardTitle>
          <p class="text-sm text-muted-foreground">{{ t('auth.enterEmailForReset') }}</p>
        </div>

        <form @submit.prevent="requestResetAction" novalidate class="space-y-3">
          <div class="space-y-2">
            <Label for="email">{{
              t('globals.terms.email')
            }}</Label>
            <Input
              id="email"
              type="email"
              v-model.trim="resetForm.email"
              :aria-invalid="emailHasError || undefined"
              :class="{ 'border-destructive': emailHasError }"
            />
          </div>

          <Button class="w-full" type="submit" :is-loading="isLoading" :aria-label="isLoading ? t('globals.messages.sending') : undefined">
            {{ t('auth.sendResetLink') }}
          </Button>
        </form>

        <Error
          v-if="errorMessage"
          :errorMessage="errorMessage"
          :border="true"
          class="w-full"
        />

        <div class="text-center">
          <router-link
            to="/"
            class="link-style text-sm font-semibold"
          >
            {{ t('auth.backToLogin') }}
          </router-link>
        </div>
      </CardContent>
    </Card>
  </AuthLayout>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import api from '@main/api'
import { validateEmail } from '@shared-ui/utils/string'
import { applyTemporaryClass } from '@/utils/temporary-class'
import { Button } from '@shared-ui/components/ui/button'
import { Error } from '@shared-ui/components/ui/error'
import { Card, CardContent, CardTitle } from '@shared-ui/components/ui/card'
import { Input } from '@shared-ui/components/ui/input'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useEmitter } from '@main/composables/useEmitter'
import { Label } from '@shared-ui/components/ui/label'
import { useI18n } from 'vue-i18n'
import AuthLayout from '@/layouts/auth/AuthLayout.vue'

const errorMessage = ref('')
const { t } = useI18n()
const isLoading = ref(false)
const submitted = ref(false)
const emitter = useEmitter()
const router = useRouter()
const resetForm = ref({
  email: ''
})

const validateForm = () => {
  if (!validateEmail(resetForm.value.email)) {
    errorMessage.value = t('validation.invalidEmail')
    applyTemporaryClass('reset-password-container', 'animate-shake')
    return false
  }
  return true
}

const requestResetAction = async () => {
  submitted.value = true
  if (!validateForm()) return

  errorMessage.value = ''
  isLoading.value = true

  try {
    await api.resetPassword({
      email: resetForm.value.email
    })
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      description: t('auth.checkEmailForReset')
    })
    router.push({ name: 'login' })
  } catch (err) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(err).message
    })
    errorMessage.value = handleHTTPError(err).message
    applyTemporaryClass('reset-password-container', 'animate-shake')
  } finally {
    isLoading.value = false
  }
}

const emailHasError = computed(() => {
  return submitted.value && !validateEmail(resetForm.value.email)
})

watch(emailHasError, (hasError) => {
  if (!hasError && errorMessage.value === t('validation.invalidEmail')) {
    errorMessage.value = ''
  }
})
</script>
