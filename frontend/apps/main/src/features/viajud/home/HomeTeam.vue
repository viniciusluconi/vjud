<template>
  <SectionCard :title="t('viajud.home.team')" flush>
    <template #actions>
      <span class="text-xs text-muted-foreground">{{ t('viajud.home.managersOnly') }}</span>
    </template>
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead class="pl-4 sm:pl-5">{{ t('globals.terms.name') }}</TableHead>
          <TableHead class="text-right">{{ t('globals.terms.today') }}</TableHead>
          <TableHead class="text-right">{{ t('viajud.home.inWeek') }}</TableHead>
          <TableHead class="pr-4 text-right sm:pr-5">{{ t('viajud.home.inMonth') }}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="person in team" :key="person.nome">
          <TableCell class="py-2.5 pl-4 font-semibold sm:pl-5">{{ person.nome }}</TableCell>
          <TableCell class="text-right tabular-nums">{{ format.count(person.hoje) }}</TableCell>
          <TableCell class="text-right tabular-nums">{{ format.count(person.semana) }}</TableCell>
          <TableCell class="pr-4 text-right tabular-nums sm:pr-5">{{
            format.count(person.mes)
          }}</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </SectionCard>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@shared-ui/components/ui/table'
import SectionCard from '../components/SectionCard.vue'
import { useViajudFormat } from '../composables/useViajudFormat'

// [{ nome, hoje, semana, mes }]
defineProps({ team: { type: Array, required: true } })
const { t } = useI18n()
const format = useViajudFormat()
</script>
