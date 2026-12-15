<template>
  <div class="min-w-0">
    <!-- WhatsApp's contact info: the photo, name and number in the middle, then round actions. -->
    <div class="flex flex-col items-center px-6 pb-5 pt-7 text-center">
      <div class="relative">
        <Avatar class="size-24">
          <AvatarImage :src="contact?.avatar_url || ''" class="object-cover" />
          <AvatarFallback :name="conversationStore.currentContactName" />
        </Avatar>
        <StatusDot
          v-if="isLivechat"
          :status="contactStatus"
          size="lg"
          class="absolute bottom-1.5 right-1.5"
        />
      </div>
      <h3 class="mt-4 max-w-full text-xl font-medium leading-7 [overflow-wrap:anywhere]">
        {{ conversationStore.currentContactName }}
      </h3>
      <p
        v-if="subtitle"
        class="mt-0.5 max-w-full text-[15px] leading-5 text-muted-foreground [overflow-wrap:anywhere]"
      >
        {{ subtitle }}
      </p>
      <div class="mt-5 flex justify-center gap-3">
        <button type="button" :class="ACTION_CLASS" @click="emit('open-copilot')">
          <span :class="ACTION_CIRCLE_CLASS"><JunoIcon class="text-primary" /></span>
          {{ COPILOT_NAME }}
        </button>
        <router-link
          v-if="userStore.can('contacts:read') && conversation?.contact_id"
          :to="{ name: 'contact-detail', params: { id: conversation.contact_id } }"
          :class="ACTION_CLASS"
        >
          <span :class="ACTION_CIRCLE_CLASS"><IconPerson aria-hidden="true" /></span>
          {{ t('globals.terms.contact', 1) }}
        </router-link>
      </div>
    </div>

    <!-- The rest of what is known about them, one row each with its icon. -->
    <template v-if="hasDetails">
      <div :class="PANEL_DIVIDER_CLASS" />
      <ul class="px-2 py-2">
        <li v-if="(email && phoneNumber) || isLivechat" :class="DETAIL_ROW_CLASS">
          <IconMail :class="PANEL_ICON_CLASS" aria-hidden="true" />
          <span v-if="email" class="min-w-0 flex-1 truncate" :title="email">{{ email }}</span>
          <span v-else class="min-w-0 flex-1 text-muted-foreground">
            {{ t('conversation.sidebar.notAvailable') }}
          </span>
          <Tooltip v-if="isLivechat">
            <TooltipTrigger as-child>
              <IconVerifiedUser v-if="isVerified" class="size-4 shrink-0 text-success" />
              <IconShieldQuestion v-else class="size-4 shrink-0 text-warning-600" />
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
import IconSmartphone from '~icons/material-symbols/smartphone-outline'
import IconVerifiedUser from '~icons/material-symbols/verified-user-outline-rounded'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared-ui/components/ui/tooltip'
import WhatsAppIcon from '@main/components/icons/WhatsAppIcon.vue'
import { COPILOT_NAME } from '@main/constants/copilot'
import JunoIcon from './JunoIcon.vue'
import { PANEL_DIVIDER_CLASS, PANEL_ICON_CLASS, PANEL_ROW_CLASS } from './panelStyles'
import countries from '@shared-ui/constants/countries.js'
import { formatPhoneNumber } from '@shared-ui/utils/phone.js'
import { useConversationStore } from '@/stores/conversation'
import { useUserStore } from '@/stores/user'
import { useI18n } from 'vue-i18n'
import api from '@/api'

// WhatsApp's actions under the name: a round button over its label.
const ACTION_CLASS =
  'group/action flex w-16 flex-col items-center gap-1.5 rounded-lg text-xs leading-4 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring'
const ACTION_CIRCLE_CLASS =
  'flex size-12 items-center justify-center rounded-full border border-border bg-background transition-colors can-hover:group-hover/action:bg-[var(--chat-hover)] [&_svg]:size-6'
const DETAIL_ROW_CLASS =
  'group/detail flex min-h-12 items-center gap-4 rounded-xl px-4 py-2 text-[15px] leading-5'

const emit = defineEmits(['open-copilot'])
const conversationStore = useConversationStore()
const conversation = computed(() => conversationStore.current)
const contact = computed(() => conversation.value?.contact)
const { t } = useI18n()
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
  const code = conversation.value?.contact?.country
  if (!code) return ''
  const c = countries.find((c) => c.iso_2 === code)
  return c ? c.name : code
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
  if (!uuid) return
  try {
    loadingAppId.value = app.id
    const resp = await api.getContextLinkURL(app.id, uuid)
    window.open(resp.data.data, '_blank', 'noopener,noreferrer')
  } catch {
    return
  } finally {
    loadingAppId.value = null
  }
}
</script>
