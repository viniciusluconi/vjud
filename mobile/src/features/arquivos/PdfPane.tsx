import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { t } from '@/i18n'
import { createStyles, space, useTheme } from '@/theme'
import { useArea } from '@/ui/area'
import { Glass } from '@/ui/Glass'
import { confirmWithText } from '@/ui/menus'
import { Loading } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { PdfReader, type PdfFailure, type PdfReaderRef } from '../../../modules/visualizador'

interface Props {
  ref: Ref<PdfReaderRef>
  file: string
  onLoad: () => void
  onFail: (reason: PdfFailure) => void
}

/** How tall the page number is, and how far from the end of the screen and from the pages over it. */
const NUMBER = 44
const AROUND = space(2)

/** PdfPane is a PDF with the page being read, which also takes to another one. */
export function PdfPane({ ref, file, onLoad, onFail }: Props) {
  const styles = useStyles()
  const { scheme, colors } = useTheme()
  const { top, bottom, onList } = useArea()
  const reader = useRef<PdfReaderRef>(null)
  const [pages, setPages] = useState(0)
  const [page, setPage] = useState(1)

  useImperativeHandle(ref, () => ({
    goTo: async (target) => reader.current?.goTo(target),
    find: async () => reader.current?.find()
  }))
  // The pages are a list of the iPhone's: they fade as they go behind the bar.
  useEffect(() => onList?.(), [onList])

  const choosePage = async () => {
    const text = await confirmWithText({
      title: t('app.file.goToPage'),
      action: t('app.file.go'),
      field: {
        label: t('conversation.document.pageNumber'),
        placeholder: t('app.file.pageRange', { pages }),
        numeric: true
      }
    })
    const target = Number(text)
    if (text && Number.isInteger(target)) {
      await reader.current?.goTo(Math.min(Math.max(1, target), pages))
    }
  }

  return (
    <View style={styles.fill}>
      <PdfReader
        ref={reader}
        file={file}
        surface={scheme === 'dark' ? colors.background : colors.muted}
        covered={{ top, bottom: bottom + (pages > 1 ? NUMBER + 2 * AROUND : 0) }}
        style={StyleSheet.absoluteFill}
        onLoad={(count) => {
          setPages(count)
          onLoad()
        }}
        onFail={onFail}
        onPage={setPage}
      />
      {pages ? null : (
        <View style={styles.loading}>
          <Loading />
        </View>
      )}
      {pages > 1 ? (
        <Pressable
          onPress={() => void choosePage()}
          accessibilityRole="button"
          accessibilityLabel={t('globals.messages.pageNofTotal', { page, total: pages })}
          accessibilityHint={t('app.file.goToPage')}
          style={[styles.place, { bottom: bottom + AROUND }]}
        >
          <Glass interactive style={styles.number}>
            <Text weight="semibold" tabular>
              {page}
            </Text>
            <Text color="mutedForeground" tabular>
              / {pages}
            </Text>
          </Glass>
        </Pressable>
      ) : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  fill: { flex: 1 },
  loading: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
  place: { position: 'absolute', alignSelf: 'center' },
  number: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1),
    minWidth: 72,
    minHeight: NUMBER,
    paddingHorizontal: space(4)
  }
}))
