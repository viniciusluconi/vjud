import { useImperativeHandle, useRef, useState, type Ref } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { createStyles, space, useTheme } from '@/theme'
import { shadows } from '@/theme/effects'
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

/** PdfPane is a PDF with the page being read, which also takes to another one. */
export function PdfPane({ ref, file, onLoad, onFail }: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const reader = useRef<PdfReaderRef>(null)
  const [pages, setPages] = useState(0)
  const [page, setPage] = useState(1)

  useImperativeHandle(ref, () => ({
    goTo: async (target) => reader.current?.goTo(target),
    find: async () => reader.current?.find()
  }))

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
        surface={colors.muted}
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
          style={({ pressed }) => [
            styles.pages,
            { bottom: insets.bottom + space(4) },
            pressed && styles.pressed
          ]}
        >
          <Text weight="medium" tabular>
            {page}
          </Text>
          <Text color="mutedForeground" tabular>
            / {pages}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  fill: { flex: 1 },
  loading: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
  pages: {
    position: 'absolute',
    right: space(4),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1),
    minWidth: 64,
    minHeight: 44,
    paddingHorizontal: space(4),
    borderRadius: 999,
    backgroundColor: colors.card,
    boxShadow: shadows.large
  },
  pressed: { backgroundColor: colors.chatHoverStrong }
}))
