import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { StyleSheet } from 'react-native'

import { isApiError } from '@/api/errors'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { useArea } from '@/ui/area'
import { Button, IconButton } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { Screen } from '@/ui/Screen'
import { Centered, EmptyState, ErrorState } from '@/ui/states'
import { toast } from '@/ui/toast'
import { QuickLook, type PdfReaderRef } from '../../../modules/visualizador'
import { Downloading } from './Downloading'
import { downloadFile, fileKind, shareLocalFile, type FileKind } from './files'
import { useOpenFile, type ServerFile } from './open'
import { PdfPane } from './PdfPane'
import { TextPane } from './TextPane'
import { ViewerTitle } from './ViewerTitle'

/** FileScreen reads a file of the server over the whole screen, and shares it. */
export function FileScreen() {
  const [file] = useState(() => useOpenFile.getState().file)
  if (file) return <Viewer {...file} />
  return (
    <Screen header={<Header leave="close" title="" />}>
      <Centered>
        <EmptyState icon="unknown-document-outline-rounded" title={t('app.file.notFound')} />
      </Centered>
    </Screen>
  )
}

function Viewer({ name, path }: ServerFile) {
  const router = useRouter()
  const pdf = useRef<PdfReaderRef>(null)
  const [progress, setProgress] = useState(0)
  const [searchable, setSearchable] = useState(false)
  // What the first choice could not show goes to the iPhone's own viewer, and what neither can, to other apps.
  const [fallback, setFallback] = useState<FileKind | 'none'>()

  const file = useScreenQuery({
    queryKey: ['arquivo', path],
    queryFn: async ({ signal }) => {
      setProgress(0)
      const uri = await downloadFile({ name, path }, { signal, onProgress: setProgress })
      return { uri, kind: fileKind(uri) }
    },
    // The same address may have another file after a new analysis, so each opening brings it again.
    staleTime: Infinity,
    gcTime: 0
  })
  const uri = file.data?.uri
  const kind = fallback ?? file.data?.kind
  const share = () => uri && void shareLocalFile(uri).catch(toast.error)

  const actions = [
    kind === 'pdf' && searchable && (
      <IconButton
        key="search"
        header
        icon="search-rounded"
        label={t('app.file.search')}
        onPress={() => void pdf.current?.find()}
      />
    ),
    uri && (
      <IconButton
        key="share"
        header
        icon="ios-share-rounded"
        label={t('app.file.share')}
        onPress={share}
      />
    )
  ].filter(Boolean)

  return (
    <Screen
      header={
        <Header
          leave="close"
          title={<ViewerTitle title={name} buttons={actions.length} />}
          actions={actions.length ? actions : null}
        />
      }
    >
      {!uri ? (
        file.isError ? (
          <Centered>
            <Failure error={file.error} onRetry={() => void file.refetch()} />
          </Centered>
        ) : (
          <Downloading fraction={progress} onCancel={() => router.back()} />
        )
      ) : kind === 'pdf' ? (
        <PdfPane
          ref={pdf}
          file={uri}
          onLoad={() => setSearchable(true)}
          // The iPhone's viewer asks for the password.
          onFail={(reason) => setFallback(reason === 'locked' ? 'other' : 'none')}
        />
      ) : kind === 'text' ? (
        <TextPane file={uri} onFail={() => setFallback('other')} />
      ) : kind === 'other' ? (
        <OtherPane file={uri} onFail={() => setFallback('none')} />
      ) : (
        <Centered>
          <EmptyState
            icon="unknown-document-outline-rounded"
            title={t('conversation.document.previewUnavailable')}
            description={t('app.file.openElsewhere')}
            action={<Button icon="ios-share-rounded" label={t('app.file.share')} onPress={share} />}
          />
        </Centered>
      )}
    </Screen>
  )
}

/** OtherPane leaves to the iPhone what only it knows how to draw, such as a document of Word. */
function OtherPane({ file, onFail }: { file: string; onFail: () => void }) {
  const { top, bottom } = useArea()
  return (
    <QuickLook
      file={file}
      covered={{ top, bottom }}
      onFail={onFail}
      style={StyleSheet.absoluteFill}
    />
  )
}

function Failure({ error, onRetry }: { error: Error; onRetry: () => void }) {
  if (isApiError(error) && error.kind === 'notFound') {
    return <EmptyState icon="unknown-document-outline-rounded" title={error.message} />
  }
  return <ErrorState error={error} onRetry={onRetry} />
}
