import { View } from 'react-native'

import type { CaseDetail, NoticeWaiver } from '@/api/types/viajud'
import { t } from '@/i18n'
import { isProjudi, isSelectable, isSending, type CaseAction } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { ACTION_ICONS, actionName } from '../actions'
import { useViajudAgent } from '../agent'
import { CaseStateBadge } from '../components/badges'
import { NoticeDetails, type CaseActionState } from '../components/case'
import { CasePage, type PageFrame } from './CasePage'
import { FilingHistory } from './FilingHistory'
import { filingsToShow } from './page'
import { Records } from './Records'
import { WaiverHistory } from './WaiverHistory'

/** NoticesTab is what the court sent in this case, and what was filed or waived in answer to it. */
export function NoticesTab({
  item,
  frame,
  state
}: {
  item: CaseDetail
  frame: PageFrame
  state: CaseActionState
}) {
  const styles = useStyles()
  const { intimacoes: notices, renuncia_atos: acts } = item
  const projudi = isProjudi(item.sistema)
  const filings = filingsToShow(item)
  return (
    <CasePage frame={frame}>
      <Card title={t('viajud.nav.notices')}>
        {notices?.length ? (
          <Records gap={space(3.5)}>
            {notices.map((notice, index) => {
              const act = projudi && notices.length > 1 ? acts?.[index] : undefined
              return (
                <View key={index} style={styles.notice}>
                  <NoticeDetails notice={notice} item={item} />
                  {act ? <Waiver item={item} act={act} state={state} /> : null}
                </View>
              )
            })}
          </Records>
        ) : (
          <Text color="mutedForeground">{t('viajud.notices.noData')}</Text>
        )}
      </Card>
      {filings.length ? <FilingHistory item={item} records={filings} /> : null}
      {projudi && item.renuncias?.length ? <WaiverHistory item={item} /> : null}
    </CasePage>
  )
}

/** Waiver is the waiver of one notice of a case with several: how it went, the button for it, or why it cannot be. */
function Waiver({
  item,
  act,
  state
}: {
  item: CaseDetail
  act: NoticeWaiver
  state: CaseActionState
}) {
  const styles = useStyles()
  const { userId, canFile } = useViajudAgent()
  if (act.recibo) {
    return (
      <View style={styles.waiver}>
        <CaseStateBadge state="renunciado" />
        <Text color="mutedForeground" selectable>
          {t('viajud.message.receipt', { receipt: act.recibo })}
        </Text>
      </View>
    )
  }
  if (isSending(act.estado)) {
    return (
      <View style={styles.waiver}>
        <CaseStateBadge state="renunciando" />
        <Text color="mutedForeground">{act.mensagem}</Text>
      </View>
    )
  }
  if (!canFile) return null
  if (act.pode && isSelectable(item, userId)) {
    const waive: CaseAction = {
      action: 'renunciar',
      label: 'viajud.action.waiveThis',
      chave: act.chave
    }
    return (
      <Button
        size="sm"
        variant="outline"
        icon={ACTION_ICONS.renunciar}
        label={t('viajud.action.waiveThis')}
        accessibilityLabel={actionName(waive, item.numero)}
        disabled={state.running !== null}
        onPress={() => void state.run(waive)}
        style={styles.button}
      />
    )
  }
  return act.motivo ? (
    <Text size="xs" color="mutedForeground">
      {act.motivo}
    </Text>
  ) : null
}

const useStyles = createStyles(() => ({
  notice: { gap: space(2) },
  waiver: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space(2),
    paddingTop: space(1)
  },
  button: { alignSelf: 'flex-start' }
}))
