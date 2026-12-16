<template>
  <div class="relative">
    <div
      class="px-10 pb-6"
      :class="widgetStore.isMobileFullScreen ? 'pt-[max(2rem,env(safe-area-inset-top))]' : 'pt-8'"
    >
      <div class="flex h-10 items-center gap-3 pr-10">
        <img
          v-if="widgetStore.branding?.logo_url"
          :src="widgetStore.branding?.logo_url"
          :alt="config.brand_name"
          class="max-h-10 max-w-[160px] object-contain"
        />
        <TeamAvatars class="ml-auto" />
      </div>
      <div class="mt-[70px]">
        <h1
          class="text-[28px] font-semibold leading-[34px] tracking-[-0.01em] break-words"
          :class="subTextColorClass"
        >
          {{ parsedGreeting }}
        </h1>
        <h1
          class="text-[28px] font-semibold leading-[34px] tracking-[-0.01em] break-words"
          :class="textColorClass"
        >
          {{ parsedIntroduction }}
        </h1>
      </div>
    </div>
    <div class="relative z-10 space-y-2.5 px-5 pb-2.5">
      <slot />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useUserStore } from '@widget/store/user.js'
import { useWidgetStore } from '@widget/store/widget.js'
import { useHeaderTheme } from '@widget/composables/useHeaderTheme.js'
import { renderTemplate } from '@shared-ui/utils/string.js'
import TeamAvatars from '@widget/components/TeamAvatars.vue'

const props = defineProps({
  config: {
    type: Object,
    required: true
  }
})

const userStore = useUserStore()
const widgetStore = useWidgetStore()

const userData = computed(() => ({
  firstName: userStore.firstName,
  lastName: userStore.lastName
}))

const parsedGreeting = computed(() => renderTemplate(props.config.greeting_message, userData.value))

const parsedIntroduction = computed(() =>
  renderTemplate(props.config.introduction_message, userData.value)
)

const { textColorClass, subTextColorClass } = useHeaderTheme()
</script>
