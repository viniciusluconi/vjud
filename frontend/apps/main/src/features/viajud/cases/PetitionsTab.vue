<template>
  <ul class="space-y-3">
    <li
      v-for="version in item.versoes"
      :key="version.versao"
      class="box grid gap-3 bg-card p-4 text-sm sm:px-5 lg:grid-cols-[minmax(0,1fr)_16rem_auto] lg:items-start lg:gap-6"
    >
      <div class="min-w-0 space-y-1">
        <p class="flex flex-wrap items-center gap-2">
          <span class="ui-subheading [overflow-wrap:anywhere]">{{ nameOf(version) }}</span>
          <ToneBadge :tone="version.versao === item.versao ? 'new' : 'plain'">
            {{
              t(
                version.versao === item.versao
                  ? 'viajud.versions.current'
                  : 'viajud.versions.version',
                {
                  version: version.versao
                }
              )
            }}
          </ToneBadge>
        </p>
        <p v-if="version.providencia" class="[overflow-wrap:anywhere]">{{ version.providencia }}</p>
        <p class="text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {{ originOf(version) }}
        </p>
      </div>
      <div class="space-y-1.5 text-xs text-muted-foreground">
        <p>{{ [format.when(version.criado_em), version.usuario].filter(Boolean).join(' · ') }}</p>
        <template v-if="version.protocolo">
          <ToneBadge tone="done">
            {{ t('viajud.versions.filed', { system: version.protocolo.sistema }) }}
          </ToneBadge>
          <p>
            {{ format.when(version.protocolo.em) }}
            <template v-if="version.protocolo.recibo">
              · {{ t('viajud.versions.receipt', { receipt: version.protocolo.recibo }) }}
            </template>
          </p>
        </template>
        <p v-else-if="version.versao === item.versao && !version.sem_peca">
          {{ t('viajud.versions.notFiled') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2 lg:justify-end">
        <Button
          v-if="petitionPdf(version.arquivos)"
          size="sm"
          variant="outline"
          @click="actions.openFile(viewerFile(petitionPdf(version.arquivos)))"
        >
          <IconView aria-hidden="true" />
          PDF
        </Button>
        <Button
          v-if="petitionDocx(version.arquivos)"
          as="a"
          size="sm"
          variant="outline"
          :href="fileUrl(petitionDocx(version.arquivos).caminho)"
          :download="petitionDocx(version.arquivos).nome"
        >
          <IconDownload aria-hidden="true" />
          Word
        </Button>
        <DropdownMenu v-if="otherFiles(version).length">
          <DropdownMenuTrigger as-child>
            <Button
              size="icon-sm"
              variant="ghost"
              :aria-label="t('viajud.versions.otherFiles', { version: version.versao })"
            >
              <IconMoreVert aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem v-for="file in otherFiles(version)" :key="file.caminho" as-child>
              <a :href="fileUrl(file.caminho)" :download="file.nome">
                <IconDownload aria-hidden="true" />
                {{ fileLabelKey(file) ? t(fileLabelKey(file)) : file.rotulo || file.nome }}
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <span v-if="!version.arquivos?.length" class="text-xs text-muted-foreground">
          {{ t('viajud.versions.noFiles') }}
        </span>
      </div>
    </li>
  </ul>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import IconDownload from '~icons/material-symbols/download-outline-rounded'
import IconMoreVert from '~icons/material-symbols/more-vert-outline-rounded'
import IconView from '~icons/material-symbols/visibility-outline-rounded'
import { Button } from '@shared-ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@shared-ui/components/ui/dropdown-menu'
import { fileUrl } from '@main/api/viajud'
import ToneBadge from '../components/ToneBadge.vue'
import { useViajudActions } from '../composables/useViajudActions'
import { useViajudFormat } from '../composables/useViajudFormat'
import { fileLabelKey, petitionDocx, petitionPdf, viewerFile } from '../lib/files'

defineProps({ item: { type: Object, required: true } })
const { t } = useI18n()
const actions = useViajudActions()
const format = useViajudFormat()

const nameOf = (version) =>
  version.sem_peca
    ? t('viajud.versions.noPetition')
    : version.nome || t('viajud.versions.petition', { version: version.versao })
const originOf = (version) =>
  version.adendo
    ? t('viajud.versions.adjustment', { text: version.adendo })
    : t(version.versao === 1 ? 'viajud.versions.first' : 'viajud.versions.again')
const otherFiles = (version) =>
  (version.arquivos || []).filter((file) => !['peca_pdf', 'peca_docx'].includes(file.tipo))
</script>
