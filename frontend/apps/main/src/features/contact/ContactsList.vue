<template>
  <div class="min-h-full flex flex-col">
    <!-- Main Content Area -->
    <div class="pb-4">
      <div class="mb-4 flex w-full flex-wrap items-center gap-3">
        <!-- Search Input -->
        <SearchInput
          class="min-w-0 flex-1 max-sm:basis-full sm:max-w-sm"
          v-model="searchTerm"
          :placeholder="$t('globals.messages.searchByNameEmailOrPhone')"
          :clear-label="$t('globals.messages.clearSearch')"
          @update:model-value="fetchContactsDebounced"
        />

        <!-- Order By Popover -->
        <Popover>
          <PopoverTrigger as-child>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              :aria-label="$t('globals.messages.sortBy')"
            >
              <IconSort aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent class="w-[200px] p-4 flex flex-col gap-4">
            <!-- order by field -->
            <Select v-model="orderByField" @update:model-value="fetchContacts">
              <SelectTrigger class="w-full">
                <SelectValue :placeholder="orderByField" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem :value="'users.created_at'">{{
                  $t('globals.terms.createdAt')
                }}</SelectItem>
                <SelectItem :value="'users.email'">{{ $t('globals.terms.email') }}</SelectItem>
              </SelectContent>
            </Select>

            <!-- order by direction -->
            <Select v-model="orderByDirection" @update:model-value="fetchContacts">
              <SelectTrigger class="w-full">
                <SelectValue :placeholder="orderByDirection" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem :value="'asc'">{{ $t('globals.terms.ascending') }}</SelectItem>
                <SelectItem :value="'desc'">{{ $t('globals.terms.descending') }}</SelectItem>
              </SelectContent>
            </Select>
          </PopoverContent>
        </Popover>

        <Button
          v-if="userStore.can('contacts:write')"
          type="button"
          class="ml-auto"
          @click="showCreateDialog = true"
        >
          {{ $t('contact.new') }}
        </Button>
      </div>

      <div v-if="loading" class="w-full" aria-hidden="true">
        <div v-for="i in perPage" :key="i" class="flex h-[72px] items-center gap-[15px] px-[13px]">
          <Skeleton class="size-12 shrink-0 rounded-full" />
          <div class="space-y-2">
            <Skeleton class="h-3 w-[160px]" />
            <Skeleton class="h-3 w-[140px]" />
          </div>
        </div>
      </div>

      <!-- WhatsApp Web's contact rows. -->
      <ul v-else-if="contacts.length" class="w-full">
        <li v-for="contact in contacts" :key="contact.id">
          <router-link
            :to="{ name: 'contact-detail', params: { id: contact.id } }"
            class="flex min-h-[72px] items-center gap-[15px] rounded-lg px-[13px] py-2 outline-none transition-colors can-hover:hover:bg-[var(--chat-hover)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <Avatar class="size-12">
              <AvatarImage :src="contact.avatar_url || ''" alt="" />
              <AvatarFallback :name="nameOf(contact)" />
            </Avatar>
            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-2">
                <span class="truncate text-base leading-[21px]">{{ nameOf(contact) }}</span>
                <Badge v-if="contact.type === 'visitor'" variant="secondary" class="shrink-0 px-2 py-0 text-xs">
                  {{ $t('contact.type.visitor') }}
                </Badge>
              </span>
              <span v-if="lineOf(contact)" class="block truncate text-sm leading-5 text-muted-foreground">
                {{ lineOf(contact) }}
              </span>
            </span>
          </router-link>
        </li>
      </ul>
      <p v-else class="w-full py-16 text-center text-sm text-muted-foreground">{{ $t('contact.noContactsFound') }}</p>
    </div>

    <PaginationBar
      v-model:page="page"
      v-model:per-page="perPage"
      class="sticky bottom-0 mt-auto"
      :total-pages="totalPages"
    />
  </div>

  <CreateContactDialog v-model:open="showCreateDialog" @created="onContactCreated" />
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Skeleton } from '@shared-ui/components/ui/skeleton'
import { Avatar, AvatarImage, AvatarFallback } from '@shared-ui/components/ui/avatar'
import { Badge } from '@shared-ui/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@shared-ui/components/ui/select'
import SearchInput from '@shared-ui/components/SearchInput.vue'
import { Button } from '@shared-ui/components/ui/button'
import IconSort from '~icons/material-symbols/sort-outline-rounded'
import { Popover, PopoverContent, PopoverTrigger } from '@shared-ui/components/ui/popover'
import { useDebounceFn } from '@vueuse/core'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import { useEmitter } from '@main/composables/useEmitter'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { formatPhoneNumber, phoneSearchTerms } from '@shared-ui/utils/phone.js'
import PaginationBar from '@main/components/pagination/PaginationBar.vue'
import CreateContactDialog from './CreateContactDialog.vue'
import { useUserStore } from '@main/stores/user'
import api from '@main/api'

const contacts = ref([])
const loading = ref(false)
const page = ref(1)
const perPage = ref(15)
const totalPages = ref(0)
const searchTerm = ref('')
const orderByField = ref('users.created_at')
const orderByDirection = ref('desc')
const total = ref(0)
const showCreateDialog = ref(false)
const emitter = useEmitter()
const router = useRouter()
const userStore = useUserStore()
let fetchRequestId = 0

const nameOf = (contact) => `${contact.first_name || ''} ${contact.last_name || ''}`.trim()
// Under the name WhatsApp shows the number; without one, the e-mail or the code the customer's own system uses.
const lineOf = (contact) =>
  formatPhoneNumber(contact.phone_number || '', contact.phone_number_country_code) ||
  contact.email ||
  contact.external_user_id

const fetchContactsDebounced = useDebounceFn(() => {
  if (page.value === 1) {
    fetchContacts()
  } else {
    page.value = 1
  }
}, 300)

const fetchContacts = async () => {
  const requestId = ++fetchRequestId
  loading.value = true
  let filterJSON = ''
  const term = searchTerm.value.trim()
  if (term.length >= 3) {
    const phones = phoneSearchTerms(term).filter((phone) => phone !== term)
    filterJSON = JSON.stringify({
      logic: 'OR',
      rules: [
        ...['email', 'phone_number', 'full_name'].map((field) => [field, term]),
        ...phones.map((phone) => ['phone_number', phone])
      ].map(([field, value]) => ({ model: 'users', field, operator: 'ilike', value }))
    })
  }
  try {
    const response = await api.getContacts({
      page: page.value,
      page_size: perPage.value,
      filters: filterJSON,
      order: orderByDirection.value,
      order_by: orderByField.value
    })
    if (requestId !== fetchRequestId) return
    contacts.value = response.data.data.results
    totalPages.value = response.data.data.total_pages
    total.value = response.data.data.total
  } catch (error) {
    if (requestId !== fetchRequestId) return
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
      variant: 'destructive',
      description: handleHTTPError(error).message
    })
  } finally {
    if (requestId === fetchRequestId) loading.value = false
  }
}

const onContactCreated = (contact) => {
  router.push({ name: 'contact-detail', params: { id: contact.id } })
}

watch([page, perPage], fetchContacts)

onMounted(() => {
  fetchContacts()
})
</script>
