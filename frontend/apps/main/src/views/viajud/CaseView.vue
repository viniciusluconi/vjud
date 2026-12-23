<template>
  <ViajudPage
    :title="item?.numero || t('viajud.case.title')"
    back
    :back-label="backLabel"
    @back="goBack"
  >
    <template v-if="item" #title>
      <Button
        variant="ghost"
        size="icon-sm"
        class="shrink-0 text-muted-foreground"
        :aria-label="t('viajud.case.copyNumber')"
        :title="t('viajud.case.copyNumber')"
        @click="copyNumber"
      >
        <IconCopy aria-hidden="true" />
      </Button>
    </template>

    <Spinner v-if="!item && !error" />
    <NoteBox v-if="error" tone="error" class="mb-4">
      <p>{{ error }}</p>
      <Button size="sm" variant="outline" @click="load">{{ t('viajud.action.tryAgain') }}</Button>
    </NoteBox>

    <div v-if="item" class="mx-auto w-full max-w-[1400px] space-y-4">
      <CaseHeader :item="item" />
      <CaseAlerts :item="item" />

      <Tabs :model-value="active" class="space-y-4" @update:model-value="changeTab">
        <div ref="tabBar" class="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
          <TabsList :aria-label="t('viajud.case.sections')">
            <TabsTrigger
              v-for="name in available"
              :key="name"
              :value="name"
              class="gap-1.5"
              @click="expandPetition(name)"
            >
              {{ t(`viajud.case.tab.${name}`) }}
              <span v-if="counts[name]" class="tabular-nums text-muted-foreground">{{
                counts[name]
              }}</span>
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent v-if="available.includes('analise')" value="analise">
          <AnalysisTab :item="item" />
        </TabsContent>
        <!-- Kept once opened, so the petition is not read again on every visit to the tab. -->
        <TabsContent
          v-if="petitionSeen"
          value="peca"
          force-mount
          class="data-[state=inactive]:hidden"
        >
          <PetitionTab v-model:expanded="petitionExpanded" :item="item" />
        </TabsContent>
        <TabsContent v-if="available.includes('peticoes')" value="peticoes">
          <PetitionsTab :item="item" />
        </TabsContent>
        <TabsContent value="intimacoes"><NoticesTab :item="item" /></TabsContent>
        <TabsContent v-if="available.includes('autos')" value="autos"
          ><FilesTab :item="item"
        /></TabsContent>
      </Tabs>
    </div>
  </ViajudPage>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconCopy from '~icons/material-symbols/content-copy-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import { Spinner } from '@shared-ui/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared-ui/components/ui/tabs'
import api from '@main/api/viajud'
import NoteBox from '@main/features/viajud/components/NoteBox.vue'
import ViajudPage from '@main/features/viajud/components/ViajudPage.vue'
import AnalysisTab from '@main/features/viajud/cases/AnalysisTab.vue'
import CaseAlerts from '@main/features/viajud/cases/CaseAlerts.vue'
import CaseHeader from '@main/features/viajud/cases/CaseHeader.vue'
import FilesTab from '@main/features/viajud/cases/FilesTab.vue'
import NoticesTab from '@main/features/viajud/cases/NoticesTab.vue'
import PetitionTab from '@main/features/viajud/cases/PetitionTab.vue'
import PetitionsTab from '@main/features/viajud/cases/PetitionsTab.vue'
import { useViajudEvents } from '@main/features/viajud/composables/useViajudEvents'
import { errorMessage, useViajudToast } from '@main/features/viajud/composables/useViajudToast'
import { hasPetition } from '@main/features/viajud/lib/cases'
import { copyText } from '@main/features/viajud/lib/clipboard'
import { petitionPdf } from '@main/features/viajud/lib/files'

const TABS = ['analise', 'peca', 'peticoes', 'intimacoes', 'autos']

const props = defineProps({
  id: { type: String, required: true },
  tab: { type: String, default: '' }
})

const { t } = useI18n()
const router = useRouter()
const toast = useViajudToast()

const item = ref(null)
const error = ref('')
const chosen = ref('')
const petitionSeen = ref(false)
let request = 0

const available = computed(() => {
  const present = {
    analise: Object.keys(item.value?.resultado || {}).length > 0,
    peca: true,
    peticoes: item.value?.versoes?.length > 0,
    intimacoes: true,
    autos: Boolean(item.value?.coleta)
  }
  return TABS.filter((name) => present[name])
})
const counts = computed(() => ({
  intimacoes: item.value.intimacoes?.length,
  autos: item.value.coleta?.documentos?.length,
  peticoes: (item.value.versoes || []).filter(hasPetition).length
}))

// Where the case opens: an uncertain result first, then a ready petition, then the analysis.
const firstTab = (loaded) => {
  if (loaded.tem_protocolo_incerto || loaded.tem_renuncia_incerta) return 'intimacoes'
  if (loaded.status === 'concluido' && petitionPdf(loaded.arquivos)) return 'peca'
  return available.value.includes('analise') ? 'analise' : 'intimacoes'
}
const active = computed(() =>
  available.value.includes(chosen.value)
    ? chosen.value
    : available.value.includes('analise')
      ? 'analise'
      : 'intimacoes'
)
// The petition covers the window whenever its tab is opened, also by a click on the tab already open, until
// the agent folds it back into the page.
const petitionExpanded = ref(false)
const expandPetition = (name) => (petitionExpanded.value = name === 'peca')
watch([active, () => props.id], ([name]) => expandPetition(name), { immediate: true })

const tabBar = ref(null)
watch(
  [active, tabBar],
  async ([name]) => {
    if (name === 'peca') petitionSeen.value = true
    // On a phone the open tab may be out of the bar's view.
    await nextTick()
    tabBar.value
      ?.querySelector('[role=tab][data-state=active]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' })
  },
  { immediate: true }
)

const load = async () => {
  const mine = ++request
  try {
    const { data } = await api.getCase(props.id)
    if (mine !== request) return
    const first = !item.value
    item.value = data.data
    error.value = ''
    if (first && !available.value.includes(chosen.value)) chosen.value = firstTab(data.data)
    if (first) document.title = `${data.data.numero} - ${document.title.split(' - ').pop()}`
  } catch (failure) {
    if (mine === request) error.value = errorMessage(failure)
  }
}

watch(
  () => props.id,
  () => {
    item.value = null
    petitionSeen.value = false
    chosen.value = props.tab
    load()
  },
  { immediate: true }
)
watch(
  () => props.tab,
  (name) => name && (chosen.value = name)
)

const changeTab = (name) => {
  chosen.value = name
  router.replace({ name: 'viajud-case', params: { id: props.id, tab: name } })
}

useViajudEvents(({ cases, all }) => {
  if (all || cases.has(Number(props.id))) load()
})

// Back to the list the agent came from, as it was; opened from a link, to the list of its court.
const previous = String(window.history.state?.back || '')
const fromCases =
  previous.startsWith('/viajud/processos') && !/^\/viajud\/processos\/\d/.test(previous)
const fromApp = previous.startsWith('/viajud/') && !/^\/viajud\/processos\/\d/.test(previous)
const backLabel = computed(() =>
  fromApp && !fromCases
    ? t('globals.messages.back')
    : t(fromCases ? 'viajud.case.backToCases' : 'viajud.case.backToNotices')
)
const goBack = () => {
  if (fromApp) router.push(previous)
  else router.push({ name: 'viajud-notices', params: { system: item.value?.sistema || '' } })
}

const copyNumber = async () => {
  if (await copyText(item.value.numero)) toast.success(t('viajud.toast.numberCopied'))
  else toast.error(t('viajud.toast.copyFailed'))
}
</script>
