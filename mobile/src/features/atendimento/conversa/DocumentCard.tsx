import { Image } from 'expo-image'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { t } from '@/i18n'
import { createStyles, space, useTheme, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { fonts } from '@/theme/typography'
import { Text } from '@/ui/Text'
import {
  documentDetails,
  documentType,
  fileExtension,
  filePath,
  pictureSource,
  type FileLike
} from './attachments'

// Larger ones keep the plain card: their first page would cost the whole file.
const STRIP_MAX_BYTES = 25 * 1024 * 1024
const WIDTH = 330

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
      <Svg width={26} height={30} viewBox="0 0 26 30">
        <Path d="M3 0h14.5L26 8.5V27a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V3a3 3 0 0 1 3-3Z" fill={color} />
        <Path d="M17.5 0v6a2.5 2.5 0 0 0 2.5 2.5h6Z" fill={fixedColors.white} fillOpacity={0.45} />
      </Svg>
      <Text align="center" allowFontScaling={false} style={styles.type}>
        {documentType(name)}
      </Text>
    </View>
  )
}

interface Props {
  file: FileLike
  /** The room there is for it. */
  room: number
  onOpen: (file: FileLike) => void
}

/** documentWidth is as wide as WhatsApp's document, when there is room. */
export const documentWidth = (room: number) => Math.min(WIDTH, room)

/** DocumentCard is a file with its icon, name, type and size. A PDF shows the top of its first page. */
export function DocumentCard({ file, room, onOpen }: Props) {
  const styles = useStyles()
  const [unreadable, setUnreadable] = useState(false)
  const strip =
    !unreadable && fileExtension(file.name) === 'pdf' && file.size <= STRIP_MAX_BYTES && file.uuid
  return (
    <Pressable
      onPress={() => onOpen(file)}
      accessibilityRole="button"
      accessibilityLabel={t('conversation.media.openDocument', { name: file.name })}
      style={({ pressed }) => [
        styles.card,
        { width: documentWidth(room) },
        pressed && styles.pressed
      ]}
    >
      {strip ? (
        <Image
          source={pictureSource(filePath(file))}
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
          <Text numberOfLines={2} style={styles.name}>
            {file.name}
          </Text>
          <Text size="11" color="mutedForeground" style={styles.details}>
            {documentDetails(file)}
          </Text>
        </View>
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors, { scheme }) => ({
  card: {
    maxWidth: '100%',
    overflow: 'hidden',
    borderRadius: 6,
    backgroundColor:
      scheme === 'dark' ? withAlpha(fixedColors.white, 0.06) : withAlpha(fixedColors.black, 0.04)
  },
  pressed: { opacity: 0.7 },
  strip: { height: 100, backgroundColor: fixedColors.paper },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2.5),
    paddingHorizontal: 19,
    paddingVertical: 13
  },
  icon: { width: 26, height: 30 },
  type: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 4,
    color: fixedColors.white,
    fontFamily: fonts.bold,
    fontSize: 7,
    lineHeight: 9
  },
  text: { flex: 1, minWidth: 0 },
  name: { fontSize: 14.2, lineHeight: 19 },
  details: { lineHeight: 15, paddingVertical: 3 }
}))
