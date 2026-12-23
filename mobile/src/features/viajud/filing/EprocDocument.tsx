import { View } from 'react-native'

import { filePath } from '@/api/viajudPaths'
import { t } from '@/i18n'
import { needsDescription, type EprocDocument as Document } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Field, Input } from '@/ui/Input'
import { Select } from '@/ui/menus'
import { ToneBadge } from '../components/badges'
import { Box, PdfLink } from './parts'

const asOptions = (values: string[]) => values.map((value) => ({ value, label: value }))

/** EprocDocument is one PDF of a filing on eproc, with how it is classified there. */
export function EprocDocument({
  document,
  types,
  secrecy,
  disabled,
  onChange,
  onRemove
}: {
  document: Document
  types: string[]
  secrecy: string[]
  disabled: boolean
  onChange: (change: Partial<Document>) => void
  onRemove: () => void
}) {
  const styles = useStyles()
  const { nome, arquivo, caminho = '' } = document
  return (
    <Box muted>
      <View style={styles.title}>
        <View style={styles.name}>
          <PdfLink name={nome} path={arquivo?.uri ?? filePath(caminho, { inline: true })} />
        </View>
        {arquivo ? (
          <IconButton
            size="icon-xs"
            icon="close-rounded"
            label={t('viajud.filing.removePdf', { name: nome })}
            disabled={disabled}
            onPress={onRemove}
          />
        ) : null}
      </View>
      <Field label={t('viajud.filing.eproc.type')}>
        {arquivo ? (
          // A PDF of the phone is always OUTROS, by the name eproc gives it.
          <ToneBadge
            tone={document.tipo ? 'plain' : 'error'}
            label={document.tipo || t('viajud.filing.eproc.othersMissing')}
          />
        ) : (
          <Select
            value={document.tipo}
            options={asOptions(types)}
            title={t('viajud.filing.eproc.type')}
            placeholder={t('viajud.filing.eproc.chooseType')}
            disabled={disabled}
            onChange={(tipo) => onChange({ tipo })}
            style={styles.field}
          />
        )}
      </Field>
      <Field label={t('viajud.filing.eproc.secrecy')}>
        <Select
          value={document.sigilo}
          options={asOptions(secrecy)}
          title={t('viajud.filing.eproc.secrecy')}
          disabled={disabled}
          onChange={(sigilo) => onChange({ sigilo })}
          style={styles.field}
        />
      </Field>
      {needsDescription(document) ? (
        <Field label={t('viajud.filing.description')}>
          <Input
            value={document.observacao}
            maxLength={240}
            disabled={disabled}
            placeholder={t('viajud.filing.descriptionPlaceholder')}
            onChangeText={(observacao) => onChange({ observacao })}
            style={styles.field}
          />
        </Field>
      ) : null}
    </Box>
  )
}

const useStyles = createStyles((colors) => ({
  title: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  name: { flex: 1 },
  // Over the grey of the box of a PDF.
  field: { backgroundColor: colors.card }
}))
