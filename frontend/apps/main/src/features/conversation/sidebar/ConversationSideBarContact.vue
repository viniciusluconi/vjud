<template>
  <div class="min-w-0">
    <!-- WhatsApp's contact info: the photo, name and number in the middle, then round actions. -->
    <div class="flex flex-col items-center p-5 text-center">
      <div class="relative">
        <Avatar class="size-[120px]">
          <AvatarImage :src="contact?.avatar_url || ''" class="object-cover" />
          <AvatarFallback :name="conversationStore.currentContactName" />
        </Avatar>
        <StatusDot
          v-if="isLivechat"
          :status="contactStatus"
          size="lg"
          class="absolute bottom-2 right-2"
        />
      </div>
      <h3 class="mt-2.5 max-w-full text-2xl font-normal leading-8 [overflow-wrap:anywhere]">
        {{ conversationStore.currentContactName }}
      </h3>
      <p
        v-if="subtitle"
        class="mt-2.5 max-w-full text-base leading-6 text-muted-foreground [overflow-wrap:anywhere]"
      >
        {{ subtitle }}
      </p>
      <div class="mt-2 flex justify-center">
        <button type="button" :class="PANEL_ACTION_CLASS" @click="emit('open-copilot')">
          <span :class="PANEL_ACTION_PILL_CLASS"><JunoIcon class="text-brand" /></span>
          {{ COPILOT_NAME }}
        </button>
        <router-link
          v-if="userStore.can('contacts:read') && conversation?.contact_id"
          :to="{ name: 'contact-detail', params: { id: conversation.contact_id } }"
          :class="PANEL_ACTION_CLASS"
        >
          <span :class="PANEL_ACTION_PILL_CLASS"><IconPerson aria-hidden="true" /></span>
          {{ t('globals.terms.contact', 1) }}
        </router-link>
      </div>
    </div>

    <!-- The rest of what is known about them, one row each with its icon. -->
    <template v-if="hasDetails">
      <div :class="PANEL_DIVIDER_CLASS" />
      <ul class="px-2.5 py-2">
        <li v-if="(email && phoneNumber) || isLivechat" :class="DETAIL_ROW_CLASS">
          <IconMail :class="PANEL_ICON_CLASS" aria-hidden="true" />
          <span v-if="email" class="min-w-0 flex-1 truncate" :title="email">{{ email }}</span>
          <span v-else class="min-w-0 flex-1 text-muted-foreground">
            {{ t('conversation.sidebar.notAvailable') }}
          </span>
          <Tooltip v-if="isLivechat">
            <TooltipTrigger as-child>
              <IconVerifiedUser v-if="isVerified" class="size-4 shrink-0 text-success" />
              <IconShieldQuestion v-else class="size-4 shrink-0 text-warning" />
            </TooltipTrigger>
            <TooltipContent>
              {{ isVerified ? t('contact.identityVerified') : t('contact.identityNotVerified') }}
            </TooltipContent>
          </Tooltip>
          <CopyButton
            v-if="email"
            :text="email"
            class="shrink-0 can-hover:opacity-0 can-hover:group-hover/detail:opacity-100 focus-visible:opacity-100"
          />
        </li>
        <li v-if="contact?.external_user_id" :class="DETAIL_ROW_CLASS">
          <IconIdCard :class="PANEL_ICON_CLASS" aria-hidden="true" />
          <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">{{ contact.external_user_id }}</span>
        </li>
        <li
          v-for="identity in otherIdentities"
          :key="identity.channel + identity.identifier"
          :class="DETAIL_ROW_CLASS"
        >
          <WhatsAppIcon v-if="identity.channel === 'whatsapp'" :class="PANEL_ICON_CLASS" />
          <IconIdCard v-else :class="PANEL_ICON_CLASS" aria-hidden="true" />
          <span class="min-w-0 flex-1 break-all">
            {{ identity.channel === 'whatsapp' ? '+' + identity.identifier : identity.identifier }}
          </span>
        </li>

        <!-- Livechat visitor info -->
        <template v-if="isLivechat">
          <li v-if="contact?.country" :class="DETAIL_ROW_CLASS">
            <IconLanguage :class="PANEL_ICON_CLASS" aria-hidden="true" />
            <span class="min-w-0 flex-1">{{ countryName }}</span>
          </li>
          <li v-if="conversation?.meta?.ip" :class="DETAIL_ROW_CLASS">
            <IconDesktopWindows :class="PANEL_ICON_CLASS" aria-hidden="true" />
            <span class="min-w-0 flex-1 break-all">{{ conversation.meta.ip }}</span>
          </li>
          <li v-if="conversation?.meta?.user_agent" :class="DETAIL_ROW_CLASS">
            <IconSmartphone :class="PANEL_ICON_CLASS" aria-hidden="true" />
            <span class="min-w-0 flex-1 break-all">{{ parsedUA }}</span>
          </li>
        </template>

        <!-- Context Links -->
        <li v-for="app in contextLinks" :key="app.id">
          <button
            type="button"
            :class="PANEL_ROW_CLASS"
            :aria-busy="loadingAppId === app.id"
            @click="openContextLink(app)"
          >
            <IconOpenInNew :class="PANEL_ICON_CLASS" aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate" :class="{ 'text-muted-foreground': loadingAppId === app.id }">
              {{ app.name }}
            </span>
          </button>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, onMounted } from 'vue'
import { Avatar, AvatarFallback, AvatarImage } from '@shared-ui/components/ui/avatar'
import StatusDot from '@shared-ui/components/StatusDot.vue'
import CopyButton from '@/components/button/CopyButton.vue'
import IconDesktopWindows from '~icons/material-symbols/desktop-windows-outline-rounded'
import IconIdCard from '~icons/material-symbols/id-card-outline-rounded'
import IconLanguage from '~icons/material-symbols/language-outline-rounded'
import IconMail from '~icons/material-symbols/mail-outline-rounded'
import IconOpenInNew from '~icons/material-symbols/open-in-new-outline-rounded'
import IconPerson from '~icons/material-symbols/person-outline-rounded'
import IconShieldQuestion from '~icons/material-symbols/shield-question-outline-rounded'
import IconSmartphone from '~icons/material-symbols/mobile-outline-rounded'
import IconVerifiedUser from '~icons/material-symbols/verified-user-outline-rounded'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import WhatsAppIcon from '@main/components/icons/WhatsAppIcon.vue'
import { COPILOT_NAME } from '@main/constants/copilot'
import JunoIcon from './JunoIcon.vue'
import {
  PANEL_ACTION_CLASS,
  PANEL_ACTION_PILL_CLASS,
  PANEL_DIVIDER_CLASS,
  PANEL_ICON_CLASS,
  PANEL_ROW_CLASS
} from './panelStyles'
import { useCountries } from '@shared-ui/composables/useCountries'
import { formatPhoneNumber } from '@shared-ui/utils/phone.js'
import { useErrorToast } from '@main/composables/useErrorToast'
import { useConversationStore } from '@/stores/conversation'
import { useUserStore } from '@/stores/user'
import { useI18n } from 'vue-i18n'
import api from '@/api'

const DETAIL_ROW_CLASS =
  'group/detail flex min-h-[58px] items-center gap-[22px] rounded-lg py-2 pl-7 pr-5 text-base leading-6'

const emit = defineEmits(['open-copilot'])
const conversationStore = useConversationStore()
const conversation = computed(() => conversationStore.current)
const contact = computed(() => conversation.value?.contact)
const { t } = useI18n()
const countries = useCountries()
const showError = useErrorToast()
const userStore = useUserStore()

const email = computed(() => contact.value?.email || '')

const phoneNumber = computed(() =>
  formatPhoneNumber(contact.value?.phone_number || '', contact.value?.phone_number_country_code)
)

// Under the name WhatsApp shows the number; without one, the email.
const subtitle = computed(() => phoneNumber.value || email.value)

// A WhatsApp identity that is the same number as the one under the name is not repeated.
const digits = (value) => String(value || '').replace(/\D/g, '')
const otherIdentities = computed(() =>
  (contact.value?.channel_identities || []).filter(
    (identity) =>
      !(identity.channel === 'whatsapp' && phoneNumber.value && digits(identity.identifier) === digits(phoneNumber.value))
  )
)

const countryName = computed(() => {
  const code = conversation.value?.contact?.country || ''
  return countries.value.find((country) => country.value === code)?.label || code
})

const isLivechat = computed(() => conversation.value?.inbox_channel === 'livechat')
const contactStatus = computed(() => conversation.value?.contact?.availability_status)
const isVerified = computed(
  () => isLivechat.value && conversation.value?.contact?.type !== 'visitor'
)

const parsedUA = computed(() => {
  const ua = conversation.value?.meta?.user_agent
  if (!ua) return ''
  const browser = ua.match(/(Chrome|Firefox|Safari|Edge|Opera|MSIE|Trident)[/\s](\d+)/i)
  const os = ua.match(/(Windows|Mac OS X|Linux|Android|iOS|iPhone|iPad)[\s/]?([0-9._]*)/i)
  const parts = []
  if (browser) parts.push(browser[1] + ' ' + browser[2])
  if (os) parts.push(os[1].replace('_', ' '))
  return parts.length > 0 ? parts.join(' / ') : ua.substring(0, 60)
})

const contextLinks = ref([])
const loadingAppId = ref(null)

const hasDetails = computed(
  () =>
    (!!email.value && !!phoneNumber.value) ||
    isLivechat.value ||
    !!contact.value?.external_user_id ||
    otherIdentities.value.length > 0 ||
    contextLinks.value.length > 0
)

onMounted(async () => {
  try {
    const resp = await api.getActiveContextLinks()
    contextLinks.value = resp.data.data || []
  } catch {
    return
  }
})

const openContextLink = async (app) => {
  const uuid = conversation.value?.uuid
  if (!uuid || loadingAppId.value) return
  loadingAppId.value = app.id
  // Opened by the click itself: browsers block a window that opens after waiting for the server.
  const page = window.open('', '_blank')
  if (page) page.opener = null
  try {
    const { data } = await api.getContextLinkURL(app.id, uuid)
    if (page) page.location.replace(data.data)
    else window.open(data.data, '_blank', 'noopener,noreferrer')
  } catch (error) {
    page?.close()
    showError(error)
  } finally {
    loadingAppId.value = null
  }
}
</script>
