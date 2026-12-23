import { View } from 'react-native'

import type { CaseDetail, CaseFile } from '@/api/types/viajud'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import {
  IN_PROGRESS,
  isSelectable,
  petitionDocx,
  petitionPdf,
  type CaseAction
} from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { useViajudAgent } from '../agent'
import { FileTypeIcon } from '../components/badges'
import { openCaseFile, type CaseActionState } from '../components/case'
import { when } from '../format'
import { AdjustPetition } from './AdjustPetition'
import { CaseOrientation } from './CaseOrientation'
import { CasePage, type PageFrame } from './CasePage'
import { FileRows } from './FileRows'
import { hasAnalysis } from './page'
import { SuggestedRule } from './SuggestedRule'

const DOWNLOAD_ALL: CaseAction = { action: 'zip', label: 'viajud.action.downloadAll' }

/** PetitionTab is the current petition, what to change in it, its files and what the AI must take into account. */
export function PetitionTab({
  item,
  frame,
  state
}: {
  item: CaseDetail
  frame: PageFrame
  state: CaseActionState
}) {
  const styles = useStyles()
  const agent = useViajudAgent()
  const disabled = !isSelectable(item, agent.userId)
  const files = item.arquivos ?? []
  const suggestion = item.resultado?.regra_sugerida?.trim()
  return (
    <CasePage frame={frame}>
      <Petition item={item} canWrite={agent.canWrite} />
      {agent.canWrite && item.resultado?.gerar_peca !== undefined ? (
        <AdjustPetition id={item.id} disabled={disabled} />
      ) : null}
      {files.length ? (
        <Card
          flush
          title={t('globals.terms.file', 2)}
          actions={
            files.length > 1 ? (
              <Button
                size="sm"
                variant="ghost"
                icon="download-outline-rounded"
                label={t('viajud.action.downloadAll')}
                loading={state.downloading}
                onPress={() => void state.run(DOWNLOAD_ALL)}
                style={styles.all}
              />
            ) : undefined
          }
        >
          <FileRows files={files} />
        </Card>
      ) : null}
      {agent.canWrite || item.orientacao ? (
        <CaseOrientation
          id={item.id}
          saved={item.orientacao}
          initiallyOpen={!hasAnalysis(item)}
          canWrite={agent.canWrite}
          disabled={disabled}
        />
      ) : null}
      {agent.canWrite && suggestion ? <SuggestedRule id={item.id} suggestion={suggestion} /> : null}
    </CasePage>
  )
}

/** Petition opens the petition, or says why there is none to open. */
function Petition({ item, canWrite }: { item: CaseDetail; canWrite: boolean }) {
  const pdf = petitionPdf(item.arquivos)
  if (pdf) return <PetitionFile file={pdf} item={item} />
  const docx = petitionDocx(item.arquivos)
  const missing = docx
    ? {
        title: t('viajud.petition.onlyWord'),
        description: t('viajud.petition.onlyWordDescription')
      }
    : IN_PROGRESS.has(item.status)
      ? {
          title: t('viajud.petition.preparing'),
          description: t('viajud.petition.preparingDescription')
        }
      : item.resultado?.gerar_peca === false
        ? {
            title: t('viajud.petition.none'),
            description: t(canWrite ? 'viajud.petition.noneDescription' : 'app.petition.noneReason')
          }
        : {
            title: t('viajud.petition.notYet'),
            description: canWrite ? t('app.petition.notYetDescription') : undefined
          }
  return (
    <Card>
      <EmptyState
        icon="edit-document-outline-rounded"
        {...missing}
        action={
          docx ? (
            <Button label={t('viajud.petition.openWord')} onPress={() => openCaseFile(docx)} />
          ) : undefined
        }
      />
    </Card>
  )
}

function PetitionFile({ file, item }: { file: CaseFile; item: CaseDetail }) {
  const today = useToday()
  const styles = useStyles()
  const version = item.versoes?.find(({ versao }) => versao === item.versao)
  return (
    <Card>
      <View style={styles.petition}>
        <View style={styles.file}>
          <FileTypeIcon name={file.nome} />
          <View style={styles.name}>
            <Text size="base" weight="medium">
              {version?.nome || file.nome}
            </Text>
            <Text size="xs" color="mutedForeground">
              {[t('viajud.case.version', { version: item.versao }), when(version?.criado_em, today)]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        </View>
        <Button
          block
          variant="outline"
          icon="visibility-outline-rounded"
          label={t('viajud.petition.openWord')}
          onPress={() => openCaseFile(file)}
        />
      </View>
    </Card>
  )
}

const useStyles = createStyles(() => ({
  petition: { gap: space(4) },
  file: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  name: { flex: 1, gap: 2 },
  // What is written on it ends where the buttons of the files do.
  all: { marginRight: -space(2.5) }
}))
