import { useEffect, useRef } from 'react'
import { View } from 'react-native'

import { errorMessage } from '@/api/errors'
import type { UploadFile } from '@/api/multipart'
import { viajudApi } from '@/api/viajud'
import { filePath } from '@/api/viajudPaths'
import { t } from '@/i18n'
import { MAX_PROJUDI_EXTRAS, type ProjudiDraft, type ProjudiExtra } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { NoteBox } from '@/ui/Card'
import { CheckLine } from '@/ui/controls'
import { Field, Input } from '@/ui/Input'
import { Select } from '@/ui/menus'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { Records } from '../case/Records'
import { ToneBadge } from '../components/badges'
import { AddPdfs, Box, PdfLink, Subheading } from './parts'

/** A PDF of the phone. It goes to the server as soon as it is chosen, and the order only carries its token. */
interface Extra extends ProjudiExtra {
  key: string
  uri: string
}

export type Draft = Omit<ProjudiDraft, 'anexos'> & { anexos: Extra[] }

let nextKey = 1

/** ProjudiFilingItem is one case under review in a filing on Projudi. */
export function ProjudiFilingItem({
  item,
  disabled,
  onChange
}: {
  item: Draft
  disabled: boolean
  /** Changes the case as it is at that moment: an upload may end while something else is filled in. */
  onChange: (change: (item: Draft) => Draft) => void
}) {
  const styles = useStyles()
  // The keys of the PDFs still wanted. An upload may end after its PDF was taken out, or the screen closed.
  const wanted = useRef(new Set<string>())
  useEffect(() => {
    const keys = wanted.current
    return () => keys.clear()
  }, [])

  const changeExtra = (key: string, change: Partial<Extra>) =>
    onChange((draft) => ({
      ...draft,
      anexos: draft.anexos.map((extra) => (extra.key === key ? { ...extra, ...change } : extra))
    }))

  const remove = (key: string) => {
    wanted.current.delete(key)
    onChange((draft) => ({
      ...draft,
      anexos: draft.anexos.filter((extra) => extra.key !== key)
    }))
  }

  const add = async (files: UploadFile[]) => {
    const room = MAX_PROJUDI_EXTRAS - item.anexos.length
    if (files.length > room) {
      toast.warning(t('viajud.filing.tooMany', { count: MAX_PROJUDI_EXTRAS }))
    }
    const chosen = files.slice(0, room).map((file) => ({ file, key: String(nextKey++) }))
    chosen.forEach(({ key }) => wanted.current.add(key))
    onChange((draft) => ({
      ...draft,
      anexos: [
        ...draft.anexos,
        ...chosen.map(({ file, key }) => ({
          key,
          uri: file.uri,
          nome: file.name,
          token: '',
          descricao: ''
        }))
      ]
    }))
    // One at a time: each is held whole in the phone's memory while it goes.
    for (const { file, key } of chosen) {
      if (!wanted.current.has(key)) continue
      try {
        const { token } = await viajudApi.uploadFilingPdf(item.id, file)
        changeExtra(key, { token })
      } catch (error) {
        if (!wanted.current.has(key)) continue
        remove(key)
        toast.error(`${file.name}: ${errorMessage(error)}`)
      }
    }
  }

  return (
    <Box>
      <Records gap={space(4)}>
        <View style={styles.group}>
          <View>
            <Subheading tabular>{item.numero}</Subheading>
            <Text size="xs" color="mutedForeground">
              {t('viajud.case.version', { version: item.versao })} ·{' '}
              {t('viajud.count.notices', item.intimacoes)}
            </Text>
          </View>
          <View>
            {item.arquivos.map((file) => (
              <PdfLink
                key={file.caminho}
                name={file.nome}
                path={filePath(file.caminho, { inline: true })}
              />
            ))}
          </View>
        </View>

        <View style={styles.group}>
          <Field
            label={t('viajud.filing.projudi.type')}
            hint={t(
              item.sugerido
                ? 'viajud.filing.projudi.suggested'
                : 'viajud.filing.projudi.notSuggested'
            )}
          >
            <Select
              wrap
              value={item.tipo}
              options={item.tipos}
              title={t('viajud.filing.projudi.type')}
              placeholder={t('viajud.filing.projudi.chooseType')}
              disabled={disabled}
              onChange={(tipo) => onChange((draft) => ({ ...draft, tipo }))}
            />
          </Field>
          {item.semCiencia ? (
            <NoteBox tone="warning">{t('viajud.filing.projudi.unread')}</NoteBox>
          ) : null}
        </View>

        <CheckLine
          checked={item.urgente}
          disabled={disabled}
          label={t('viajud.filing.projudi.urgent')}
          hint={t('viajud.filing.projudi.urgentHint')}
          onChange={(urgente) => onChange((draft) => ({ ...draft, urgente }))}
        />

        <View style={styles.extras}>
          {item.anexos.map((extra) => (
            <Box muted key={extra.key}>
              <View style={styles.extraTitle}>
                <View style={styles.extraName}>
                  <PdfLink name={extra.nome} path={extra.uri} />
                </View>
                <IconButton
                  size="icon-xs"
                  icon="close-rounded"
                  label={t('viajud.filing.removePdf', { name: extra.nome })}
                  disabled={disabled}
                  onPress={() => remove(extra.key)}
                />
              </View>
              <View style={styles.kind}>
                <ToneBadge label={t('viajud.filing.projudi.others')} />
                {extra.token ? null : (
                  <>
                    <Spinner size={14} color="mutedForeground" />
                    <Text size="xs" color="mutedForeground">
                      {t('viajud.filing.uploading')}
                    </Text>
                  </>
                )}
              </View>
              <Field label={t('viajud.filing.description')}>
                <Input
                  value={extra.descricao}
                  maxLength={120}
                  disabled={disabled}
                  placeholder={t('viajud.filing.descriptionPlaceholder')}
                  onChangeText={(descricao) => changeExtra(extra.key, { descricao })}
                  style={styles.field}
                />
              </Field>
            </Box>
          ))}
          <AddPdfs
            number={item.numero}
            hint={t('viajud.filing.projudi.extrasHint')}
            disabled={disabled || item.anexos.length >= MAX_PROJUDI_EXTRAS}
            onAdd={(files) => void add(files)}
          />
        </View>
      </Records>
    </Box>
  )
}

const useStyles = createStyles((colors) => ({
  group: { gap: space(3) },
  extras: { gap: space(4) },
  extraTitle: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  extraName: { flex: 1 },
  kind: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  // Over the grey of the box of a PDF.
  field: { backgroundColor: colors.card }
}))
