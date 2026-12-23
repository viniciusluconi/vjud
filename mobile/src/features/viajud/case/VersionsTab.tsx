import { useState } from 'react'
import { View } from 'react-native'

import type { CaseDetail, CaseFile, CaseVersion } from '@/api/types/viajud'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { canPreview, petitionDocx, petitionPdf } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { showMenu } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { ToneBadge } from '../components/badges'
import { fileLabel, openCaseFile, shareCaseFile } from '../components/case'
import { when } from '../format'
import { CasePage, type PageFrame } from './CasePage'

/** VersionsTab is the story of the petition: each version, where it came from and whether it was filed. */
export function VersionsTab({ item, frame }: { item: CaseDetail; frame: PageFrame }) {
  return (
    <CasePage frame={frame} gap={space(3)}>
      {item.versoes.map((version) => (
        <Version key={version.versao} version={version} current={version.versao === item.versao} />
      ))}
    </CasePage>
  )
}

const nameOf = ({ versao, sem_peca, nome }: CaseVersion) =>
  sem_peca
    ? t('viajud.versions.noPetition')
    : nome || t('viajud.versions.petition', { version: versao })

const originOf = ({ versao, adendo }: CaseVersion) =>
  adendo
    ? t('viajud.versions.adjustment', { text: adendo })
    : t(versao === 1 ? 'viajud.versions.first' : 'viajud.versions.again')

function Version({ version, current }: { version: CaseVersion; current: boolean }) {
  const today = useToday()
  const styles = useStyles()
  const { versao, protocolo: filing } = version
  return (
    <Card>
      <View style={styles.version}>
        <View style={styles.what}>
          <View style={styles.name}>
            <Text size="base" weight="semibold" selectable>
              {nameOf(version)}
            </Text>
            <ToneBadge
              tone={current ? 'new' : 'plain'}
              label={t(current ? 'viajud.versions.current' : 'viajud.versions.version', {
                version: versao
              })}
            />
          </View>
          {version.providencia ? <Text selectable>{version.providencia}</Text> : null}
          <Text size="xs" color="mutedForeground" selectable>
            {originOf(version)}
          </Text>
        </View>
        <View style={styles.when}>
          <Text size="xs" color="mutedForeground">
            {[when(version.criado_em, today), version.usuario].filter(Boolean).join(' · ')}
          </Text>
          {filing ? (
            <>
              <ToneBadge
                tone="done"
                label={t('viajud.versions.filed', { system: filing.sistema })}
              />
              <Text size="xs" color="mutedForeground" selectable>
                {[
                  when(filing.em, today),
                  filing.recibo && t('viajud.versions.receipt', { receipt: filing.recibo })
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </>
          ) : current && !version.sem_peca ? (
            <Text size="xs" color="mutedForeground">
              {t('viajud.versions.notFiled')}
            </Text>
          ) : null}
        </View>
        <Files version={version} />
      </View>
    </Card>
  )
}

function Files({ version: { versao, arquivos } }: { version: CaseVersion }) {
  const styles = useStyles()
  const [sharing, setSharing] = useState<CaseFile | null>(null)
  const share = async (file: CaseFile) => {
    setSharing(file)
    await shareCaseFile(file)
    setSharing(null)
  }
  const pdf = petitionPdf(arquivos)
  const docx = petitionDocx(arquivos)
  const others = (arquivos ?? []).filter((file) => file !== pdf && file !== docx)
  if (!arquivos?.length) {
    return (
      <Text size="xs" color="mutedForeground">
        {t('viajud.versions.noFiles')}
      </Text>
    )
  }
  return (
    <View style={styles.files}>
      {pdf ? (
        <Button
          size="sm"
          variant="outline"
          icon="visibility-outline-rounded"
          label="PDF"
          accessibilityLabel={`${t('viajud.action.open')} · PDF`}
          onPress={() => openCaseFile(pdf)}
        />
      ) : null}
      {docx ? (
        <Button
          size="sm"
          variant="outline"
          icon="download-outline-rounded"
          label="Word"
          accessibilityLabel={`${t('viajud.action.download')} · Word`}
          loading={sharing === docx}
          onPress={() => void share(docx)}
        />
      ) : null}
      {others.length ? (
        <IconButton
          size="icon-sm"
          variant="outline"
          icon="more-vert-outline-rounded"
          label={t('viajud.versions.otherFiles', { version: versao })}
          loading={sharing !== null && others.includes(sharing)}
          onPress={() =>
            void showMenu({
              title: t('viajud.versions.otherFiles', { version: versao }),
              items: others.map((file) => {
                const readable = canPreview(file.nome)
                return {
                  label: fileLabel(file),
                  icon: readable ? 'visibility-outline-rounded' : 'download-outline-rounded',
                  onPress: () => (readable ? openCaseFile(file) : void share(file))
                }
              })
            })
          }
        />
      ) : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  version: { gap: space(3) },
  what: { gap: space(1.5) },
  name: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space(2),
    rowGap: space(1.5)
  },
  when: { gap: space(1.5), alignItems: 'flex-start' },
  files: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) }
}))
