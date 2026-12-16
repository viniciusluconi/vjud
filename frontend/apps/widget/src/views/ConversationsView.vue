<template>
  <div class="flex flex-col h-full relative">
    <WidgetHeader :title="$t('globals.terms.message', 2)" />

    <div class="flex-1 overflow-y-auto pb-24">
      <ConversationsList />
    </div>

    <!-- Floating button over a fade to the background -->
    <div class="pointer-events-none absolute bottom-0 inset-x-0 h-[90px] bg-gradient-to-t from-background to-transparent">
      <div class="pointer-events-auto absolute bottom-5 inset-x-0 mx-auto w-fit">
        <StartConversationButton
          arrow
          fallback-label="globals.messages.sendUsMessage"
          class="shadow-[0_0_25px_0_rgb(9_14_21/0.12)]"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import ConversationsList from '@widget/components/ConversationsList.vue'
import WidgetHeader from '@widget/layouts/WidgetHeader.vue'
import StartConversationButton from '@widget/components/StartConversationButton.vue'
</script>
