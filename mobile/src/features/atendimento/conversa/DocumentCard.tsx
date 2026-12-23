import { Image } from 'expo-image'
import { use, useState } from 'react'
import { Pressable, View } from 'react-native'

import { downloadFile } from '@/features/arquivos/files'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { documentLabel, fileExtension } from '@/shared/atendimento'
import { createStyles, space, useTheme } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { fonts } from '@/theme/typography'
import { Text } from '@/ui/Text'
import { countPages } from '../../../../modules/visualizador'
import { documentDetails, filePath, PREVIEW_MAX_BYTES, type FileLike } from './attachments'
import { bubble } from './Bubble'
import { RowContext } from './context'
import { fileReader } from './fileReader'

const KINDS: [extensions: string[], color: string][] = [
  [['pdf'], fixedColors.file.pdf],
  [['doc', 'docx', 'odt', 'rtf', 'txt'], fixedColors.file.text],
  [['xls', 'xlsx', 'ods', 'csv'], fixedColors.file.sheet],
  [['ppt', 'pptx', 'odp', 'key'], fixedColors.file.slides],
  [['zip', 'rar', '7z', 'tar', 'gz'], fixedColors.file.archive]
]

/** DocumentIcon is a page in the colour of its kind, with the type written on it. */
export function DocumentIcon({ name }: { name: string }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const extension = fileExtension(name)
  const color =
    KINDS.find(([extensions]) => extensions.includes(extension))?.[1] ?? colors.mutedForeground
  return (
    <View style={styles.icon}>
      <Icon name="draft-rounded" size={36} tint={color} />
      <Text align="center" allowFontScaling={false} style={styles.type}>
        {documentLabel({ name })}
      </Text>
    </View>
  )
}

interface Props {
  file: FileLike
  /** How wide it is. */
  room: number
  onOpen: (file: FileLike) => void
}

/** The first page and the number of them cost the whole file, which is brought once for both. */
const { useRead: usePdf } = fileReader(async (file) => {
  const uri = await downloadFile({ name: file.name, path: filePath(file) })
  return { uri, pages: await countPages(uri) }
})

/**
 * DocumentCard is a file with its icon, name, type and size. A PDF also shows the top of its first page and how many
 * it has.
 */
export function DocumentCard({ file, room, onOpen }: Props) {
  const styles = useStyles()
  const { seen } = use(RowContext)
  const [unreadable, setUnreadable] = useState(false)
  const opens =
    fileExtension(file.name) === 'pdf' && file.size <= PREVIEW_MAX_BYTES && file.uuid !== ''
  const pdf = usePdf(file, opens && seen)
  return (
    <Pressable
      onPress={() => onOpen(file)}
      accessibilityRole="button"
      accessibilityLabel={t('conversation.media.openDocument', { name: file.name })}
      style={({ pressed }) => [styles.card, { width: room }, pressed && styles.pressed]}
    >
      {opens && pdf !== null && !unreadable ? (
        <Image
          source={pdf && { uri: pdf.uri }}
          contentFit="cover"
          contentPosition="top"
          cachePolicy="memory"
          recyclingKey={file.uuid}
          style={styles.strip}
          onError={() => setUnreadable(true)}
        />
      ) : null}
      <View style={styles.row}>
        <DocumentIcon name={file.name} />
        <View style={styles.text}>
          <Text numberOfLines={2}>{file.name}</Text>
          <Text size="12" color="mutedForeground">
            {documentDetails(file, pdf?.pages)}
          </Text>
        </View>
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  card: {
    overflow: 'hidden',
    borderRadius: bubble.cardRadius,
    backgroundColor: colors.chatQuote
  },
  pressed: { opacity: 0.7 },
  strip: { height: 130, backgroundColor: fixedColors.paper },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2.5),
    paddingHorizontal: space(2.5),
    paddingVertical: space(2.5)
  },
  icon: { width: 32, height: 36, alignItems: 'center' },
  type: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 5,
    color: fixedColors.white,
    ...fonts.bold,
    fontSize: 7,
    lineHeight: 9
  },
  text: { flex: 1, minWidth: 0, gap: 1 }
}))
