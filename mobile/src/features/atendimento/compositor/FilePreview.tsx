import { useEventListener } from 'expo'
import { Image } from 'expo-image'
import { useVideoPlayer, VideoView } from 'expo-video'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle, Path, Rect } from 'react-native-svg'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { fileExtension } from '@/shared/atendimento'
import { createStyles, greyFill, space, useTheme } from '@/theme'
import { BLOCK_RADIUS } from '@/ui/Card'
import { OnGlass } from '@/ui/Glass'
import { Text } from '@/ui/Text'
import { PdfReader } from '../../../../modules/visualizador'
import { documentDetails, filePath, pictureSource, type FileLike } from '../conversa/attachments'
import { useRecording } from '../conversa/player'
import type { StagedFile } from './content'
import { asFileLike, kindOfFile } from './files'
import { Player } from './voice/Player'

/** FilePreview shows a chosen file as large as the screen lets it be. */
export function FilePreview({
  file: staged,
  onPages
}: {
  file: StagedFile
  /** How many pages a PDF has. */
  onPages: (pages: number) => void
}) {
  const [failed, setFailed] = useState(false)
  const file = asFileLike(staged)
  const kind = kindOfFile(staged.type)
  const onFail = () => setFailed(true)

  if (failed) return <NoPreview file={file} />
  if (kind === 'image') {
    return (
      <Image
        source={pictureSource(filePath(file))}
        contentFit="contain"
        cachePolicy="memory"
        accessible
        accessibilityRole="image"
        accessibilityLabel={file.name}
        onError={onFail}
        style={StyleSheet.absoluteFill}
      />
    )
  }
  if (kind === 'video') return <Video file={file} onFail={onFail} />
  if (kind === 'audio') return <Sound file={file} />
  if (fileExtension(file.name) === 'pdf' && staged.uri) {
    return <Pdf uri={staged.uri} onPages={onPages} onFail={onFail} />
  }
  return <NoPreview file={file} />
}

function Video({ file, onFail }: { file: FileLike; onFail: () => void }) {
  const player = useVideoPlayer(pictureSource(filePath(file)))
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') onFail()
  })
  return (
    <VideoView
      player={player}
      nativeControls
      contentFit="contain"
      allowsPictureInPicture={false}
      accessibilityLabel={file.name}
      style={{ width: '100%', height: '100%' }}
    />
  )
}

function Pdf({
  uri,
  onPages,
  onFail
}: {
  uri: string
  onPages: (pages: number) => void
  onFail: () => void
}) {
  const { colors } = useTheme()
  return (
    <PdfReader
      file={uri}
      surface={colors.background}
      style={StyleSheet.absoluteFill}
      onLoad={onPages}
      onPage={() => {}}
      onFail={onFail}
    />
  )
}

function Sound({ file }: { file: FileLike }) {
  const styles = useStyles()
  const recording = useRecording(file)
  return (
    <View style={styles.card}>
      <Icon
        name="headphones-outline-rounded"
        size={88}
        color="mutedForeground"
        style={styles.faded}
      />
      {/* Its button is painted: the card is not over anything. */}
      <OnGlass value>
        <Player
          file={file}
          prepare={async () => file}
          seconds={recording?.seconds ?? 0}
          levels={recording?.levels ?? []}
        />
      </OnGlass>
    </View>
  )
}

/** NoPreview is WhatsApp's card for a file it cannot draw. */
function NoPreview({ file }: { file: FileLike }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const color = colors.mutedForeground
  return (
    <View style={styles.card}>
      <Svg width={88} height={110} viewBox="0 0 88 110" fill="none" style={styles.faded}>
        <Path
          d="M6 1h56l25 25v77a6 6 0 0 1-6 6H7a6 6 0 0 1-6-6V7a6 6 0 0 1 6-6Z"
          fill={color}
          fillOpacity={0.12}
          stroke={color}
          strokeWidth={2}
        />
        <Path d="M62 1v19a6 6 0 0 0 6 6h19" stroke={color} strokeWidth={2} />
        <Path d="M16 26h34M16 34h26" stroke={color} strokeWidth={3} strokeLinecap="round" />
        <Rect x={16} y={46} width={56} height={36} rx={3} fill={color} fillOpacity={0.35} />
        <Path d="m20 78 14-16 10 11 8-7 16 12Z" fill={color} fillOpacity={0.6} />
        <Circle cx={58} cy={56} r={4} fill={color} fillOpacity={0.6} />
        <Path d="M16 92h56M16 99h40" stroke={color} strokeWidth={3} strokeLinecap="round" />
      </Svg>
      <Text size="xl" weight="semibold" color="mutedForeground" align="center">
        {t('conversation.document.previewUnavailable')}
      </Text>
      <Text color="mutedForeground" align="center">
        {documentDetails(file)}
      </Text>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  card: {
    alignItems: 'center',
    gap: space(3),
    marginHorizontal: space(8),
    paddingHorizontal: space(5),
    paddingVertical: space(12),
    borderRadius: BLOCK_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  },
  faded: { opacity: 0.7, marginBottom: space(3) }
}))
