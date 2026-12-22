import { useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import type { ProjudiWaiverItem } from '@/api/types/viajud'
import { viajudApi } from '@/api/viajud'
import { t } from '@/i18n'
import { projudiWaiverPayload } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { NoteBox } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { NoticeDetails } from '../components/case'
import { Box, Subheading } from './parts'
import { Review, type ReviewProps } from './Review'
import { ClientPending, useWaiver, WaiverScreen } from './Waiver'

const TITLE = 'viajud.waiver.projudi.title'

/** ProjudiWaiverScreen reviews and waives the deadline of one notice on Projudi. */
export const ProjudiWaiverScreen = () => (
  <Review kind="projudiWaiver" title={t(TITLE)}>
    {(props) => <ProjudiWaiver {...props} />}
  </Review>
)

function ProjudiWaiver({ ids: [id = 0], startOver }: ReviewProps) {
  const styles = useStyles()
  // The only notice whose deadline is waived.
  const { chave = '' } = useLocalSearchParams<{ chave?: string }>()
  const waiver = useWaiver<ProjudiWaiverItem>('projudiWaiver', {
    chave,
    read: () => viajudApi.previewProjudiWaiver({ id, chave }),
    waive: (preview, clientChecked) =>
      viajudApi.waiveProjudi(projudiWaiverPayload(preview, clientChecked))
  })
  const { preview } = waiver
  return (
    <WaiverScreen
      title={t(TITLE)}
      checking={t('viajud.waiver.projudi.checking')}
      waiver={waiver}
      confirmLabel={t('viajud.waiver.projudi.confirm')}
      startOver={startOver}
    >
      {preview ? (
        <>
          <View style={styles.group}>
            <Subheading tabular>{preview.numero}</Subheading>
            <Box>
              <NoticeDetails notice={preview.ato} item={{ sistema: 'projudi' }} />
            </Box>
            {preview.justificativa ? <Text>{preview.justificativa}</Text> : null}
            {preview.restantes ? (
              <Text color="mutedForeground">
                {t('viajud.waiver.projudi.others', preview.restantes)}
              </Text>
            ) : null}
          </View>
          {preview.outras_sem_ciencia ? (
            <NoteBox tone="warning">
              {t('viajud.waiver.projudi.opensOthers', preview.outras_sem_ciencia)}
            </NoteBox>
          ) : null}
          <ClientPending waiver={waiver} />
          <NoteBox tone="warning">
            {[
              t('viajud.waiver.projudi.authorize'),
              preview.tem_peca && t('viajud.waiver.keepsPetition'),
              preview.tem_peca && preview.restantes > 0 && t('viajud.waiver.projudi.newVersion')
            ]
              .filter(Boolean)
              .join(' ')}
          </NoteBox>
        </>
      ) : null}
    </WaiverScreen>
  )
}

const useStyles = createStyles(() => ({ group: { gap: space(3) } }))
