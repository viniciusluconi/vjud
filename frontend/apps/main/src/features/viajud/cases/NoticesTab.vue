<template>
  <CaseColumns>
    <SectionCard :title="t('viajud.nav.notices')">
      <ul v-if="item.intimacoes?.length" class="divide-y divide-border/60">
        <li
          v-for="(notice, index) in item.intimacoes"
          :key="index"
          class="py-3.5 first:pt-1 last:pb-0"
        >
          <NoticeDetails :notice="notice" :item="item">
            <NoticeWaiver
              v-if="
                isProjudi(item.sistema) && item.intimacoes.length > 1 && item.renuncia_atos?.[index]
              "
              :item="item"
              :act="item.renuncia_atos[index]"
            />
          </NoticeDetails>
        </li>
      </ul>
      <p v-else class="text-sm text-muted-foreground">{{ t('viajud.notices.noData') }}</p>
    </SectionCard>

    <template v-if="hasHistory" #side>
      <FilingHistory v-if="item.protocolos?.length" :item="item" />
      <WaiverHistory v-if="isProjudi(item.sistema) && item.renuncias?.length" :item="item" />
    </template>
  </CaseColumns>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import NoticeDetails from '../components/NoticeDetails.vue'
import SectionCard from '../components/SectionCard.vue'
import { isProjudi } from '../lib/cases'
import CaseColumns from './CaseColumns.vue'
import FilingHistory from './FilingHistory.vue'
import NoticeWaiver from './NoticeWaiver.vue'
import WaiverHistory from './WaiverHistory.vue'

const props = defineProps({ item: { type: Object, required: true } })
const { t } = useI18n()
const hasHistory = computed(
  () =>
    props.item.protocolos?.length || (isProjudi(props.item.sistema) && props.item.renuncias?.length)
)
</script>
