import { useState } from 'react'
import { Pressable, View, type ViewProps } from 'react-native'

import type { UploadFile } from '@/api/multipart'
import type { ExcludedCase } from '@/api/types/viajud'
import { openFile } from '@/features/arquivos/files'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, radius, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { usePdfPicker } from './pdfs'

/** Subheading names a part of a review. */
export const Subheading = ({ children, tabular }: { children: string; tabular?: boolean }) => (
  <Text weight="semibold" tabular={tabular} accessibilityRole="header">
    {children}
  </Text>
)

/** Box holds a part of a review, such as a case. The muted one is for what is inside a case. */
export function Box({ muted, style, ...props }: ViewProps & { muted?: boolean }) {
  const styles = useStyles()
  return (
    <View {...props} style={[styles.box, muted ? styles.mutedBox : styles.borderedBox, style]} />
  )
}

/** StartOver opens a new review. It sends nothing: the order still leaves by the last button of that review. */
export function StartOver({ onPress }: { onPress: () => void }) {
  const styles = useStyles()
  return (
    <Button
      size="sm"
      variant="outline"
      label={t('app.court.startOver')}
      onPress={onPress}
      style={styles.start}
    />
  )
}

/** isExcluded: the server says why a case cannot go now. */
export const isExcluded = (item: { motivo?: string }): item is ExcludedCase => Boolean(item.motivo)

/** ExcludedCases are the cases left out of the order, each with the reason. */
export function ExcludedCases({ cases }: { cases: ExcludedCase[] }) {
  const styles = useStyles()
  if (!cases.length) return null
  return (
    <View style={styles.excluded}>
      <Subheading>{t('viajud.filing.excluded', { count: cases.length })}</Subheading>
      {cases.map((item) => (
        <Box muted key={item.id} style={styles.excludedCase}>
          <Text weight="medium" tabular>
            {item.numero || `#${item.id}`}
          </Text>
          <Text color="mutedForeground">{item.motivo}</Text>
        </Box>
      ))}
    </View>
  )
}

/** PdfLink is a PDF of the order. A touch opens it over the review, which stays as it is. */
export function PdfLink({ name, path }: { name: string; path: string }) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={() => openFile({ name, path })}
      hitSlop={{ top: 8, bottom: 8 }}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityHint={t('viajud.filing.review')}
      style={({ pressed }) => [styles.pdf, pressed && styles.pressed]}
    >
      <Icon
        name="picture-as-pdf-outline-rounded"
        size={16}
        color="destructive"
        style={styles.pdfIcon}
      />
      <Text weight="medium" style={styles.pdfName}>
        {name}
      </Text>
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
  box: { borderRadius: radius.lg, borderCurve: 'continuous' },
  borderedBox: {
    gap: space(4),
    padding: space(4),
    borderWidth: 1,
    borderColor: colors.border
  },
  mutedBox: { gap: space(3), padding: space(3), backgroundColor: colors.muted },
  start: { alignSelf: 'flex-start' },
  excluded: { gap: space(2) },
  excludedCase: { gap: 0, paddingHorizontal: space(3.5), paddingVertical: space(2.5) },
  pdf: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space(1.5),
    paddingVertical: space(1)
  },
  pdfIcon: { flexShrink: 0 },
  pdfName: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
  add: { gap: space(1.5) }
}))
