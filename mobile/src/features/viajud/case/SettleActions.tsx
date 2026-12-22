import { useState } from 'react'
import { View } from 'react-native'

import type { CaseDetail, FilingRecord, WaiverRecord } from '@/api/types/viajud'
import { t } from '@/i18n'
import { canReconcile, isEproc } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { settleRecord } from '../actions'
import { useViajudAgent } from '../agent'

/**
 * SettleActions is for what the court did not confirm: who sent it, or a manager, looks there and says what
 * happened.
 */
export function SettleActions({
  item,
  record,
  waiver = false
}: {
  item: CaseDetail
  record: FilingRecord | WaiverRecord
  /** A waiver on Projudi, which has its own records. On eproc it is a filing with `renuncia`. */
  waiver?: boolean
}) {
  const styles = useStyles()
  const agent = useViajudAgent()
  const [settling, setSettling] = useState(false)
  if (!canReconcile(record, agent)) return null
  const eproc = isEproc(item.sistema)
  const waived = waiver || ('renuncia' in record && record.renuncia)
  const settle = async (happened: boolean) => {
    if (settling) return
    setSettling(true)
    await settleRecord(item, record, { waiver, happened })
    setSettling(false)
  }
  return (
    <View style={styles.actions}>
      <Button
        size="sm"
        variant="outline"
        label={t(
          !eproc
            ? 'viajud.settle.registerProjudi'
            : waived
              ? 'viajud.settle.registerEprocWaiver'
              : 'viajud.settle.registerEprocPetition'
        )}
        disabled={settling}
        onPress={() => void settle(true)}
      />
      <Button
        size="sm"
        variant="outline"
        label={t(
          waived
            ? 'viajud.settle.noWaiver'
            : eproc
              ? 'viajud.settle.noPetition'
              : 'viajud.settle.noMovement'
        )}
        disabled={settling}
        onPress={() => void settle(false)}
      />
    </View>
  )
}

const useStyles = createStyles(() => ({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }
}))
