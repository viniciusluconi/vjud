import { useState } from 'react'
import { Pressable, View, type ViewProps } from 'react-native'

import type { UploadFile } from '@/api/multipart'
import type { ExcludedCase } from '@/api/types/viajud'
import { openFile } from '@/features/arquivos/files'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, greyFill, space } from '@/theme'
import { Button } from '@/ui/Button'
import { BLOCK_RADIUS } from '@/ui/Card'
import { OnBlock } from '@/ui/Glass'
import { Group } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { FileTypeIcon } from '../components/badges'
import { usePdfPicker } from './pdfs'

/** Subheading names a part of a review. */
export const Subheading = ({ children, tabular }: { children: string; tabular?: boolean }) => (
  <Text size="base" weight="semibold" tabular={tabular} accessibilityRole="header">
    {children}
  </Text>
)

/** Box is a block of a review, such as a case. The muted one is for what is inside a case. */
export function Box({ muted, style, ...props }: ViewProps & { muted?: boolean }) {
  const styles = useStyles()
  return (
    <OnBlock value>
      <View {...props} style={[styles.box, muted ? styles.inner : styles.block, style]} />
    </OnBlock>
  )
}

/** StartOver opens a new review. It sends nothing: the order still leaves by the last button of that review. */
export const StartOver = ({ onPress }: { onPress: () => void }) => (
  <Button block variant="outline" label={t('app.court.startOver')} onPress={onPress} />
)

/** isExcluded: the server says why a case cannot go now. */
export const isExcluded = (item: { motivo?: string }): item is ExcludedCase => Boolean(item.motivo)

/** ExcludedCases are the cases left out of the order, each with the reason. */
export function ExcludedCases({ cases }: { cases: ExcludedCase[] }) {
  const styles = useStyles()
  if (!cases.length) return null
  return (
    <Group title={t('viajud.filing.excluded', { count: cases.length })}>
      {cases.map((item) => (
        <View key={item.id} style={styles.excluded}>
          <Text weight="medium" tabular>
            {item.numero || `#${item.id}`}
          </Text>
          <Text color="mutedForeground">{item.motivo}</Text>
        </View>
      ))}
    </Group>
  )
}

/** PdfLink is a PDF of the order. A touch opens it over the review, which stays as it is. */
export function PdfLink({ name, path }: { name: string; path: string }) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={() => openFile({ name, path })}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityHint={t('viajud.filing.review')}
      style={({ pressed }) => [styles.pdf, pressed && styles.pressed]}
    >
      <FileTypeIcon name={name} />
      <Text weight="medium" style={styles.pdfName}>
        {name}
      </Text>
      <Icon name="chevron-right-rounded" size={14} color="mutedForeground" />
    </Pressable>
  )
}

/** AddPdfs lets the person send other PDFs of the phone with the petition of a case. */
export function AddPdfs({
  number,
  hint,
  disabled,
  onAdd
}: {
  number: string
  hint: string
  disabled?: boolean
  onAdd: (files: UploadFile[]) => void
}) {
  const styles = useStyles()
  const pick = usePdfPicker()
  const [picking, setPicking] = useState(false)
  return (
    <View style={styles.add}>
      <Button
        size="sm"
        variant="outline"
        icon="note-add-outline-rounded"
        label={t('viajud.filing.addPdfs')}
        accessibilityLabel={t('viajud.filing.addPdfsTo', { number })}
        disabled={disabled || picking}
        onPress={async () => {
          setPicking(true)
          try {
            const files = await pick()
            if (files.length) onAdd(files)
          } catch (error) {
            toast.error(error)
          } finally {
            setPicking(false)
          }
        }}
        style={styles.start}
      />
      <Text size="xs" color="mutedForeground">
        {hint}
      </Text>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  box: { padding: space(4), borderCurve: 'continuous' },
  block: { gap: space(4), borderRadius: BLOCK_RADIUS, backgroundColor: colors.card },
  // As round as the notes, which are also inside a block.
  inner: { gap: space(3), borderRadius: 20, backgroundColor: greyFill(colors) },
  start: { alignSelf: 'flex-start' },
  excluded: { gap: 2, paddingHorizontal: space(5), paddingVertical: space(3) },
  pdf: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 44,
    paddingVertical: space(1)
  },
  pdfName: { flex: 1 },
  pressed: { opacity: 0.6 },
  add: { gap: space(2) }
}))
