<template>
  <form class="space-y-4" @submit.prevent="$emit('calculate')">
    <SectionCard :title="t('viajud.calc.criteria')">
      <div class="space-y-5">
        <FieldLabel
          v-slot="field"
          :label="t('viajud.calc.interestCriterion')"
          :hint="criterion?.descricao"
        >
          <OptionSelect
            :id="field.id"
            v-model="form.criterio"
            :described-by="field.describedBy"
            :options="options.criterios"
          />
        </FieldLabel>
        <FormGrid compact>
          <FieldLabel v-slot="{ id }" :label="t('viajud.calc.index')">
            <OptionSelect :id="id" v-model="form.indice" :options="options.indices" />
          </FieldLabel>
          <FieldLabel v-slot="{ id }" :label="t('viajud.calc.indexBefore')">
            <OptionSelect
              :id="id"
              v-model="indexBefore"
              :options="[{ id: SAME, nome: t('viajud.calc.sameIndex') }, ...options.indices]"
            />
          </FieldLabel>
          <FieldLabel v-slot="{ id }" :label="t('viajud.calc.method')">
            <OptionSelect :id="id" v-model="form.metodo_correcao" :options="options.metodos" />
          </FieldLabel>
          <FieldLabel v-slot="{ id }" :label="t('viajud.calc.date')">
            <Input :id="id" v-model="form.data_calculo" type="date" required />
          </FieldLabel>
        </FormGrid>
        <FormGrid v-if="rates.before || rates.after" compact>
          <FieldLabel
            v-if="rates.before"
            v-slot="{ id }"
            :label="t(rates.after ? 'viajud.calc.rate' : 'viajud.calc.rateBefore')"
          >
            <Input :id="id" v-model="form.taxa_anterior" inputmode="decimal" />
          </FieldLabel>
          <FieldLabel
            v-if="rates.after && rates.before"
            v-slot="{ id }"
            :label="t('viajud.calc.rateAfter')"
          >
            <Input :id="id" v-model="form.taxa_posterior" inputmode="decimal" />
          </FieldLabel>
        </FormGrid>
        <FormGrid compact>
          <FieldLabel
            v-for="field in PARTIES"
            :key="field"
            v-slot="{ id }"
            :label="t(`viajud.calc.${field}`)"
          >
            <Input :id="id" v-model="form[field]" />
          </FieldLabel>
        </FormGrid>
      </div>
    </SectionCard>

    <SectionCard :title="t('viajud.calc.instalments')">
      <template #actions>
        <Button
          type="button"
          size="sm"
          variant="outline"
          @click="form.parcelas.push(emptyInstalment())"
        >
          <IconAdd aria-hidden="true" />{{ t('viajud.calc.addInstalment') }}
        </Button>
      </template>
      <ul class="space-y-4">
        <li v-for="(row, index) in form.parcelas" :key="index" class="calc-row calc-instalment">
          <FieldLabel
            v-slot="{ id }"
            class="calc-description"
            :label="t('viajud.calc.description')"
          >
            <Input
              :id="id"
              v-model="row.descricao"
              :placeholder="t('viajud.calc.instalmentPlaceholder')"
            />
          </FieldLabel>
          <FieldLabel v-slot="{ id }" :label="t('viajud.calc.value')">
            <Input :id="id" v-model="row.valor" inputmode="decimal" placeholder="0,00" />
          </FieldLabel>
          <FieldLabel v-slot="{ id }" :label="t('viajud.calc.baseDate')">
            <Input :id="id" v-model="row.data" type="date" />
          </FieldLabel>
          <div class="min-w-0 space-y-2">
            <FieldLabel v-slot="{ id }" :label="t('viajud.calc.interestSince')">
              <Input :id="id" v-model="row.juros_desde" type="date" :disabled="row.sem_juros" />
            </FieldLabel>
            <CheckLine v-model="row.sem_juros">{{ t('viajud.calc.noInterest') }}</CheckLine>
          </div>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            class="calc-remove"
            :aria-label="t('viajud.calc.removeInstalment', { number: index + 1 })"
            :title="t('viajud.calc.removeInstalment', { number: index + 1 })"
            @click="removeInstalment(index)"
          >
            <IconClose aria-hidden="true" />
          </Button>
        </li>
      </ul>
      <p class="mt-4 text-xs text-muted-foreground">{{ t('viajud.calc.interestHint') }}</p>
    </SectionCard>

    <SectionCard :title="t('viajud.calc.payments')">
      <template #actions>
        <Button
          type="button"
          size="sm"
          variant="outline"
          @click="form.abatimentos.push(emptyPayment())"
        >
          <IconAdd aria-hidden="true" />{{ t('viajud.calc.addPayment') }}
        </Button>
      </template>
      <ul v-if="form.abatimentos.length" class="space-y-4">
        <li v-for="(row, index) in form.abatimentos" :key="index" class="calc-row calc-payment">
          <FieldLabel
            v-slot="{ id }"
            class="calc-description"
            :label="t('viajud.calc.description')"
          >
            <Input
              :id="id"
              v-model="row.descricao"
              :placeholder="t('viajud.calc.paymentPlaceholder')"
            />
          </FieldLabel>
          <FieldLabel v-slot="{ id }" :label="t('viajud.calc.value')">
            <Input :id="id" v-model="row.valor" inputmode="decimal" placeholder="0,00" />
          </FieldLabel>
          <FieldLabel v-slot="{ id }" :label="t('globals.terms.date')">
            <Input :id="id" v-model="row.data" type="date" />
          </FieldLabel>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            class="calc-remove"
            :aria-label="t('viajud.calc.removePayment', { number: index + 1 })"
            :title="t('viajud.calc.removePayment', { number: index + 1 })"
            @click="form.abatimentos.splice(index, 1)"
          >
            <IconClose aria-hidden="true" />
          </Button>
        </li>
      </ul>
      <p v-else class="text-sm text-muted-foreground">{{ t('viajud.calc.noPayments') }}</p>
    </SectionCard>

    <SectionCard :title="t('viajud.calc.additions')">
      <template #actions>
        <Button
          type="button"
          size="sm"
          variant="outline"
          @click="form.acrescimos.push(emptyAddition())"
        >
          <IconAdd aria-hidden="true" />{{ t('viajud.calc.addPercentage') }}
        </Button>
      </template>
      <div class="space-y-3">
        <CheckLine v-model="form.multa">{{ t('viajud.calc.fine') }}</CheckLine>
        <CheckLine v-model="form.honorarios">{{ t('viajud.calc.fees') }}</CheckLine>
        <div v-for="(row, index) in form.acrescimos" :key="index" class="calc-row calc-addition">
          <FieldLabel
            v-slot="{ id }"
            class="calc-description"
            :label="t('viajud.calc.description')"
          >
            <Input
              :id="id"
              v-model="row.descricao"
              :placeholder="t('viajud.calc.additionPlaceholder')"
            />
          </FieldLabel>
          <FieldLabel v-slot="{ id }" :label="t('viajud.calc.percentage')">
            <Input :id="id" v-model="row.percentual" inputmode="decimal" placeholder="10" />
          </FieldLabel>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            class="calc-remove"
            :aria-label="t('viajud.calc.removePercentage', { number: index + 1 })"
            :title="t('viajud.calc.removePercentage', { number: index + 1 })"
            @click="form.acrescimos.splice(index, 1)"
          >
            <IconClose aria-hidden="true" />
          </Button>
        </div>
      </div>
    </SectionCard>

    <div class="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="ghost" :disabled="Boolean(running)" @click="$emit('clear')">
        {{ t('globals.terms.clear') }}
      </Button>
      <Button
        type="button"
        variant="outline"
        :is-loading="running === 'document'"
        :disabled="Boolean(running)"
        @click="$emit('document')"
      >
        <IconDownload aria-hidden="true" />{{ t('viajud.calc.generate') }}
      </Button>
      <Button type="submit" :is-loading="running === 'calculate'" :disabled="Boolean(running)">
        <IconCalculate aria-hidden="true" />{{ t('viajud.calc.calculate') }}
      </Button>
    </div>
  </form>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconCalculate from '~icons/material-symbols/calculate-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import FormGrid from '@shared-ui/components/FormGrid.vue'
import { Button } from '@shared-ui/components/ui/button'
import { Input } from '@shared-ui/components/ui/input'
import CheckLine from '../components/CheckLine.vue'
import FieldLabel from '../components/FieldLabel.vue'
import OptionSelect from '../components/OptionSelect.vue'
import SectionCard from '../components/SectionCard.vue'
import { emptyAddition, emptyInstalment, emptyPayment, ratesOf } from '../lib/calculation'

const PARTIES = ['autos', 'credor', 'devedor']
// A select cannot hold an empty value.
const SAME = 'same'

const props = defineProps({
  // From GET /calculo/opcoes: { criterios, indices, metodos }
  options: { type: Object, required: true },
  // 'calculate' or 'document' while the server works.
  running: { type: String, default: '' }
})
defineEmits(['calculate', 'document', 'clear'])
// From newCalculation.
const form = defineModel({ type: Object, required: true })

const { t } = useI18n()
const criterion = computed(() =>
  props.options.criterios.find((other) => other.id === form.value.criterio)
)
const rates = computed(() => ratesOf(criterion.value))
const indexBefore = computed({
  get: () => form.value.indice_anterior || SAME,
  set: (value) => (form.value.indice_anterior = value === SAME ? '' : value)
})

const removeInstalment = (index) => {
  form.value.parcelas.splice(index, 1)
  if (!form.value.parcelas.length) form.value.parcelas.push(emptyInstalment())
}
</script>

<style scoped>
.calc-row {
  @apply relative grid grid-cols-2 items-start gap-3 border-b border-border/60 pb-4 pr-10 last:border-0 last:pb-0;
}
.calc-description {
  @apply col-span-2;
}
.calc-remove {
  @apply absolute right-0 top-6;
}
@media (min-width: 1280px) {
  .calc-instalment {
    grid-template-columns: minmax(0, 1fr) 8.5rem 9.5rem 9.5rem;
  }
  .calc-payment {
    grid-template-columns: minmax(0, 1fr) 8.5rem 9.5rem;
  }
  .calc-addition {
    grid-template-columns: minmax(0, 1fr) 8.5rem;
  }
  .calc-description {
    @apply col-span-1;
  }
}
</style>
