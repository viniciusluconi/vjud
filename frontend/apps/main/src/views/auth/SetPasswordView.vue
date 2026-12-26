<template>
  <AuthLayout>
    <Card id="set-password-container">
      <CardContent class="space-y-5 p-8 max-sm:p-6">
        <div class="space-y-1 text-center">
          <CardTitle class="text-2xl font-normal leading-8">{{
            t('auth.setNewPassword')
          }}</CardTitle>
          <p class="text-sm text-muted-foreground">{{ t('auth.enterNewPasswordTwice') }}</p>
        </div>

        <form @submit.prevent="setPasswordAction" class="space-y-3">
          <div class="space-y-2">
            <Label for="password">
              {{
                t('auth.newPassword')
              }}
            </Label>
            <div class="relative">
              <Input
                id="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="new-password"
                v-model="passwordForm.password"
                :class="{ 'border-destructive': passwordHasError }"
                class="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                :aria-label="showPassword ? t('auth.hidePassword') : t('auth.showPassword')"
                :class="PASSWORD_TOGGLE_CLASS"
                @click="showPassword = !showPassword"
              >
                <IconVisibility v-if="!showPassword" aria-hidden="true" />
                <IconVisibilityOff v-else aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div class="space-y-2">
            <Label for="confirmPassword">
              {{ t('auth.confirmPassword') }}
            </Label>
            <div class="relative">
              <Input
                id="confirmPassword"
                :type="showConfirmPassword ? 'text' : 'password'"
                autocomplete="new-password"
                v-model="passwordForm.confirmPassword"
                :class="{ 'border-destructive': confirmPasswordHasError }"
                class="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                :aria-label="showConfirmPassword ? t('auth.hidePassword') : t('auth.showPassword')"
                :class="PASSWORD_TOGGLE_CLASS"
                @click="showConfirmPassword = !showConfirmPassword"
              >
                <IconVisibility v-if="!showConfirmPassword" aria-hidden="true" />
                <IconVisibilityOff v-else aria-hidden="true" />
              </Button>
            </div>
          </div>

          <Button class="w-full" type="submit" :is-loading="isLoading" :aria-label="isLoading ? t('auth.settingPassword') : undefined">
            {{ t('auth.setNewPassword') }}
          </Button>
        </form>

        <Error
          v-if="errorMessage"
          :errorMessage="errorMessage"
          :border="true"
          class="w-full"
        />
      </CardContent>
    </Card>
  </AuthLayout>
</template>

<script setup>
// The same toggle as on the login screen.
const PASSWORD_TOGGLE_CLASS = 'absolute right-1 top-1 text-muted-foreground'

import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import api from '@main/api'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { applyTemporaryClass } from '@/utils/temporary-class'
import { Button } from '@shared-ui/components/ui/button'
import { Error } from '@shared-ui/components/ui/error'
import { Card, CardContent, CardTitle } from '@shared-ui/components/ui/card'
import { Input } from '@shared-ui/components/ui/input'
import { Label } from '@shared-ui/components/ui/label'
import IconVisibility from '~icons/material-symbols/visibility-outline-rounded'
import IconVisibilityOff from '~icons/material-symbols/visibility-off-outline-rounded'
import { useI18n } from 'vue-i18n'
import AuthLayout from '@/layouts/auth/AuthLayout.vue'

const PASSWORD_MIN_LENGTH = 8
const PASSWORD_MAX_LENGTH = 72

const { t } = useI18n()
const errorMessage = ref('')
const showPassword = ref(false)
const showConfirmPassword = ref(false)
const isLoading = ref(false)
const submitted = ref(false)
const router = useRouter()
const route = useRoute()
const emitter = useEmitter()
const passwordForm = ref({
  password: '',
  confirmPassword: '',
  token: ''
})

onMounted(() => {
  passwordForm.value.token = route.query.token
  if (!passwordForm.value.token) {
    router.push({ name: 'login' })
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: t('auth.invalidResetLink')
    })
  }
})

const validateForm = () => {
  if (!passwordForm.value.password) {
    errorMessage.value = t('auth.passwordRequired')
    applyTemporaryClass('set-password-container', 'animate-shake')
    return false
  }
  if (!isPasswordLengthValid(passwordForm.value.password)) {
    errorMessage.value = t('validation.minmax', {
      min: PASSWORD_MIN_LENGTH,
      max: PASSWORD_MAX_LENGTH
    })
    applyTemporaryClass('set-password-container', 'animate-shake')
    return false
  }
  if (passwordForm.value.password !== passwordForm.value.confirmPassword) {
    errorMessage.value = t('auth.passwordsDoNotMatch')
    applyTemporaryClass('set-password-container', 'animate-shake')
    return false
  }
  return true
}

const setPasswordAction = async () => {
  submitted.value = true
  if (!validateForm()) return

  errorMessage.value = ''
  isLoading.value = true

  try {
    await api.setPassword({
      token: passwordForm.value.token,
      password: passwordForm.value.password
    })
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      description: t('auth.passwordSetSuccess')
    })
    router.push({ name: 'login' })
  } catch (err) {
    errorMessage.value = handleHTTPError(err).message
    applyTemporaryClass('set-password-container', 'animate-shake')
  } finally {
    isLoading.value = false
  }
}

const passwordHasError = computed(() => {
  return submitted.value && !isPasswordLengthValid(passwordForm.value.password)
})

const confirmPasswordHasError = computed(() => {
  return submitted.value && passwordForm.value.password !== passwordForm.value.confirmPassword
})

function isPasswordLengthValid(password) {
  return password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH
}
</script>
