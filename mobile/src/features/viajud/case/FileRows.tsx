import { Fragment, useState } from 'react'
import { Pressable, View } from 'react-native'

import type { CaseFile } from '@/api/types/viajud'
import { t } from '@/i18n'
import { canPreview } from '@/shared/viajud'
import { createStyles, greyFill, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Separator } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { FileTypeIcon } from '../components/badges'
import { fileLabel, openCaseFile, shareCaseFile } from '../components/case'

/** FileRows is the files of a case, for a block without padding: a touch opens one, and its button saves or sends it. */
export const FileRows = ({ files }: { files: CaseFile[] }) =>
  files.map((file, index) => (
    <Fragment key={file.caminho}>
      {index ? <Line /> : null}
      <FileRow file={file} />
    </Fragment>
  ))

function FileRow({ file }: { file: CaseFile }) {
  const styles = useStyles()
  const [pressed, setPressed] = useState(false)
  const [sharing, setSharing] = useState(false)
  const name = fileLabel(file)
  const about = (
    <>
      <FileTypeIcon name={file.nome} />
      <View style={styles.text}>
        <Text size="base" numberOfLines={2}>
          {name}
        </Text>
        <Text size="xs" color="mutedForeground" numberOfLines={1} ellipsizeMode="middle">
          {file.nome}
        </Text>
      </View>
    </>
  )
  return (
    <View style={[styles.row, pressed && styles.pressed]}>
      {canPreview(file.nome) ? (
        <Pressable
          onPress={() => openCaseFile(file)}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          accessibilityRole="button"
          accessibilityLabel={`${t('viajud.action.open')} · ${name}`}
          style={styles.about}
        >
          {about}
        </Pressable>
      ) : (
        <View style={styles.about}>{about}</View>
      )}
      <IconButton
        icon="download-outline-rounded"
        label={`${t('viajud.action.download')} · ${name}`}
        loading={sharing}
        onPress={async () => {
          setSharing(true)
          await shareCaseFile(file)
          setSharing(false)
        }}
      />
    </View>
  )
}

function Line() {
  const styles = useStyles()
  return (
    <View style={styles.line}>
      <Separator />
    </View>
  )
}

const ICON = 36

const useStyles = createStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: space(2) },
  pressed: { backgroundColor: greyFill(colors) },
  about: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 60,
    paddingLeft: space(4),
    paddingVertical: space(2)
  },
  text: { flex: 1, minWidth: 0 },
  // From where the names begin.
  line: { paddingLeft: space(4) + ICON + space(3), paddingRight: space(4) }
}))
