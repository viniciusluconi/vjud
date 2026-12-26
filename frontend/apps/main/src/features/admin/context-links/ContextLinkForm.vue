<template>
  <form class="space-y-6 w-full">
    <FormField name="is_active" v-slot="{ value, handleChange }" v-if="!isNewForm">
      <FormItem>
        <SwitchField :title="$t('globals.terms.active')" :checked="value" @update:checked="handleChange" />
        <FormMessage />
      </FormItem>
    </FormField>

    <FormGrid>
      <FormField v-slot="{ componentField }" name="name">
        <FormItem>
          <FormLabel>{{ $t('globals.terms.name') }}</FormLabel>
          <FormControl>
            <Input
              maxlength="255"
              type="text"
              :placeholder="t('contextLink.namePlaceholder')"
              v-bind="componentField"
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      </FormField>

      <FormField v-slot="{ componentField }" name="url_template">
        <FormItem>
          <FormLabel>{{ $t('contextLink.urlTemplate') }}</FormLabel>
          <FormControl>
            <Input
              maxlength="2048"
              type="text"
              placeholder="https://tools.example.com/lookup?token={{token}}"
              v-bind="componentField"
            />
          </FormControl>
          <FormDescription>{{ $t('contextLink.urlTemplateHelp') }}</FormDescription>
          <FormMessage />
        </FormItem>
      </FormField>
    </FormGrid>

    <FormGrid>
      <FormField v-slot="{ componentField }" name="secret">
        <FormItem>
          <FormLabel>{{ $t('contextLink.secret') }}</FormLabel>
          <FormControl>
            <Input maxlength="300" type="password" v-bind="componentField" />
          </FormControl>
          <FormDescription>{{ $t('contextLink.secretHelp') }}</FormDescription>
          <FormMessage />
        </FormItem>
      </FormField>

      <FormField v-slot="{ componentField }" name="token_expiry_seconds">
        <FormItem>
          <FormLabel>{{ $t('contextLink.tokenExpiry') }}</FormLabel>
          <FormControl>
            <Input type="number" v-bind="componentField" />
          </FormControl>
          <FormDescription>{{ $t('contextLink.tokenExpiryHelp') }}</FormDescription>
          <FormMessage />
        </FormItem>
      </FormField>
    </FormGrid>

    <slot name="footer"></slot>
  </form>
</template>

<script setup>
import FormGrid from '@shared-ui/components/FormGrid.vue'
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
</script>
