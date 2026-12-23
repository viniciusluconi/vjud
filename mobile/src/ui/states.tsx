import type { UseInfiniteQueryResult, UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ScrollView, View } from 'react-native'

import { errorMessage, isOffline } from '@/api/errors'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { useNetwork } from '@/realtime/network'
import { createStyles, space } from '@/theme'
import { useAnnounce } from './announce'
import { Button } from './Button'
import { NoteBox } from './Card'
import { Loading, Spinner } from './Spinner'
import { Text } from './Text'

interface EmptyProps {
  icon: IconName
  title: string
  description?: string
  action?: ReactNode
}

/** EmptyState says that there is nothing here, and what to do about it. */
export function EmptyState({ icon, title, description, action }: EmptyProps) {
  const styles = useStyles()
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={32} color="mutedForeground" style={styles.icon} />
      <Text weight="semibold" align="center">
        {title}
      </Text>
      {description ? (
        <Text color="mutedForeground" align="center">
          {description}
        </Text>
      ) : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  )
}

/** ErrorState takes the place of what could not be loaded, and offers to try again. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const online = useNetwork((state) => state.online)
  const offline = !online || isOffline(error)
  return (
    <EmptyState
      icon={offline ? 'wifi-off-rounded' : 'error-outline-rounded'}
      title={offline ? t('globals.messages.noInternetConnection') : t('app.state.errorTitle')}
      description={offline ? t('app.state.offlineDescription') : errorMessage(error)}
      action={
        onRetry ? (
          <Button
            size="sm"
            variant="outline"
            label={t('viajud.action.tryAgain')}
            onPress={onRetry}
          />
        ) : undefined
      }
    />
  )
}

/** ErrorNote says, over what was already loaded, that the last update failed. */
export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const text = errorMessage(error)
  useAnnounce(text)
  if (!text) return null
  return (
    <NoteBox tone="error">
      <Text>{text}</Text>
      {onRetry ? (
        <Button size="sm" variant="outline" label={t('viajud.action.tryAgain')} onPress={onRetry} />
      ) : null}
    </NoteBox>
  )
}

/**
 * QueryView shows what a query has: loading, the error with a way to try again, or the content. Content
 * already loaded stays on the screen when an update fails.
 */
export function QueryView<T>({
  query,
  children
}: {
  query: UseQueryResult<T>
  children: (data: T) => ReactNode
}) {
  if (query.data !== undefined) return children(query.data)
  if (query.isError) {
    return (
      <Centered>
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      </Centered>
    )
  }
  return <Loading />
}

/** ListEnd goes under the last row of a list that brings more as it is scrolled. */
export function ListEnd({ query }: { query: UseInfiniteQueryResult }) {
  const styles = useStyles()
  if (query.isFetchingNextPage)
    return (
      <View style={styles.more}>
        <Spinner size={20} color="mutedForeground" />
      </View>
    )
  if (!query.isFetchNextPageError) return null
  return (
    <View style={styles.more}>
      <ErrorNote error={query.error} onRetry={() => void query.fetchNextPage()} />
    </View>
  )
}

/** Centered puts a state in the middle of the screen, and still scrolls when the text is large. */
export function Centered({ children }: { children: ReactNode }) {
  const styles = useStyles()
  return (
    <ScrollView contentContainerStyle={styles.centered} alwaysBounceVertical={false}>
      {children}
    </ScrollView>
  )
}

const useStyles = createStyles(() => ({
  empty: {
    alignItems: 'center',
    gap: space(1.5),
    paddingHorizontal: space(6),
    paddingVertical: space(10)
  },
  icon: { opacity: 0.5, marginBottom: space(1) },
  action: { marginTop: space(2) },
  centered: { flexGrow: 1, justifyContent: 'center' },
  more: { alignItems: 'center', paddingVertical: space(3) }
}))
