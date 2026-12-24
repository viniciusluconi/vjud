<template>
  <!-- What Juno only does once the agent says yes, shown as it will go out. One answer for all of it. -->
  <section class="mt-2 rounded-xl border border-border bg-card p-3" :aria-label="t(`juno.approval.${approval.reason}`)">
    <h3 class="flex items-center gap-2 text-sm font-semibold leading-5">
      <component :is="destructive ? IconDelete : IconShieldPerson" class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      {{ t(`juno.approval.${approval.reason}`) }}
    </h3>
    <ol class="mt-2 max-h-[50dvh] space-y-3 overflow-y-auto">
      <li v-for="(item, index) in approval.items" :key="index" class="text-sm leading-5">
        <p class="font-medium">{{ item.title }}</p>
        <dl v-if="item.fields?.length" class="mt-1 space-y-0.5">
          <div v-for="(field, position) in item.fields" :key="position">
            <dt class="inline text-muted-foreground">{{ field.label }}:</dt>
            <dd class="inline whitespace-pre-wrap">{{ ` ${field.value}` }}</dd>
          </div>
        </dl>
        <div
          v-if="item.text"
          class="chat-bubble-out mt-1 w-fit max-w-full whitespace-pre-wrap rounded-[7.5px] px-2.5 py-1.5 shadow-[0_1px_0.5px_rgb(11_20_26/0.13)]"
          v-html="formatWhatsAppText(item.text)"
        />
      </li>
    </ol>
    <div class="mt-3 flex flex-wrap gap-2">
      <Button
        size="sm"
        :variant="destructive ? 'destructive' : 'default'"
        :disabled="!!busy"
        :is-loading="busy === 'yes'"
        @click="decide(true)"
      >
        {{ t(destructive ? 'juno.approval.confirmDelete' : 'juno.approval.confirm') }}
      </Button>
      <Button size="sm" variant="outline" :disabled="!!busy" :is-loading="busy === 'no'" @click="decide(false)">
        {{ t('juno.approval.decline') }}
      </Button>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconDelete from '~icons/material-symbols/delete-outline'
import IconShieldPerson from '~icons/material-symbols/shield-person-outline'
import { Button } from '@shared-ui/components/ui/button'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useEmitter } from '@main/composables/useEmitter'
import { formatWhatsAppText } from '@main/features/conversation/message/whatsappFormat.js'
import { useJunoStore } from '@main/stores/juno'

const props = defineProps({
  // { id, reason: 'delete' | 'filing' | 'many' | 'outside', items: [{ title, text, fields }] }
  approval: { type: Object, required: true }
})

const { t } = useI18n()
const emitter = useEmitter()
const store = useJunoStore()

const destructive = computed(() => props.approval.reason === 'delete')
const busy = ref('')

const decide = async (approved) => {
  busy.value = approved ? 'yes' : 'no'
  try {
    await store.decide(props.approval.id, approved)
  } catch (error) {
    busy.value = ''
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description: handleHTTPError(error).message })
    // Answered in another tab, or no longer waiting: show it as it is now.
    store.load()
  }
}
</script>
