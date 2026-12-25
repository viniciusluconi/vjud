import { View } from 'react-native'

import type { JunoFile } from '@/api/types/juno'
import { useScreenQuery } from '@/api/useScreenQuery'
import { openFile } from '@/features/arquivos/files'
import { openMedia } from '@/features/arquivos/media'
import { t } from '@/i18n'
import { shortDay } from '@/lib/dates'
import { createStyles, space } from '@/theme'
import { Header } from '@/ui/Header'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { SectionList } from '@/ui/scroll'
import { Centered, EmptyState, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { documentDetails, filePath, isMedia } from '../atendimento/conversa/attachments'
import { DocumentIcon } from '../atendimento/conversa/DocumentCard'
import { inRows } from '../atendimento/detalhes/sharedMedia'
import { FileRow } from '../atendimento/detalhes/SharedRows'
import { SharedTile } from '../atendimento/detalhes/SharedTile'
import { LoadingTiles, TileRow, useTiles } from '../atendimento/detalhes/Tiles'
import { filesQuery } from './chat'
import { mediaItem } from './media'
import { showInChat } from './wanted'

const NONE: JunoFile[] = []

/** FilesScreen lists what the person sent to Juno: the photos and videos, then the documents, the newest first. */
export function FilesScreen() {
  const styles = useStyles()
  const { columns, size } = useTiles()
  const { data, error, isError, refetch } = useScreenQuery(filesQuery)
  const refreshControl = usePullToRefresh(refetch)
  const retry = () => void refetch()
  const files = data ?? NONE
  const media = files.filter(isMedia)
  const documents = files.filter((file) => !isMedia(file))
  const sections = [
    { kind: 'media' as const, data: inRows(media, columns) },
    { kind: 'documents' as const, data: inRows(documents, 1) }
  ].filter((section) => section.data.length)

  /** The viewer goes from the oldest to the newest. */
  const open = (file: JunoFile) => {
    const gallery = media.toReversed()
    openMedia(
      gallery.map((item) => mediaItem(item)),
      gallery.indexOf(file)
    )
  }

  return (
    <Screen background="background" header={<Header title={t('juno.files')} leave="back" />}>
      {data ? (
        <SectionList
          sections={sections}
          keyExtractor={([first]) => first!.uuid}
          renderItem={({ item: row, section: { kind } }) =>
            kind === 'media' ? (
              <TileRow>
                {row.map((file) => (
                  <SharedTile key={file.uuid} file={file} size={size} onPress={() => open(file)} />
                ))}
              </TileRow>
            ) : (
              <SentDocument file={row[0]!} />
            )
          }
          renderSectionHeader={({ section: { kind } }) =>
            kind === 'documents' && media.length ? (
              <Text size="base" weight="semibold" accessibilityRole="header" style={styles.title}>
                {t('conversation.sidebar.docsTab')}
              </Text>
            ) : null
          }
          stickySectionHeadersEnabled={false}
          refreshControl={refreshControl}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            isError ? (
              <View style={styles.error}>
                <ErrorNote error={error} onRetry={retry} />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <EmptyState icon="perm-media-outline-rounded" title={t('juno.noFiles')} />
            </View>
          }
        />
      ) : isError ? (
        <Centered>
          <ErrorState error={error} onRetry={retry} />
        </Centered>
      ) : (
        <LoadingTiles />
      )}
    </Screen>
  )
}

const SentDocument = ({ file }: { file: JunoFile }) => {
  const { name, created_at: sent, message_uuid: message } = file
  return (
    <FileRow
      leading={<DocumentIcon name={name} />}
      title={name}
      detail={documentDetails(file)}
      sent={shortDay(sent)}
      onPress={() => openFile({ name, path: filePath(file) })}
      onShow={() => message && showInChat(message)}
    />
  )
}

const useStyles = createStyles(() => ({
  list: { flexGrow: 1, paddingBottom: space(4) },
  title: { paddingHorizontal: space(4), paddingTop: space(4), paddingBottom: space(2) },
  error: { paddingHorizontal: space(4), paddingVertical: space(2) },
  empty: { flexGrow: 1, justifyContent: 'center' }
}))
