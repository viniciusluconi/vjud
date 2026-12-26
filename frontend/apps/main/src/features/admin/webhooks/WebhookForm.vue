<template>
  <form novalidate class="webhook-form space-y-6 w-full">
    <FormField name="is_active" v-slot="{ value, handleChange }" v-if="!isNewForm">
      <FormItem>
        <SwitchField :title="$t('globals.terms.active')" :checked="value" @update:checked="handleChange" />
        <FormMessage />
      </FormItem>
    </FormField>

    <FormGrid class="webhook-settings-grid">
      <FormField v-slot="{ componentField }" name="name">
        <FormItem>
          <FormLabel>{{ $t('globals.terms.name') }}</FormLabel>
          <FormControl>
            <Input
              maxlength="255"
              type="text"
              :placeholder="t('admin.webhook.namePlaceholder')"
              v-bind="componentField"
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      </FormField>

      <FormField v-slot="{ componentField }" name="url">
        <FormItem>
          <FormLabel>{{ $t('globals.terms.url') }}</FormLabel>
          <FormControl>
            <Input maxlength="2048" type="url" placeholder="https://example.com/webhook" v-bind="componentField" />
          </FormControl>
          <FormMessage />
        </FormItem>
      </FormField>
    </FormGrid>

    <FormField name="events" v-slot="{ componentField, handleChange }">
      <FormItem>
        <FormLabel>{{ $t('globals.terms.event', 2) }}</FormLabel>
        <FormDescription>
          {{ $t('admin.webhook.events.description') }}
        </FormDescription>
        <FormControl>
          <div class="space-y-6">
            <div
              v-for="group in webhookEvents"
              :key="group.name"
              class="rounded-lg border bg-card"
            >
              <div class="border-b px-5 py-3">
                <h4 class="ui-subheading">{{ group.name }}</h4>
              </div>
              <div class="p-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div
                  v-for="event in group.events"
                  :key="event.value"
                  class="flex items-start space-x-3"
                >
                  <Checkbox
                    :id="`${eventId}-${event.value}`"
                    :checked="componentField.modelValue?.includes(event.value)"
                    @update:checked="
                      (checked) =>
                        handleEventChange(
                          checked,
                          event.value,
                          handleChange,
                          componentField.modelValue
                        )
                    "
                  />
                  <Label
                    :for="`${eventId}-${event.value}`"
                    class="font-normal text-sm cursor-pointer"
                    >{{ event.label }}</Label
                  >
                </div>
              </div>
            </div>
          </div>
        </FormControl>
        <FormMessage />
      </FormItem>
    </FormField>

    <FormGrid class="webhook-settings-grid">
      <FormField v-slot="{ componentField }" name="secret">
        <FormItem>
          <FormLabel>{{ $t('globals.terms.secret') }}</FormLabel>
          <FormControl>
            <Input maxlength="150" type="password" v-bind="componentField" />
          </FormControl>
          <FormDescription>{{ $t('admin.webhook.secret.description') }}</FormDescription>
          <FormMessage />
        </FormItem>
      </FormField>
    </FormGrid>

    <!-- Form submit button slot -->
    <slot name="footer"></slot>
  </form>
</template>

<script setup>
import { useId } from 'vue'
import { Label } from '@shared-ui/components/ui/label'
import FormGrid from '@shared-ui/components/FormGrid.vue'
import { ref } from 'vue'
import { Checkbox } from '@shared-ui/components/ui/checkbox'
import SwitchField from '@shared-ui/components/SwitchField.vue'
import { useI18n } from 'vue-i18n'
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription
} from '@shared-ui/components/ui/form'
import { Input } from '@shared-ui/components/ui/input'

defineProps({
  form: {
    type: Object,
    required: true
  },
  isNewForm: {
    type: Boolean
  }
})

const { t } = useI18n()
const eventId = useId()

const webhookEvents = ref([
  {
    name: t('globals.terms.conversation'),
    events: [
      {
        value: 'conversation.created',
        label: t('admin.webhook.event.conversationCreated')
      },
      {
        value: 'conversation.status_changed',
        label: t('admin.webhook.event.conversationStatusChanged')
      },
      {
        value: 'conversation.tags_changed',
        label: t('admin.webhook.event.conversationTagsChanged')
      },
      {
        value: 'conversation.assigned',
        label: t('admin.webhook.event.conversationAssigned')
      },
      {
        value: 'conversation.unassigned',
        label: t('admin.webhook.event.conversationUnassigned')
      }
    ]
  },
  {
    name: t('globals.terms.message'),
    events: [
      {
        value: 'message.created',
        label: t('admin.webhook.event.messageCreated')
      },
      {
        value: 'message.updated',
        label: t('admin.webhook.event.messageUpdated')
      }
    ]
  }
])

// If checked add event to the list, if unchecked remove it and call handleChange
const handleEventChange = (checked, eventName, handleChange, currentEvents) => {
  const events = currentEvents || []
  handleChange(checked ? [...events, eventName] : events.filter((e) => e !== eventName))
}
</script>

<style scoped>
.webhook-form {
  container-type: inline-size;
}

.webhook-settings-grid.form-grid {
  grid-template-columns: minmax(0, 1fr);
}

@container (min-width: 32rem) {
  .webhook-settings-grid.form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
