import { View } from 'react-native'

import type { CaseDetail, WaiverRecord } from '@/api/types/viajud'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { createStyles, space } from '@/theme'
import { Card, NoteBox } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { when } from '../format'
import { Records } from './Records'
import { SettleActions } from './SettleActions'
import { Paragraph } from './text'

/** WaiverHistory is the deadlines waived on Projudi, one record for each notice. */
export function WaiverHistory({ item }: { item: CaseDetail }) {
  return (
    <Card title={t('viajud.history.waivers')}>
      <Records gap={space(3)}>
        {item.renuncias.map((record) => (
          <Waiver key={record.id} item={item} record={record} />
        ))}
      </Records>
    </Card>
  )
}

function Waiver({ item, record }: { item: CaseDetail; record: WaiverRecord }) {
  const today = useToday()
  const styles = useStyles()
  const { ato: notice, estado: state, mensagem: message, recibo: receipt } = record
  const from = [notice?.data_envio, notice?.linhas?.[0] || notice?.parte_juizo]
  return (
    <View style={styles.record}>
      <Text weight="medium">{notice?.evento || t('viajud.notice.noDescription')}</Text>
      <Text size="xs" color="mutedForeground">
        {from.filter(Boolean).join(' · ')}
      </Text>
      {state === 'incerto' || state === 'falhou' ? (
        <NoteBox tone={state === 'incerto' ? 'warning' : 'error'}>
          <Paragraph>{message}</Paragraph>
        </NoteBox>
      ) : message ? (
        <Text>{message}</Text>
      ) : null}
      {receipt ? (
        <Text weight="medium" selectable>
          {t('viajud.message.receipt', { receipt })}
        </Text>
      ) : null}
      <Text size="xs" color="mutedForeground">
        {[when(record.atualizado_em, today), record.usuario].filter(Boolean).join(' · ')}
      </Text>
      <SettleActions waiver item={item} record={record} />
    </View>
  )
}

const useStyles = createStyles(() => ({ record: { gap: space(1.5) } }))
