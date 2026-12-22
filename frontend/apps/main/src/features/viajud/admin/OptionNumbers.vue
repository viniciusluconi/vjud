<template>
  <FormGrid>
    <FieldLabel
      v-for="[key, min, max, step] in fields"
      :key="key"
      v-slot="{ id, describedBy }"
      :label="t(`viajud.options.${key}`)"
      :hint="t(`viajud.options.${key}_hint`)"
    >
      <Input
        :id="id"
        v-model="model[key]"
        type="number"
        :min="min"
        :max="max"
        :step="step"
        :aria-describedby="describedBy"
        required
      />
    </FieldLabel>
  </FormGrid>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import FormGrid from '@shared-ui/components/FormGrid.vue'
import { Input } from '@shared-ui/components/ui/input'
import FieldLabel from '../components/FieldLabel.vue'

// [[option, minimum, maximum, step]]
defineProps({ fields: { type: Array, required: true } })
const model = defineModel({ type: Object, required: true })
const { t } = useI18n()
</script>
