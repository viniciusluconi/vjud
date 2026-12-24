<template>
  <!-- WhatsApp Web's notice above the chat list, while this browser gets no push notifications. -->
  <section
    v-if="visible"
    class="mx-3 mb-2 flex shrink-0 items-center gap-4 rounded-xl bg-[var(--chat-bubble-out)] py-3 pl-4 pr-3"
    :aria-label="t('notification.banner.title')"
  >
    <IconNotificationsOff class="size-8 shrink-0 text-primary" aria-hidden="true" />
    <div class="min-w-0 flex-1">
      <div class="flex items-start gap-2">
        <p class="min-w-0 flex-1 text-base font-medium leading-6 text-foreground">
          {{ t('notification.banner.title') }}
        </p>
        <button
          type="button"
          class="-mr-1 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-foreground outline-none transition-colors hover:bg-[var(--chat-quote)] focus-visible:ring-2 focus-visible:ring-ring max-lg:-mr-2 max-lg:-mt-2 max-lg:size-11"
          :aria-label="t('globals.messages.close')"
          @click="dismissedAt = Date.now()"
        >
          <IconClose class="size-6" aria-hidden="true" />
        </button>
      </div>
      <p class="text-sm leading-5 text-foreground/80">
        <template v-if="blocked">{{ t('notification.banner.blocked') }}</template>
        <template v-else>
          {{ t('notification.banner.off') }}
          <button type="button" :class="LINK_CLASS" :disabled="enabling" @click="turnOn">
            {{ t('notification.banner.turnOn') }}</button>.
          <router-link :to="{ name: 'account-notifications' }" :class="LINK_CLASS">
            {{ t('notification.banner.settings') }}
          </router-link>
        </template>
      </p>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useEventListener, useStorage } from '@vueuse/core'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconNotificationsOff from '~icons/material-symbols/notifications-off-outline-rounded'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useEmitter } from '@/composables/useEmitter'
import { usePushNotifications } from '@/composables/usePushNotifications'
import { EMITTER_EVENTS } from '@/constants/emitterEvents.js'

// The primary colour, pulled towards the text's so it reads on the tinted card.
const LINK_CLASS =
  'rounded-sm font-semibold text-[color-mix(in_srgb,hsl(var(--primary))_75%,hsl(var(--foreground)))] outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60'
// Closed, the notice stays away from this browser for a week.
const DISMISSED_FOR = 7 * 24 * 60 * 60 * 1000

const { t } = useI18n()
const emitter = useEmitter()
const push = usePushNotifications()
const dismissedAt = useStorage('pushBannerDismissedAt', 0)
const enabling = ref(false)

const blocked = computed(() => push.permission.value === 'denied')
// Without the server's key, or in a browser without push, there is nothing the agent could turn on.
const visible = computed(
  () =>
    push.supported.value &&
    Boolean(push.vapidKey.value) &&
    !push.enabled.value &&
    Date.now() - dismissedAt.value > DISMISSED_FOR
)

useEventListener(window, 'focus', push.syncPermission)

const turnOn = async () => {
  if (enabling.value) return
  enabling.value = true
  try {
    await push.enable()
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    enabling.value = false
  }
}
</script>
