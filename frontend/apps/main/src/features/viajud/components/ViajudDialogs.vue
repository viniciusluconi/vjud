<template>
  <ProjudiFilingDialog
    v-if="dialogs.filing && !dialogs.filing.eproc"
    :ids="dialogs.filing.ids"
    @close="dialogs.filing = null"
  />
  <EprocFilingDialog
    v-if="dialogs.filing?.eproc"
    :ids="dialogs.filing.ids"
    @close="dialogs.filing = null"
  />
  <ProjudiWaiverDialog
    v-if="dialogs.waiver && !dialogs.waiver.eproc"
    :case-id="dialogs.waiver.id"
    :notice-key="dialogs.waiver.chave"
    @close="dialogs.waiver = null"
  />
  <EprocWaiverDialog
    v-if="dialogs.waiver?.eproc"
    :case-id="dialogs.waiver.id"
    @close="dialogs.waiver = null"
  />
  <!-- After the filing dialogs, so a PDF opened from one of them covers it. -->
  <FileViewerDialog v-model="dialogs.file" />
  <ConfirmDialog v-model="dialogs.confirm" />
</template>

<script setup>
import { defineAsyncComponent } from 'vue'
import { useViajudActions } from '../composables/useViajudActions'
import ConfirmDialog from './ConfirmDialog.vue'
import FileViewerDialog from './FileViewerDialog.vue'

const ProjudiFilingDialog = defineAsyncComponent(() => import('../filing/ProjudiFilingDialog.vue'))
const EprocFilingDialog = defineAsyncComponent(() => import('../filing/EprocFilingDialog.vue'))
const ProjudiWaiverDialog = defineAsyncComponent(() => import('../filing/ProjudiWaiverDialog.vue'))
const EprocWaiverDialog = defineAsyncComponent(() => import('../filing/EprocWaiverDialog.vue'))

const { dialogs } = useViajudActions()
</script>
