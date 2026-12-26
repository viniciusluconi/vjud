<template>
  <ViajudPage :title="t('viajud.nav.rules')">
    <template #actions>
      <Button as="a" size="sm" variant="outline" :href="rulesExportUrl" download="regras-viajud.md">
        <IconDownload aria-hidden="true" />
        {{ t('viajud.rules.export') }}
      </Button>
    </template>

    <div class="mx-auto w-full max-w-4xl space-y-4">
      <p class="text-sm text-muted-foreground">{{ t('viajud.rules.description') }}</p>
      <SectionCard v-if="store.agent.canWrite" :title="t('viajud.rules.new')">
        <form class="space-y-3" @submit.prevent="generate">
          <Textarea
            v-model="text"
            rows="4"
            :aria-label="t('viajud.rules.newText')"
            aria-describedby="viajud-new-rule-hint"
            :placeholder="t('viajud.rules.placeholder')"
            :readonly="generating"
          />
          <p id="viajud-new-rule-hint" class="text-xs text-muted-foreground">
            {{ t('viajud.rules.hint') }}
          </p>
          <NoteBox v-if="generating" tone="progress" role="status">
            {{ t('viajud.rules.writing') }}
            <span class="tabular-nums text-muted-foreground">{{ elapsed }}</span>
          </NoteBox>
          <Button
            type="submit"
            :is-loading="generating"
            :disabled="text.trim().length < MIN_LENGTH"
          >
            <IconBookmark aria-hidden="true" />
            {{ t('viajud.rules.generate') }}
          </Button>
        </form>
      </SectionCard>

      <SectionCard :title="t('viajud.rules.registered')">
        <template v-if="rules?.length" #actions>
          <span class="text-xs text-muted-foreground" role="status">
            {{
              t('viajud.rules.activeOf', { active: activeCount, total: rules.length }, activeCount)
            }}
          </span>
        </template>
        <NoteBox v-if="error" tone="error">
          <p>{{ error }}</p>
          <Button size="sm" variant="outline" @click="load">{{
            t('viajud.action.tryAgain')
          }}</Button>
        </NoteBox>
        <div v-else-if="!rules" class="space-y-3 pt-1" aria-busy="true">
          <Skeleton v-for="row in 3" :key="row" class="h-16 w-full" />
        </div>
        <ul v-else-if="rules.length" class="divide-y divide-border/60">
          <RuleItem
            v-for="rule in rules"
            :key="rule.id"
            :rule="rule"
            :can-write="store.agent.canWrite"
            :is-new="created.includes(rule.id)"
            @changed="load"
          />
        </ul>
        <EmptyState
          v-else
          :icon="IconSchool"
          :title="t('viajud.rules.empty')"
          :description="t('viajud.rules.emptyDescription')"
        />
      </SectionCard>
    </div>
  </ViajudPage>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconBookmark from '~icons/material-symbols/bookmark-add-outline-rounded'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconSchool from '~icons/material-symbols/school-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Skeleton } from '@shared-ui/components/ui/skeleton'
import { Textarea } from '@shared-ui/components/ui/textarea'
import api, { rulesExportUrl } from '@main/api/viajud'
import { useViajudStore } from '@main/stores/viajud'
import EmptyState from '@main/features/viajud/components/EmptyState.vue'
import NoteBox from '@main/features/viajud/components/NoteBox.vue'
import SectionCard from '@main/features/viajud/components/SectionCard.vue'
import ViajudPage from '@main/features/viajud/components/ViajudPage.vue'
import { errorMessage, useViajudToast } from '@main/features/viajud/composables/useViajudToast'
import { generatedRulesSummary } from '@main/features/viajud/lib/rules'
import RuleItem from '@main/features/viajud/rules/RuleItem.vue'

const MIN_LENGTH = 5

const { t } = useI18n()
const store = useViajudStore()
const toast = useViajudToast()
const rules = ref(null)
const error = ref('')
const text = ref('')
const generating = ref(false)
const created = ref([])
const seconds = ref(0)
let timer = null

const activeCount = computed(() => rules.value.filter((rule) => rule.ativo).length)
const elapsed = computed(
  () => `${Math.floor(seconds.value / 60)}:${String(seconds.value % 60).padStart(2, '0')}`
)

const load = async () => {
  try {
    const { data } = await api.getRules()
    rules.value = data.data.regras
    error.value = ''
  } catch (failure) {
    error.value = errorMessage(failure)
  }
}
onMounted(load)
onBeforeUnmount(() => clearInterval(timer))

// The AI reads the office's instructions and rules before writing, which takes minutes.
const generate = async () => {
  if (generating.value || text.value.trim().length < MIN_LENGTH) return
  generating.value = true
  seconds.value = 0
  timer = setInterval(() => seconds.value++, 1000)
  try {
    const { data } = await api.createRule(text.value)
    text.value = ''
    created.value = (data.data.regras || []).map((rule) => rule.id)
    toast.success(generatedRulesSummary(t, data.data))
    await load()
  } catch (failure) {
    toast.error(failure)
  } finally {
    clearInterval(timer)
    generating.value = false
  }
}
</script>
