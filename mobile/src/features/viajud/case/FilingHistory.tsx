import { View } from 'react-native'

import type { CaseDetail, FilingRecord } from '@/api/types/viajud'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { isEproc } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Card, NoteBox } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { ToneBadge } from '../components/badges'
import { TextList } from '../components/case'
import { when } from '../format'
import { remarkOf } from './page'
import { Records } from './Records'
import { SettleActions } from './SettleActions'
import { Paragraph, Strong } from './text'

/** FilingHistory is what was sent to the court, the newest first. On eproc the waivers come here too. */
export function FilingHistory({ item, records }: { item: CaseDetail; records: FilingRecord[] }) {
  return (
    <Card title={t(isEproc(item.sistema) ? 'viajud.history.eproc' : 'viajud.history.projudi')}>
      <Records gap={space(3)}>
        {records.map((record) => (
          <Filing key={record.id} item={item} record={record} />
        ))}
      </Records>
    </Card>
  )
}

function Filing({ item, record }: { item: CaseDetail; record: FilingRecord }) {
  const today = useToday()
  const styles = useStyles()
  const eproc = isEproc(item.sistema)
  const unsettled = !record.recibo && (record.estado === 'incerto' || record.estado === 'falhou')
  const remark = remarkOf(record)
  return (
    <View style={styles.record}>
      {unsettled ? (
        <NoteBox tone={record.estado === 'incerto' ? 'warning' : 'error'}>
          <Paragraph>
            {record.mensagem}
            {record.ciencia ? (
              <Strong>
                {' '}
                {t(eproc ? 'viajud.history.openedEproc' : 'viajud.history.openedProjudi')}
              </Strong>
            ) : null}
          </Paragraph>
        </NoteBox>
      ) : (
        <Text weight="medium" selectable>
          {titleOf(record, eproc)}
        </Text>
      )}
      {remark ? <Text selectable>{remark}</Text> : null}
      {record.urgente ? <ToneBadge tone="attention" label={t('viajud.history.urgent')} /> : null}
      <Text size="xs" color="mutedForeground">
        {[
          eproc && record.evento,
          when(record.atualizado_em, today),
          t('viajud.case.version', { version: record.versao }),
          record.usuario
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {eproc ? (
        <>
          <Text size="xs">{deadlinesOf(record)}</Text>
          {record.renuncia ? null : <TextList items={record.documentos?.map(({ nome }) => nome)} />}
        </>
      ) : null}
      <SettleActions item={item} record={record} />
    </View>
  )
}

/** titleOf is what a record says: the receipt of what went, or the robot's own words. */
export function titleOf(
  record: Pick<FilingRecord, 'recibo' | 'mensagem'> & { renuncia?: boolean },
  eproc: boolean
) {
  const { recibo: receipt } = record
  if (!receipt) return record.mensagem
  if (!eproc) return t('viajud.message.receipt', { receipt })
  return t(record.renuncia ? 'viajud.history.eprocWaived' : 'viajud.message.filedEproc', {
    receipt
  })
}

function deadlinesOf(record: FilingRecord) {
  const events = (record.prazos ?? []).map(({ seq }) => t('viajud.history.event', { number: seq }))
  const waived = record.renuncia && record.recibo
  return t(waived ? 'viajud.history.waivedDeadlines' : 'viajud.history.deadlines', {
    list: events.length ? events.join(', ') : t('viajud.history.noDeadline')
  })
}

const useStyles = createStyles(() => ({ record: { gap: space(2) } }))
