<template>
  <div class="space-y-6">
    <div v-if="loading" class="flex items-center gap-2 text-sm text-muted-foreground">
      <Spinner size="sm" />
      {{ $t('admin.inbox.whatsapp.embeddedSignup.loading') }}
    </div>

    <!-- The Meta app is not set up yet -->
    <div v-else-if="!config.configured || editingSettings" class="box p-4 space-y-4">
      <div class="space-y-1">
        <p class="font-medium">{{ $t('admin.inbox.whatsapp.embeddedSignup.setupTitle') }}</p>
        <p class="text-sm text-muted-foreground">
          {{ $t('admin.inbox.whatsapp.embeddedSignup.setupDescription') }}
        </p>
      </div>
      <template v-if="canManageSettings">
        <div class="space-y-2">
          <Label for="es-app-id">{{ $t('admin.inbox.whatsapp.embeddedSignup.appId') }}</Label>
          <Input id="es-app-id" v-model="settings.appId" autocomplete="off" />
        </div>
        <div class="space-y-2">
          <Label for="es-app-secret">{{ $t('admin.inbox.whatsapp.embeddedSignup.appSecret') }}</Label>
          <Input id="es-app-secret" v-model="settings.appSecret" type="password" autocomplete="new-password" />
        </div>
        <div class="space-y-2">
          <Label for="es-config-id">{{ $t('admin.inbox.whatsapp.embeddedSignup.configId') }}</Label>
          <Input id="es-config-id" v-model="settings.configId" autocomplete="off" />
          <p class="text-xs text-muted-foreground">
            {{ $t('admin.inbox.whatsapp.embeddedSignup.configIdHelp') }}
          </p>
        </div>
        <div class="space-y-2">
          <Label for="es-login-config-id">{{ $t('admin.inbox.whatsapp.embeddedSignup.loginConfigId') }}</Label>
          <Input id="es-login-config-id" v-model="settings.loginConfigId" autocomplete="off" />
          <p class="text-xs text-muted-foreground">
            {{ $t('admin.inbox.whatsapp.embeddedSignup.loginConfigIdHelp') }}
          </p>
        </div>
        <div class="flex flex-wrap gap-3">
          <Button type="button" :is-loading="savingSettings" :disabled="!canSaveSettings" @click="saveSettings">
            {{ $t('globals.messages.save') }}
          </Button>
          <Button v-if="config.configured" type="button" variant="outline" @click="editingSettings = false">
            {{ $t('globals.messages.cancel') }}
          </Button>
        </div>
      </template>
      <p v-else class="text-sm">{{ $t('admin.inbox.whatsapp.embeddedSignup.askAdmin') }}</p>
    </div>

    <!-- Connect -->
    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span class="text-muted-foreground">
          {{ $t('admin.inbox.whatsapp.embeddedSignup.currentApp', { id: config.app_id }) }}
        </span>
        <Button v-if="canManageSettings" type="button" variant="link" size="xs" @click="editSettings">
          {{ $t('admin.inbox.whatsapp.embeddedSignup.changeApp') }}
        </Button>
      </div>

      <div v-if="config.login_config_id" class="space-y-2">
        <Label>{{ $t('admin.inbox.whatsapp.embeddedSignup.portfolioTitle') }}</Label>
        <div class="flex flex-wrap gap-2" role="group">
          <Button
            v-for="option in ['other', 'own']"
            :key="option"
            type="button"
            :variant="portfolio === option ? 'default' : 'outline'"
            :aria-pressed="portfolio === option"
            :disabled="connecting"
            @click="portfolio = option"
          >
            {{ $t(`admin.inbox.whatsapp.embeddedSignup.portfolio.${option}`) }}
          </Button>
        </div>
        <p class="text-sm text-muted-foreground">
          {{ $t(`admin.inbox.whatsapp.embeddedSignup.portfolioHelp.${portfolio}`) }}
        </p>
      </div>

      <div class="space-y-2">
        <Label for="es-name">{{ $t('globals.terms.name') }}</Label>
        <Input
          id="es-name"
          v-model="name"
          :placeholder="$t('admin.inbox.whatsapp.embeddedSignup.namePlaceholder')"
        />
      </div>

      <div class="box p-4 space-y-4">
        <p class="text-sm">{{ $t('admin.inbox.whatsapp.embeddedSignup.businessAppDescription') }}</p>
        <ol v-if="portfolio === 'other'" class="list-decimal pl-5 space-y-1 text-sm">
          <li>{{ $t('admin.inbox.whatsapp.embeddedSignup.step1') }}</li>
          <li>{{ $t('admin.inbox.whatsapp.embeddedSignup.step2') }}</li>
          <li>{{ $t('admin.inbox.whatsapp.embeddedSignup.step3') }}</li>
          <li>{{ $t('admin.inbox.whatsapp.embeddedSignup.step4') }}</li>
        </ol>
        <SwitchField
          :title="$t('admin.inbox.whatsapp.embeddedSignup.syncContacts')"
          :checked="syncContacts"
          @update:checked="syncContacts = $event"
        />
        <SwitchField
          :title="$t('admin.inbox.whatsapp.embeddedSignup.syncHistory')"
          :description="$t('admin.inbox.whatsapp.embeddedSignup.syncHistoryDescription')"
          :checked="syncHistory"
          @update:checked="syncHistory = $event"
        />
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <Button type="button" :is-loading="connecting" :disabled="connecting" @click="connect">
          <WhatsAppIcon class="size-4 mr-2" />
          {{ $t('admin.inbox.whatsapp.embeddedSignup.connect') }}
        </Button>
        <span v-if="status" class="text-sm text-muted-foreground">{{ status }}</span>
      </div>
      <p class="text-xs text-muted-foreground">
        {{ $t('admin.inbox.whatsapp.embeddedSignup.popupHint') }}
      </p>

      <ul v-if="portfolio === 'own' && numbers.length" class="box divide-y">
        <li v-for="n in numbers" :key="n.id" class="flex flex-wrap items-center justify-between gap-3 p-4">
          <div class="min-w-0 text-sm">
            <p class="font-medium">{{ n.display_phone_number }} {{ n.verified_name }}</p>
            <p class="text-muted-foreground">{{ n.business_name }} · {{ n.waba_name }}</p>
            <p class="text-muted-foreground">
              {{ numberSituation(n) }}
            </p>
          </div>
          <Button type="button" variant="outline" :disabled="connecting || !onCloudAPI(n)" @click="connectNumber(n)">
            {{ $t('admin.inbox.whatsapp.embeddedSignup.connectNumber') }}
          </Button>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Input } from '@shared-ui/components/ui/input/index.js'
import { Label } from '@shared-ui/components/ui/label'
import { Button } from '@shared-ui/components/ui/button/index.js'
import { Spinner } from '@shared-ui/components/ui/spinner'
import SwitchField from '@shared-ui/components/SwitchField.vue'
import WhatsAppIcon from '@main/components/icons/WhatsAppIcon.vue'
import { handleHTTPError } from '@shared-ui/utils/http.js'
import { useUserStore } from '@main/stores/user'
import { useEmitter } from '@main/composables/useEmitter'
import { EMITTER_EVENTS } from '@main/constants/emitterEvents.js'
import api from '@main/api'

const emit = defineEmits(['connected'])

const FB_SDK_URL = 'https://connect.facebook.net/en_US/sdk.js'
const SESSION_EVENT = 'WA_EMBEDDED_SIGNUP'
const FINISH_EVENTS = ['FINISH', 'FINISH_ONLY_WABA', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING']
// The session event and the login callback can arrive in either order.
const SESSION_WAIT_MS = 15000

const { t } = useI18n()
const emitter = useEmitter()
const userStore = useUserStore()

const loading = ref(true)
const config = ref({ configured: false })
const settings = reactive({ appId: '', appSecret: '', configId: '', loginConfigId: '' })
const editingSettings = ref(false)
const savingSettings = ref(false)
const name = ref('')
// Whose portfolio the number is in: Meta refuses Embedded Signup for the portfolio that owns the app.
const portfolio = ref('other')
const numbers = ref([])
const syncContacts = ref(true)
const syncHistory = ref(true)
const connecting = ref(false)
const status = ref('')

let session = null
// The person's token from Meta, kept only while this screen is open.
let loginToken = ''
let sessionWaiters = []

const canManageSettings = computed(() => userStore.can('general_settings:manage'))
const canSaveSettings = computed(
  () => settings.appId.trim() && settings.configId.trim() && settings.appSecret.trim()
)

// Meta leaves the platform out when it does not know it.
const onCloudAPI = (number) => !number.platform_type || number.platform_type === 'CLOUD_API'

const numberSituation = (number) => {
  if (!onCloudAPI(number)) return t('admin.inbox.whatsapp.embeddedSignup.error.notOnCloudAPI')
  return number.is_on_biz_app
    ? t('admin.inbox.whatsapp.embeddedSignup.onBusinessApp')
    : t('admin.inbox.whatsapp.embeddedSignup.notOnBusinessApp')
}

const toastError = (description) =>
  emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { variant: 'destructive', description })

async function loadConfig () {
  loading.value = true
  try {
    const resp = await api.getWhatsAppEmbeddedSignupConfig()
    config.value = resp.data.data
    if (!config.value.configured && canManageSettings.value) await loadSettings()
  } catch (error) {
    toastError(handleHTTPError(error).message)
  } finally {
    loading.value = false
  }
}

async function loadSettings () {
  const s = (await api.getWhatsAppEmbeddedSignupSettings()).data.data
  settings.appId = s['whatsapp.embedded_signup.app_id'] || ''
  settings.appSecret = s['whatsapp.embedded_signup.app_secret'] || ''
  settings.configId = s['whatsapp.embedded_signup.config_id'] || ''
  settings.loginConfigId = s['whatsapp.embedded_signup.login_config_id'] || ''
}

async function editSettings () {
  try {
    await loadSettings()
    editingSettings.value = true
  } catch (error) {
    toastError(handleHTTPError(error).message)
  }
}

// The stored secret is of the stored app: another app needs its own.
watch(
  () => settings.appId,
  (id) => {
    if (editingSettings.value && id.trim() !== config.value.app_id) settings.appSecret = ''
  }
)

async function saveSettings () {
  savingSettings.value = true
  try {
    await api.updateWhatsAppEmbeddedSignupSettings({
      'whatsapp.embedded_signup.app_id': settings.appId.trim(),
      'whatsapp.embedded_signup.app_secret': settings.appSecret.trim(),
      'whatsapp.embedded_signup.config_id': settings.configId.trim(),
      'whatsapp.embedded_signup.login_config_id': settings.loginConfigId.trim()
    })
    editingSettings.value = false
    portfolio.value = 'other'
    numbers.value = []
    loginToken = ''
    emitter.emit(EMITTER_EVENTS.SHOW_TOAST, { description: t('globals.messages.savedSuccessfully') })
    await loadConfig()
  } catch (error) {
    toastError(handleHTTPError(error).message)
  } finally {
    savingSettings.value = false
  }
}

function initFacebookSDK () {
  window.FB.init({
    appId: config.value.app_id,
    autoLogAppEvents: true,
    xfbml: false,
    version: config.value.api_version
  })
  return window.FB
}

let sdkPromise = null
function loadFacebookSDK () {
  // Loaded earlier, maybe for another app.
  if (window.FB) return Promise.resolve(initFacebookSDK())
  if (sdkPromise) return sdkPromise
  sdkPromise = new Promise((resolve, reject) => {
    window.fbAsyncInit = () => resolve(initFacebookSDK())
    const script = document.createElement('script')
    script.src = FB_SDK_URL
    script.async = true
    script.defer = true
    script.crossOrigin = 'anonymous'
    script.onerror = () => {
      sdkPromise = null
      reject(new Error(t('admin.inbox.whatsapp.embeddedSignup.error.sdk')))
    }
    document.body.appendChild(script)
  })
  return sdkPromise
}

function onMessage (event) {
  if (typeof event.origin !== 'string' || !event.origin.endsWith('facebook.com')) return
  let data
  try {
    data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
  } catch {
    return
  }
  if (!data || data.type !== SESSION_EVENT) return
  if (FINISH_EVENTS.includes(data.event)) {
    session = {
      wabaId: data.data?.waba_id || '',
      phoneNumberId: data.data?.phone_number_id || '',
      businessApp: data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'
    }
    sessionWaiters.forEach((resolve) => resolve(session))
    sessionWaiters = []
  } else if (data.event === 'CANCEL') {
    status.value = t('admin.inbox.whatsapp.embeddedSignup.cancelled')
  } else if (data.event === 'ERROR') {
    toastError(data.data?.error_message || t('globals.messages.somethingWentWrong'))
  }
}

function waitForSession () {
  if (session) return Promise.resolve(session)
  return new Promise((resolve) => {
    sessionWaiters.push(resolve)
    setTimeout(() => resolve(session), SESSION_WAIT_MS)
  })
}

const connect = () => (portfolio.value === 'own' ? listNumbers() : connectOther())

// Opens Meta's login window. Resolves to the field asked of its answer, or to nothing when the person gives up.
async function login (options, field) {
  const FB = await loadFacebookSDK()
  const value = await new Promise((resolve) => {
    FB.login((response) => resolve(response?.authResponse?.[field]), options)
  })
  if (!value) status.value = t('admin.inbox.whatsapp.embeddedSignup.cancelled')
  return value
}

async function createInbox (request, source) {
  const resp = await request({
    ...source,
    name: name.value.trim(),
    sync_contacts: syncContacts.value,
    sync_history: syncHistory.value
  })
  status.value = ''
  emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
    description: t('admin.inbox.whatsapp.embeddedSignup.connected')
  })
  emit('connected', resp.data.data)
}

async function listNumbers () {
  connecting.value = true
  status.value = ''
  numbers.value = []
  try {
    loginToken = await login({ config_id: config.value.login_config_id }, 'accessToken')
    if (!loginToken) return
    status.value = t('admin.inbox.whatsapp.embeddedSignup.loading')
    numbers.value = (await api.getWhatsAppPortfolioNumbers({ access_token: loginToken })).data.data
    status.value = numbers.value.length ? '' : t('admin.inbox.whatsapp.embeddedSignup.noNumbers')
  } catch (error) {
    status.value = ''
    toastError(handleHTTPError(error).message)
  } finally {
    connecting.value = false
  }
}

async function connectNumber (number) {
  connecting.value = true
  status.value = t('admin.inbox.whatsapp.embeddedSignup.finishing')
  try {
    await createInbox(api.connectWhatsAppPortfolioNumber, {
      access_token: loginToken,
      phone_number_id: number.id
    })
  } catch (error) {
    status.value = ''
    toastError(handleHTTPError(error).message)
  } finally {
    connecting.value = false
  }
}

async function connectOther () {
  connecting.value = true
  status.value = ''
  session = null
  try {
    const code = await login(
      {
        config_id: config.value.config_id,
        response_type: 'code',
        override_default_response_type: true,
        extras: {
          setup: {},
          featureType: 'whatsapp_business_app_onboarding',
          sessionInfoVersion: '3'
        }
      },
      'code'
    )
    if (!code) return
    status.value = t('admin.inbox.whatsapp.embeddedSignup.finishing')
    const info = await waitForSession()
    if (!info?.wabaId) {
      toastError(t('admin.inbox.whatsapp.embeddedSignup.error.noAccount'))
      status.value = ''
      return
    }
    await createInbox(api.connectWhatsAppEmbeddedSignup, {
      code,
      waba_id: info.wabaId,
      phone_number_id: info.phoneNumberId,
      business_app: info.businessApp
    })
  } catch (error) {
    status.value = ''
    toastError(handleHTTPError(error).message)
  } finally {
    connecting.value = false
  }
}

onMounted(() => {
  window.addEventListener('message', onMessage)
  loadConfig()
})

onBeforeUnmount(() => {
  window.removeEventListener('message', onMessage)
})
</script>
