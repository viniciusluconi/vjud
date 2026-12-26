<template>
  <LoadingOverlay :loading="isLoading" reserve-height>
    <div class="space-y-6">
      <div>
        <p class="text-sm-muted">{{ helptext }}</p>
      </div>
      <div v-if="type === 'new_conversation' && rules.length > 0">
        <Select v-model="executionMode" @update:modelValue="updateExecutionMode">
          <SelectTrigger class="w-fit flex gap-2">
            <IconSettings class="size-4" />
            <SelectValue>{{
              executionMode === 'first_match'
                ? $t('admin.automation.executeFirstMatchingRule')
                : $t('admin.automation.executeAllMatchingRules')
            }}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="first_match">{{
              $t('admin.automation.executeFirstMatchingRule')
            }}</SelectItem>
            <SelectItem value="all">{{
              $t('admin.automation.executeAllMatchingRules')
            }}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div
        v-if="!isLoading && rules.length === 0"
        class="flex flex-col items-center gap-2 px-4 py-12 text-center text-muted-foreground"
      >
        <IconSearchOff class="size-8" aria-hidden="true" />
        <p class="text-sm">{{ $t('admin.automation.noRulesFound') }}</p>
      </div>

      <div class="space-y-4">
        <div v-if="type === 'new_conversation'">
          <draggable
            v-model="rules"
            class="space-y-6"
            item-key="id"
            :animation="reducedMotion === 'reduce' ? 0 : 200"
            :force-fallback="true"
            fallback-on-body
            :fallback-tolerance="3"
            ghost-class="drag-ghost"
            @end="onDragEnd"
          >
            <template #item="{ element }">
              <div class="draggable-item">
                <RuleList :rule="element" @delete-rule="deleteRule" @toggle-rule="toggleRule" />
              </div>
            </template>
          </draggable>
        </div>
        <div v-else class="space-y-6">
          <RuleList
            v-for="rule in rules"
            :key="rule.id"
            :rule="rule"
            @delete-rule="deleteRule"
            @toggle-rule="toggleRule"
          />
        </div>
      </div>
    </div>
  </LoadingOverlay>
</template>

<script setup>
import { usePreferredReducedMotion } from '@vueuse/core'
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import RuleList from './RuleList.vue'
import LoadingOverlay from '@main/components/layout/LoadingOverlay.vue'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@shared-ui/components/ui/select'
import IconSearchOff from '~icons/material-symbols/search-off-outline-rounded'
import IconSettings from '~icons/material-symbols/settings-outline-rounded'
import draggable from 'vuedraggable'
import api from '@/api'
import { useEmitter } from '@/composables/useEmitter'
import { useErrorToast } from '@main/composables/useErrorToast'
import { EMITTER_EVENTS } from '@/constants/emitterEvents.js'

const reducedMotion = usePreferredReducedMotion()

const { t } = useI18n()
const emitter = useEmitter()
const showError = useErrorToast()

const isLoading = ref(false)
const rules = ref([])
const executionMode = ref('all')
const props = defineProps({
  type: {
    type: String,
    required: true
  },
  helptext: {
    type: String,
    required: false
  }
})

onMounted(() => {
  fetchRules()
})

const fetchRules = async () => {
  try {
    isLoading.value = true
    const resp = await api.getAutomationRules(props.type)
    rules.value = resp.data.data
    executionMode.value = resp.data.data[0]?.execution_mode || 'all'
  } catch (error) {
    showError(error)
  } finally {
    isLoading.value = false
  }
}

const changeRules = async (change) => {
  try {
    await change
  } catch (error) {
    showError(error)
  }
  fetchRules()
}
const deleteRule = (id) => changeRules(api.deleteAutomationRule(id))
const toggleRule = (id) => changeRules(api.toggleAutomationRule(id))

const onDragEnd = async () => {
  try {
    const weights = {}
    rules.value.forEach((rule, index) => {
      weights[rule.id] = index + 1
    })
    await api.updateAutomationRuleWeights(weights)
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      description: t('globals.messages.savedSuccessfully')
    })
  } catch (error) {
    showError(error)
  }
}

const updateExecutionMode = async () => {
  try {
    await api.updateAutomationRulesExecutionMode({
      mode: executionMode.value
    })
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      description: t('globals.messages.savedSuccessfully')
    })
  } catch (error) {
    showError(error)
  }
}
</script>

<style scoped>
.draggable-item {
  cursor: grab;
}

.draggable-item:active {
  cursor: grabbing;
}
</style>
