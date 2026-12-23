import { useState } from 'react'
import { View } from 'react-native'

import type { EprocDeadline, EprocWaiverItem } from '@/api/types/viajud'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { eprocWaiverPayload } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { NoteBox } from '@/ui/Card'
import { CheckLine } from '@/ui/controls'
import { Text } from '@/ui/Text'
import { Records } from '../case/Records'
import { ToneBadge } from '../components/badges'
import { TextList } from '../components/case'
import { Box, Subheading } from './parts'
import { Review, type ReviewProps } from './Review'
import { ClientPending, useWaiver, WaiverScreen } from './Waiver'

const TITLE = 'viajud.waiver.eproc.title'

/** EprocWaiverScreen reviews and waives every deadline of a case on eproc, in one order. */
export const EprocWaiverScreen = () => (
  <Review kind="eprocWaiver" title={t(TITLE)}>
    {(props) => <EprocWaiver {...props} />}
  </Review>
)

function EprocWaiver({ ids: [id = 0], startOver }: ReviewProps) {
  const styles = useStyles()
  const [removeStuck, setRemoveStuck] = useState(false)
  const waiver = useWaiver<EprocWaiverItem>('eprocWaiver', {
    read: () => viajudApi.previewEprocWaiver(id),
    waive: (preview, clientChecked) =>
      viajudApi.waiveEproc(id, eprocWaiverPayload(preview, { clientChecked, removeStuck }))
  })
  const { order, preview } = waiver
  const several = (preview?.prazos.length ?? 0) > 1
  const stuck = preview?.parados ?? []
  return (
    <WaiverScreen
      title={t(TITLE)}
      checking={t('viajud.waiver.eproc.checking')}
      waiver={waiver}
      confirmLabel={
        removeStuck
          ? t('viajud.waiver.eproc.removeAndConfirm', stuck.length)
          : t(several ? 'viajud.waiver.eproc.confirmMany' : 'viajud.waiver.eproc.confirm')
      }
      startOver={startOver}
    >
      {preview ? (
        <>
          <Box>
            <Records gap={space(3.5)}>
              <View style={styles.about}>
                <Subheading tabular>{preview.numero}</Subheading>
                <Text>{t('viajud.waiver.eproc.deadlines', preview.prazos.length)}</Text>
              </View>
              {preview.prazos.map((deadline) => (
                <Deadline key={deadline.seq} deadline={deadline} />
              ))}
              {preview.justificativa ? <Text>{preview.justificativa}</Text> : null}
            </Records>
          </Box>
          {preview.abrir ? (
            <NoteBox tone="warning">
              {`${t(
                several ? 'viajud.waiver.eproc.willOpenSome' : 'viajud.waiver.eproc.willOpen'
              )} ${t('viajud.waiver.eproc.howItOpens')}`}
            </NoteBox>
          ) : null}
          <ClientPending waiver={waiver} several={several} />
          {stuck.length ? (
            <Box>
              <Subheading>{t('viajud.waiver.eproc.stuck', stuck.length)}</Subheading>
              <Text>{t('viajud.waiver.eproc.stuckDescription', stuck.length)}</Text>
              <TextList items={stuck.map(describePdf)} />
              <CheckLine
                checked={removeStuck}
                disabled={order.sending}
                label={t('viajud.waiver.eproc.removeStuck', stuck.length)}
                hint={t('viajud.waiver.eproc.removeStuckHint', stuck.length)}
                onChange={(checked) => {
                  order.touch()
                  setRemoveStuck(checked)
                }}
              />
            </Box>
          ) : null}
          <NoteBox tone="warning">
            {[
              t(several ? 'viajud.waiver.eproc.authorizeMany' : 'viajud.waiver.eproc.authorize'),
              preview.tem_peca && t('viajud.waiver.eproc.keepsPetition')
            ]
              .filter(Boolean)
              .join(' ')}
          </NoteBox>
        </>
      ) : null}
    </WaiverScreen>
  )
}

/** Deadline is one of the deadlines the order ends, with the court's own dates. */
function Deadline({ deadline }: { deadline: EprocDeadline }) {
  const styles = useStyles()
  const details = [
    deadline.ato || t('viajud.notice.title'),
    deadline.data && t('viajud.waiver.eproc.sentAt', { date: deadline.data }),
    deadline.fim && t('viajud.waiver.eproc.dueAt', { date: deadline.fim })
  ]
  return (
    <View style={styles.deadline}>
      <Text>
        <Text weight="semibold">
          {t('viajud.filing.eproc.eventNumber', { number: deadline.seq })}
        </Text>
        {details
          .filter(Boolean)
          .map((detail) => ` · ${detail}`)
          .join('')}
      </Text>
      {deadline.pendente ? (
        <ToneBadge tone="attention" label={t('viajud.waiver.eproc.unopened')} />
      ) : null}
    </View>
  )
}

/** A PDF an earlier try found in eproc's selection, used in no act: eproc refuses the waiver with it there. */
const describePdf = (pdf: EprocWaiverItem['parados'][number]) =>
  [
    pdf.nome || t('viajud.waiver.eproc.unnamedPdf'),
    pdf.tamanho,
    pdf.enviado && t('viajud.waiver.eproc.addedAt', { date: pdf.enviado }),
    pdf.processo && t('viajud.waiver.eproc.ofCase', { number: pdf.processo })
  ]
    .filter(Boolean)
    .join(' · ')

const useStyles = createStyles(() => ({
  about: { gap: space(1) },
  deadline: { gap: space(2) }
}))
