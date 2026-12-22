<template>
  <FieldLabel
    :label="t(`viajud.options.${name}`)"
    :hint="hint ? t(`viajud.options.${name}_hint`) : ''"
  >
    <template #default="{ id, describedBy }">
      <OptionSelect
        :id="id"
        v-model="model"
        :described-by="describedBy"
        :options="
          values.map((value) => ({ id: value, nome: t(`viajud.options.choice.${name}.${value}`) }))
        "
      />
    </template>
  </FieldLabel>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import FieldLabel from '../components/FieldLabel.vue'
import OptionSelect from '../components/OptionSelect.vue'

defineProps({
  // The option's name in the API, which names its texts too.
  name: { type: String, required: true },
  values: { type: Array, required: true },
  hint: { type: Boolean, default: false }
})
const model = defineModel({ type: String })
const { t } = useI18n()
</script>
