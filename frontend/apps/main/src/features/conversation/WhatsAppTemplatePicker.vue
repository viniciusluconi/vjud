<template>
  <div :class="{ 'flex flex-col min-h-0': fill }">
    <p v-if="isFetching" class="py-2 text-sm text-muted-foreground">
      {{ $t('globals.terms.loading') }}
    </p>
    <p v-else-if="!approvedTemplates.length" class="py-2 text-sm text-muted-foreground">
      {{ $t('conversation.whatsapp.noApprovedTemplates') }}
    </p>

    <div v-else-if="!selectedTemplate" :class="fill ? 'flex flex-col flex-1 min-h-0' : ''">
      <SearchInput
        ref="searchInputRef"
        v-model="search"
        class="mb-2 shrink-0"
        :placeholder="$t('globals.terms.search')"
        :clear-label="$t('globals.messages.clearSearch')"
      />

      <div class="overflow-y-auto pr-1" :class="fill ? 'flex-1 min-h-0' : 'h-80'">
        <p
          v-if="!filteredTemplates.length"
          class="flex h-full items-center justify-center text-center text-sm text-muted-foreground"
        >
          {{ $t('globals.messages.noResultsFound') }}
        </p>
        <ul v-else>
          <li v-for="tmpl in filteredTemplates" :key="tmpl.id">
            <button
              type="button"
              class="w-full rounded-lg px-3 py-2.5 text-left text-sm leading-5 outline-none transition-colors can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              @click="$emit('pick', tmpl)"
            >
              <span class="flex items-baseline justify-between gap-3">
                <span class="min-w-0 truncate font-semibold">{{ tmpl.name }}</span>
                <span class="shrink-0 text-xs text-muted-foreground">{{ tmpl.language }}</span>
              </span>
              <span class="mt-0.5 line-clamp-2 text-muted-foreground">{{ tmpl.body_content }}</span>
            </button>
          </li>
        </ul>
      </div>
    </div>

    <div v-else class="space-y-4" :class="{ 'flex-1 min-h-0 overflow-y-auto': fill }">
      <div>
        <div class="mb-2 flex items-center justify-between gap-2">
          <p class="min-w-0 truncate text-sm font-semibold">{{ selectedTemplate.name }}</p>
          <Button type="button" variant="ghost" size="sm" @click="$emit('back')">
            {{ $t('globals.messages.back') }}
          </Button>
        </div>
        <!-- As the customer will read it. -->
        <div class="chat-wallpaper relative isolate overflow-hidden rounded-lg px-4 py-5">
          <div
            class="chat-bubble-out ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-[7.5px] px-[9px] pb-2 pt-1.5 text-sm leading-5 shadow-bubble"
            v-html="formatWhatsAppText(renderedPreview)"
          />
        </div>
      </div>

      <PdfFileInput
        v-if="needsDocument"
        :model-value="document"
        @update:model-value="(v) => $emit('update:document', v)"
      />

      <div v-for="ph in placeholders" :key="ph.key" class="grid grid-cols-3 gap-3 items-center">
        <label class="flex items-center gap-2 text-sm">
          {{ placeholderLabel(ph.name) }}
          <span class="text-xs text-muted-foreground">{{ ph.partLabel }}</span>
        </label>
        <Input
          :model-value="templateParams[ph.key]"
          @update:model-value="(v) => $emit('update:param', ph.key, v)"
          class="col-span-2"
        />
      </div>

      <div v-for="btn in urlButtonParams" :key="btn.key" class="grid grid-cols-3 gap-3 items-center">
        <label class="text-sm truncate" :title="btn.url">{{ btn.label }}</label>
        <Input
          :model-value="templateParams[btn.key]"
          @update:model-value="(v) => $emit('update:param', btn.key, v)"
          class="col-span-2"
          :placeholder="btn.hint"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { Button } from '@shared-ui/components/ui/button'
import { Input } from '@shared-ui/components/ui/input'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import { hasText } from '@shared-ui/utils/foldText'
import PdfFileInput from '@main/components/PdfFileInput.vue'
import { formatWhatsAppText } from './message/whatsappFormat.js'
import { placeholderLabel } from './whatsappTemplate.js'

const props = defineProps({
  approvedTemplates: { type: Array, default: () => [] },
  selectedTemplate: { type: Object, default: null },
  templateParams: { type: Object, required: true },
  placeholders: { type: Array, default: () => [] },
  urlButtonParams: { type: Array, default: () => [] },
  renderedPreview: { type: String, default: '' },
  needsDocument: { type: Boolean, default: false },
  document: { type: Object, default: null },
  isFetching: { type: Boolean, default: false },
  fill: { type: Boolean, default: false },
  autofocus: { type: Boolean, default: false }
})

defineEmits(['pick', 'back', 'update:param', 'update:document'])

const search = ref('')
const searchInputRef = ref(null)

watch(searchInputRef, (input) => {
  if (props.autofocus) input?.input?.$el?.focus()
})

const filteredTemplates = computed(() => {
  return props.approvedTemplates.filter((template) =>
    [template.name, template.body_content].some((text) => hasText(text, search.value))
  )
})
</script>
