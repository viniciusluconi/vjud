<template>
  <form @submit="onSubmit" novalidate class="space-y-6 w-full">
    <FormField v-slot="{ componentField, handleChange }" name="enabled">
      <FormItem>
        <SwitchField
          :title="t('globals.terms.enabled')"
          :checked="componentField.modelValue"
          @update:checked="handleChange"
        />
      </FormItem>
    </FormField>

    <FormField v-slot="{ componentField }" name="name">
      <FormItem>
        <FormLabel>{{ t('globals.terms.name') }}</FormLabel>
        <FormControl>
          <Input maxlength="140" type="text" v-bind="componentField" />
        </FormControl>
        <FormDescription>{{ t('admin.ai.assistant.nameHint') }}</FormDescription>
        <FormMessage />
      </FormItem>
    </FormField>

    <div class="space-y-2">
      <p class="text-sm font-semibold tracking-label text-muted-foreground">{{ t('admin.ai.assistant.avatar') }}</p>
      <AvatarUpload
        :src="avatarPreview"
        :name="form.values.name || ''"
        :label="t('globals.messages.upload')"
        @upload="onAvatarUpload"
        @remove="onAvatarRemove"
      />
    </div>

    <FormField v-slot="{ componentField }" name="description">
      <FormItem>
        <FormLabel>{{ t('globals.terms.description') }}</FormLabel>
        <FormControl>
          <Textarea
            rows="3"
            :placeholder="t('admin.ai.assistant.descriptionPlaceholder')"
            v-bind="componentField"
          />
        </FormControl>
        <FormDescription>{{ t('admin.ai.assistant.descriptionHint') }}</FormDescription>
        <FormMessage />
      </FormItem>
    </FormField>

    <FormField v-slot="{ componentField }" name="expectation">
      <FormItem>
        <FormLabel>{{ t('admin.ai.assistant.expectation') }}</FormLabel>
        <FormControl>
          <Textarea
            rows="2"
            :placeholder="t('admin.ai.assistant.expectationPlaceholder')"
            v-bind="componentField"
          />
        </FormControl>
        <FormDescription>{{ t('admin.ai.assistant.expectationHint') }}</FormDescription>
        <FormMessage />
      </FormItem>
    </FormField>

    <FormGrid compact>
      <FormField v-slot="{ componentField }" name="tone">
        <FormItem>
          <FormLabel>{{ t('admin.ai.assistant.tone') }}</FormLabel>
          <FormControl>
            <Select v-bind="componentField">
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem v-for="tone in tones" :key="tone" :value="tone">
                    {{ t(`admin.ai.assistant.toneOption.${tone}`) }}
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </FormControl>
          <FormMessage />
        </FormItem>
      </FormField>

      <FormField v-slot="{ componentField }" name="response_length">
        <FormItem>
          <FormLabel>{{ t('admin.ai.assistant.responseLength') }}</FormLabel>
          <FormControl>
            <Select v-bind="componentField">
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem v-for="length in responseLengths" :key="length" :value="length">
                    {{ t(`admin.ai.assistant.responseLengthOption.${length}`) }}
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </FormControl>
          <FormMessage />
        </FormItem>
      </FormField>

      <FormField v-slot="{ componentField }" name="max_turns">
        <FormItem>
          <FormLabel>{{ t('admin.ai.assistant.maxTurns') }}</FormLabel>
          <FormControl>
            <Input type="number" min="1" max="20" v-bind="componentField" />
          </FormControl>
          <FormDescription>{{ t('admin.ai.assistant.maxTurnsHint') }}</FormDescription>
          <FormMessage />
        </FormItem>
      </FormField>
    </FormGrid>

    <FormField v-slot="{ componentField, handleChange }" name="languages">
      <FormItem>
        <FormLabel>{{ t('globals.terms.language', 2) }}</FormLabel>
        <FormControl>
          <TagsInput :modelValue="componentField.modelValue" @update:modelValue="handleChange">
            <TagsInputItem v-for="item in componentField.modelValue" :key="item" :value="item">
              <TagsInputItemText />
              <TagsInputItemDelete />
            </TagsInputItem>
            <TagsInputInput :placeholder="t('admin.ai.assistant.languagesPlaceholder')" />
          </TagsInput>
        </FormControl>
        <FormDescription>{{ t('admin.ai.assistant.languagesHint') }}</FormDescription>
        <FormMessage />
      </FormItem>
    </FormField>

    <FormField v-slot="{ componentField, handleChange, meta }" name="citations_enabled">
      <FormItem>
        <SwitchField
          :title="t('admin.ai.assistant.includeArticleReferences')"
          :description="t('admin.ai.assistant.includeArticleReferencesHint')"
          :checked="componentField.modelValue"
          @update:checked="(value) => handleChange(value, meta.validated)"
        />
      </FormItem>
    </FormField>

    <FormField v-slot="{ componentField, handleChange }" name="knowledge_disabled">
      <FormItem>
        <SwitchField
          :title="t('admin.ai.assistant.ownKnowledge')"
          :description="t('admin.ai.assistant.ownKnowledgeHint')"
          :checked="componentField.modelValue"
          @update:checked="handleChange"
        />
      </FormItem>
    </FormField>

    <FormField v-slot="{ componentField, handleChange }" name="handoff_enabled">
      <FormItem>
        <SwitchField
          :title="t('admin.ai.assistant.offerHandoff')"
          :description="t('admin.ai.assistant.offerHandoffHint')"
          :checked="componentField.modelValue"
          @update:checked="handleChange"
        />
      </FormItem>
    </FormField>

    <FormField v-slot="{ componentField }" name="fallback_team_id">
      <FormItem>
        <FormLabel>{{ t('admin.ai.assistant.fallbackTeam') }}</FormLabel>
        <FormControl>
          <Select v-bind="componentField">
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="none">{{ t('globals.terms.none') }}</SelectItem>
                <SelectItem v-for="team in teams" :key="team.id" :value="String(team.id)">
                  {{ team.name }}
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </FormControl>
        <FormDescription>{{ t('admin.ai.assistant.fallbackTeamHint') }}</FormDescription>
        <FormMessage />
      </FormItem>
    </FormField>

    <div class="box p-4 space-y-4">
      <FormField v-slot="{ componentField, handleChange }" name="human_paced">
        <FormItem>
          <SwitchField
            :title="t('admin.ai.assistant.pacing.title')"
            :description="t('admin.ai.assistant.pacing.description')"
            :checked="componentField.modelValue"
            @update:checked="handleChange"
          />
        </FormItem>
      </FormField>

      <template v-if="form.values.human_paced">
        <FormField v-slot="{ componentField }" name="pacing_business_hours_id" keep-value>
          <FormItem>
            <FormLabel>{{ t('admin.ai.assistant.pacing.businessHours') }}</FormLabel>
            <FormControl>
              <Select v-bind="componentField">
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="none">{{ t('admin.ai.assistant.pacing.alwaysOpen') }}</SelectItem>
                    <SelectItem v-for="bh in businessHours" :key="bh.id" :value="String(bh.id)">
                      {{ bh.name }}
                    </SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </FormControl>
            <FormDescription>{{ t('admin.ai.assistant.pacing.businessHoursHint') }}</FormDescription>
            <FormMessage />
          </FormItem>
        </FormField>

        <FormGrid compact>
          <FormField v-slot="{ componentField }" name="pacing_quiet_seconds" keep-value>
            <FormItem>
              <FormLabel>{{ t('admin.ai.assistant.pacing.quietSeconds') }}</FormLabel>
              <FormControl>
                <Input type="number" min="10" max="1800" v-bind="componentField" />
              </FormControl>
              <FormMessage />
            </FormItem>
          </FormField>
          <FormField v-slot="{ componentField }" name="pacing_delay_min_minutes" keep-value>
            <FormItem>
              <FormLabel>{{ t('admin.ai.assistant.pacing.delayMin') }}</FormLabel>
              <FormControl>
                <Input type="number" min="0" max="120" v-bind="componentField" />
              </FormControl>
              <FormMessage />
            </FormItem>
          </FormField>
          <FormField v-slot="{ componentField }" name="pacing_delay_max_minutes" keep-value>
            <FormItem>
              <FormLabel>{{ t('admin.ai.assistant.pacing.delayMax') }}</FormLabel>
              <FormControl>
                <Input type="number" min="1" max="120" v-bind="componentField" />
              </FormControl>
              <FormMessage />
            </FormItem>
          </FormField>
          <FormField v-slot="{ componentField }" name="pacing_morning_spread_minutes" keep-value>
            <FormItem>
              <FormLabel>{{ t('admin.ai.assistant.pacing.morningSpread') }}</FormLabel>
              <FormControl>
                <Input type="number" min="1" max="240" v-bind="componentField" />
              </FormControl>
              <FormMessage />
            </FormItem>
          </FormField>
        </FormGrid>
        <p class="ui-description">{{ t('admin.ai.assistant.pacing.delaysHint') }}</p>

        <FormGrid compact>
          <FormField v-slot="{ componentField }" name="pacing_reply_delay_min_seconds" keep-value>
            <FormItem>
              <FormLabel>{{ t('admin.ai.assistant.pacing.replyDelayMinSeconds') }}</FormLabel>
              <FormControl>
                <Input type="number" min="0" max="120" v-bind="componentField" />
              </FormControl>
              <FormMessage />
            </FormItem>
          </FormField>
          <FormField v-slot="{ componentField }" name="pacing_reply_delay_max_seconds" keep-value>
            <FormItem>
              <FormLabel>{{ t('admin.ai.assistant.pacing.replyDelayMaxSeconds') }}</FormLabel>
              <FormControl>
                <Input type="number" min="0" max="120" v-bind="componentField" />
              </FormControl>
              <FormMessage />
            </FormItem>
          </FormField>
        </FormGrid>
        <p class="ui-description">{{ t('admin.ai.assistant.pacing.replyDelaySecondsHint') }}</p>

        <FormField v-slot="{ componentField, handleChange }" name="pacing_any_time" keep-value>
          <FormItem>
            <SwitchField
              :title="t('admin.ai.assistant.pacing.anyTime')"
              :description="t('admin.ai.assistant.pacing.anyTimeHint')"
              :checked="componentField.modelValue"
              @update:checked="handleChange"
            />
          </FormItem>
        </FormField>

        <FormField v-slot="{ componentField, handleChange }" name="pacing_office_pause" keep-value>
          <FormItem>
            <SwitchField
              :title="t('admin.ai.assistant.pacing.officePause')"
              :description="t('admin.ai.assistant.pacing.officePauseHint')"
              :checked="componentField.modelValue"
              @update:checked="handleChange"
            />
          </FormItem>
        </FormField>

        <FormField v-slot="{ componentField, handleChange }" name="pacing_window_guard" keep-value>
          <FormItem>
            <SwitchField
              :title="t('admin.ai.assistant.pacing.windowGuard')"
              :description="t('admin.ai.assistant.pacing.windowGuardHint')"
              :checked="componentField.modelValue"
              @update:checked="handleChange"
            />
          </FormItem>
        </FormField>

        <p class="ui-description">{{ t('admin.ai.assistant.pacing.ignoredFieldsHint') }}</p>
      </template>
    </div>

    <FormField v-slot="{ componentField }" name="instructions">
      <FormItem>
        <FormLabel>{{ t('admin.ai.assistant.instructions') }}</FormLabel>
        <FormControl>
          <Textarea
            rows="6"
            :placeholder="t('admin.ai.assistant.instructionsPlaceholder')"
            v-bind="componentField"
          />
        </FormControl>
        <FormDescription>{{ t('admin.ai.assistant.instructionsHint') }}</FormDescription>
        <FormMessage />
      </FormItem>
    </FormField>

    <FormField v-slot="{ componentField }" name="guardrails">
      <FormItem>
        <FormLabel>{{ t('admin.ai.assistant.guardrails') }}</FormLabel>
        <FormControl>
          <Textarea
            rows="6"
            :placeholder="t('admin.ai.assistant.guardrailsPlaceholder')"
            v-bind="componentField"
          />
        </FormControl>
        <FormDescription>{{ t('admin.ai.assistant.guardrailsHint') }}</FormDescription>
        <FormMessage />
      </FormItem>
    </FormField>

    <div class="space-y-2">
      <p class="text-sm font-semibold tracking-label text-muted-foreground">{{ t('admin.ai.assistant.tools') }}</p>
      <p class="ui-description">{{ t('admin.ai.assistant.toolsHint') }}</p>
      <div class="space-y-3 mt-3">
        <div v-for="tool in tools" :key="tool.id" class="flex items-center space-x-2">
          <Checkbox
            :id="`tool-${tool.id}`"
            :checked="selectedToolIds.includes(tool.id)"
            @update:checked="(checked) => toggleTool(tool.id, checked)"
          />
          <label :for="`tool-${tool.id}`" class="cursor-pointer text-sm leading-5">
            {{ tool.display_name }}
          </label>
        </div>
        <p v-if="!tools.length" class="ui-description">
          {{ t('admin.ai.assistant.toolsEmpty') }}
        </p>
      </div>
    </div>

    <div class="flex justify-end mt-10">
      <Button type="submit" :isLoading="formLoading">
        {{ isEditing ? t('globals.messages.save') : t('globals.messages.create') }}
      </Button>
    </div>
  </form>
</template>

<script setup>
import FormGrid from '@shared-ui/components/FormGrid.vue'
import { ref, watch, onMounted } from 'vue'
import { useForm } from 'vee-validate'
import { revealFormError } from '@shared-ui/utils/inView'
import { toTypedSchema } from '@vee-validate/zod'
import * as z from 'zod'
import { Button } from '@shared-ui/components/ui/button/index.js'
import { Input } from '@shared-ui/components/ui/input/index.js'
import { Textarea } from '@shared-ui/components/ui/textarea/index.js'
import { Checkbox } from '@shared-ui/components/ui/checkbox/index.js'
import {
  TagsInput,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText
} from '@shared-ui/components/ui/tags-input'
import { AvatarUpload } from '@shared-ui/components/ui/avatar'
import SwitchField from '@shared-ui/components/SwitchField.vue'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@shared-ui/components/ui/select/index.js'
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage
} from '@shared-ui/components/ui/form/index.js'
import { useEmitter } from '@/composables/useEmitter.js'
import { EMITTER_EVENTS } from '@/constants/emitterEvents.js'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useI18n } from 'vue-i18n'
import api from '@/api'

const tones = ['friendly', 'professional', 'neutral', 'casual']
const responseLengths = ['concise', 'balanced', 'detailed']

const props = defineProps({
  initialValues: { type: Object, default: () => ({}) },
  isEditing: { type: Boolean, default: false },
  submitForm: { type: Function, required: true }
})

const { t } = useI18n()
const emitter = useEmitter()
const formLoading = ref(false)
const tools = ref([])
const teams = ref([])
const businessHours = ref([])
const selectedToolIds = ref([])
const avatarFile = ref(null)
const avatarPreview = ref('')
const removeAvatar = ref(false)

const onAvatarUpload = (file) => {
  if (!file) return
  avatarFile.value = file
  avatarPreview.value = URL.createObjectURL(file)
  removeAvatar.value = false
}

const onAvatarRemove = () => {
  avatarFile.value = null
  avatarPreview.value = ''
  removeAvatar.value = true
}

const PACING_LIMITS = {
  pacing_quiet_seconds: [10, 1800],
  pacing_delay_min_minutes: [0, 120],
  pacing_delay_max_minutes: [1, 120],
  pacing_morning_spread_minutes: [1, 240],
  pacing_reply_delay_min_seconds: [0, 120],
  pacing_reply_delay_max_seconds: [0, 120]
}

const form = useForm({
  validationSchema: toTypedSchema(
    z.object({
      name: z
        .string({ required_error: t('globals.messages.required') })
        .min(1, { message: t('globals.messages.required') }),
      description: z.string().optional(),
      expectation: z.string().optional(),
      tone: z.string().optional(),
      response_length: z.string().optional(),
      max_turns: z.coerce
        .number()
        .int()
        .min(1, { message: t('admin.ai.assistant.maxTurnsHint') })
        .max(20, { message: t('admin.ai.assistant.maxTurnsHint') }),
      fallback_team_id: z.string().optional(),
      handoff_enabled: z.boolean().optional(),
      citations_enabled: z.boolean().optional(),
      knowledge_disabled: z.boolean().optional(),
      languages: z.array(z.string()).optional(),
      instructions: z.string().optional(),
      guardrails: z.string().optional(),
      enabled: z.boolean().optional(),
      human_paced: z.boolean().optional(),
      pacing_business_hours_id: z.string().optional(),
      pacing_quiet_seconds: z.coerce.number(),
      pacing_delay_min_minutes: z.coerce.number(),
      pacing_delay_max_minutes: z.coerce.number(),
      pacing_morning_spread_minutes: z.coerce.number(),
      pacing_reply_delay_min_seconds: z.coerce.number(),
      pacing_reply_delay_max_seconds: z.coerce.number(),
      pacing_any_time: z.boolean().optional(),
      pacing_office_pause: z.boolean().optional(),
      pacing_window_guard: z.boolean().optional()
    }).superRefine((values, ctx) => {
      // Off, these are out of sight and the server brings a wrong one back into its range.
      if (!values.human_paced) return
      for (const [name, [min, max]] of Object.entries(PACING_LIMITS)) {
        if (Number.isInteger(values[name]) && values[name] >= min && values[name] <= max) continue
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [name],
          message: t('validation.minmaxNumber', { min, max })
        })
      }
    })
  ),
  initialValues: {
    name: '',
    description: '',
    expectation: '',
    tone: 'friendly',
    response_length: 'balanced',
    max_turns: 6,
    fallback_team_id: 'none',
    handoff_enabled: true,
    citations_enabled: true,
    knowledge_disabled: false,
    languages: [],
    instructions: '',
    guardrails: '',
    enabled: true,
    human_paced: false,
    pacing_business_hours_id: 'none',
    pacing_quiet_seconds: 120,
    pacing_delay_min_minutes: 3,
    pacing_delay_max_minutes: 10,
    pacing_morning_spread_minutes: 90,
    pacing_reply_delay_min_seconds: 0,
    pacing_reply_delay_max_seconds: 0,
    pacing_any_time: false,
    pacing_office_pause: true,
    pacing_window_guard: true
  }
})

const toggleTool = (id, checked) => {
  if (checked) {
    if (!selectedToolIds.value.includes(id)) selectedToolIds.value.push(id)
  } else {
    selectedToolIds.value = selectedToolIds.value.filter((t) => t !== id)
  }
}

watch(
  () => props.initialValues,
  (values) => {
    form.setValues(
      {
        name: values.name || '',
        description: values.description || '',
        expectation: values.expectation || '',
        tone: values.tone || 'friendly',
        response_length: values.response_length || 'balanced',
        max_turns: values.max_turns ?? 6,
        fallback_team_id: values.fallback_team_id ? String(values.fallback_team_id) : 'none',
        handoff_enabled: values.handoff_enabled ?? true,
        citations_enabled: values.citations_enabled ?? !props.isEditing,
        knowledge_disabled: !!values.knowledge_disabled,
        languages: [...(values.languages || [])],
        instructions: values.instructions || '',
        guardrails: values.guardrails || '',
        enabled: values.enabled ?? true,
        human_paced: !!values.human_paced,
        pacing_business_hours_id: values.pacing?.business_hours_id
          ? String(values.pacing.business_hours_id)
          : 'none',
        pacing_quiet_seconds: values.pacing?.quiet_seconds || 120,
        pacing_delay_min_minutes: values.pacing?.delay_min_minutes ?? 3,
        pacing_delay_max_minutes: values.pacing?.delay_max_minutes || 10,
        pacing_morning_spread_minutes: values.pacing?.morning_spread_minutes || 90,
        pacing_reply_delay_min_seconds: values.pacing?.reply_delay_min_seconds ?? 0,
        pacing_reply_delay_max_seconds: values.pacing?.reply_delay_max_seconds ?? 0,
        pacing_any_time: !!values.pacing?.any_time,
        pacing_office_pause: !values.pacing?.office_pause_disabled,
        pacing_window_guard: !values.pacing?.window_guard_disabled
      },
      false
    )
    selectedToolIds.value = [...(values.tool_ids || [])]
    avatarFile.value = null
    avatarPreview.value = values.avatar_url || ''
    removeAvatar.value = false
    form.setErrors({})
  },
  { immediate: true, deep: true }
)

onMounted(async () => {
  try {
    const [toolsResp, teamsResp] = await Promise.all([api.getAITools(), api.getTeamsCompact()])
    tools.value = (toolsResp.data.data || []).filter((tool) => tool.enabled)
    teams.value = teamsResp.data.data || []
    try {
      const bhResp = await api.getAllBusinessHours()
      businessHours.value = bhResp.data.data || []
    } catch {
      businessHours.value = []
    }
  } catch (error) {
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  }
})

const onSubmit = form.handleSubmit(async (values) => {
  try {
    formLoading.value = true
    const payload = {
      name: values.name,
      description: values.description || '',
      expectation: values.expectation || '',
      tone: values.tone || 'friendly',
      response_length: values.response_length || 'balanced',
      max_turns: Number(values.max_turns),
      fallback_team_id:
        values.fallback_team_id && values.fallback_team_id !== 'none'
          ? Number(values.fallback_team_id)
          : null,
      handoff_enabled: !!values.handoff_enabled,
      citations_enabled: !!values.citations_enabled,
      knowledge_disabled: !!values.knowledge_disabled,
      languages: values.languages || [],
      instructions: values.instructions || '',
      guardrails: values.guardrails || '',
      enabled: !!values.enabled,
      remove_avatar: removeAvatar.value,
      tool_ids: [...selectedToolIds.value],
      human_paced: !!values.human_paced,
      pacing: {
        business_hours_id:
          values.pacing_business_hours_id && values.pacing_business_hours_id !== 'none'
            ? Number(values.pacing_business_hours_id)
            : 0,
        quiet_seconds: Number(values.pacing_quiet_seconds),
        delay_min_minutes: Number(values.pacing_delay_min_minutes),
        delay_max_minutes: Number(values.pacing_delay_max_minutes),
        morning_spread_minutes: Number(values.pacing_morning_spread_minutes),
        reply_delay_min_seconds: Number(values.pacing_reply_delay_min_seconds),
        reply_delay_max_seconds: Number(values.pacing_reply_delay_max_seconds),
        any_time: !!values.pacing_any_time,
        office_pause_disabled: !values.pacing_office_pause,
        window_guard_disabled: !values.pacing_window_guard
      }
    }
    const formData = new FormData()
    formData.append('data', JSON.stringify(payload))
    if (avatarFile.value) {
      formData.append('files', avatarFile.value)
    }
    await props.submitForm(formData)
  } finally {
    formLoading.value = false
  }
}, revealFormError)
</script>
