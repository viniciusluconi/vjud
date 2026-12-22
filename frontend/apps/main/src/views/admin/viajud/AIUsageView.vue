<template>
  <AdminSplitLayout>
    <template #content>
      <AdminToolbar class="mb-5">
        <template #left>
          <Tabs v-model="days">
            <TabsList :aria-label="t('viajud.usage.period')">
              <TabsTrigger v-for="period in PERIODS" :key="period" :value="period">
                {{ t('viajud.usage.days', { count: period }) }}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </template>
      </AdminToolbar>
      <ConfigState :loading="loading" :error="error" :ready="Boolean(usage)" @retry="load">
        <div class="space-y-5">
          <dl class="grid grid-cols-2 gap-3">
            <div class="box bg-card p-4">
              <dt class="text-sm text-muted-foreground">{{ t('viajud.usage.calls') }}</dt>
              <dd class="text-2xl font-bold tabular-nums">{{ format.count(usage.chamadas) }}</dd>
            </div>
            <div class="box bg-card p-4">
              <dt class="text-sm text-muted-foreground">{{ t('viajud.usage.estimatedCost') }}</dt>
              <dd class="text-2xl font-bold tabular-nums">
                {{ format.money(usage.custo_usd, 'USD') }}
              </dd>
            </div>
          </dl>
          <div
            v-if="usage.linhas.length"
            class="overflow-x-auto rounded-lg border border-border bg-card"
          >
            <table class="w-full min-w-[46rem] text-left text-sm">
              <thead class="border-b border-border bg-muted/40 text-muted-foreground">
                <tr class="[&>th]:h-11 [&>th]:px-3 [&>th]:font-medium">
                  <th scope="col">{{ t('viajud.usage.task') }}</th>
                  <th scope="col">{{ t('viajud.usage.level') }}</th>
                  <th scope="col">{{ t('globals.terms.model') }}</th>
                  <th v-for="column in NUMBERS" :key="column" scope="col" class="text-right">
                    {{ t(`viajud.usage.${column}`) }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(row, index) in usage.linhas"
                  :key="index"
                  class="border-b border-border/60 last:border-0 [&>td]:px-3 [&>td]:py-2.5"
                >
                  <td>
                    {{
                      TASKS.includes(row.tarefa) ? t(`viajud.usage.task.${row.tarefa}`) : row.tarefa
                    }}
                  </td>
                  <td>
                    {{
                      LEVELS.includes(row.nivel)
                        ? t(`viajud.usage.levelName.${row.nivel}`)
                        : row.nivel
                    }}
                  </td>
                  <td class="text-muted-foreground [overflow-wrap:anywhere]">
                    {{ row.modelo || '—' }}
                  </td>
                  <td class="text-right tabular-nums">{{ format.count(row.chamadas) }}</td>
                  <td class="text-right tabular-nums">{{ format.count(row.tokens_entrada) }}</td>
                  <td class="text-right tabular-nums">{{ format.count(row.tokens_saida) }}</td>
                  <td class="text-right tabular-nums" :class="{ 'text-destructive': row.falhas }">
                    {{ format.count(row.falhas) }}
                  </td>
                  <td class="text-right tabular-nums">{{ format.money(row.custo_usd, 'USD') }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <EmptyState v-else :icon="IconChart" :title="t('viajud.usage.empty')" />
        </div>
      </ConfigState>
    </template>
    <template #help>
      <p>{{ t('viajud.usage.help') }}</p>
      <p>{{ t('viajud.usage.helpCost') }}</p>
      <router-link class="link-style" :to="{ name: 'ai-providers' }">{{
        t('viajud.options.providerLink')
      }}</router-link>
    </template>
  </AdminSplitLayout>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconChart from '~icons/material-symbols/bar-chart-outline-rounded'
import AdminSplitLayout from '@/layouts/admin/AdminSplitLayout.vue'
import AdminToolbar from '@main/layouts/admin/AdminToolbar.vue'
import { Tabs, TabsList, TabsTrigger } from '@shared-ui/components/ui/tabs'
import api from '@main/api/viajud'
import ConfigState from '@main/features/viajud/admin/ConfigState.vue'
import EmptyState from '@main/features/viajud/components/EmptyState.vue'
import { useViajudFormat } from '@main/features/viajud/composables/useViajudFormat'
import { errorMessage } from '@main/features/viajud/composables/useViajudToast'

const PERIODS = ['7', '30', '90']
// The ones with a name in the app's language; another the server adds shows by its own.
const TASKS = ['peca', 'regra', 'classificacao']
const LEVELS = ['rapido', 'padrao', 'avancado', 'maximo', 'fixo']
const NUMBERS = ['calls', 'tokensIn', 'tokensOut', 'failures', 'cost']

const { t } = useI18n()
const format = useViajudFormat()
const days = ref('30')
const usage = ref(null)
const loading = ref(true)
const error = ref('')
let request = 0

const load = async () => {
  const mine = ++request
  loading.value = true
  try {
    const { data } = await api.getAIUsage(Number(days.value))
    if (mine !== request) return
    usage.value = data.data
    error.value = ''
  } catch (failure) {
    if (mine === request) error.value = errorMessage(failure)
  } finally {
    if (mine === request) loading.value = false
  }
}
onMounted(load)
watch(days, load)
</script>
