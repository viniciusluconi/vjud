import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FullWindowOverlay } from 'react-native-screens'

import { t } from '@/i18n'
import { restoreSession, retryRestore, signOut } from '@/session'
import { lockKind, unlock, useLock } from '@/session/lock'
import { useSession } from '@/session/store'
import { createStyles, space, useTheme } from '@/theme'
import { Button } from '@/ui/Button'
import { confirm } from '@/ui/menus'
import { OverlayHost } from '@/ui/overlay'
import { Spinner } from '@/ui/Spinner'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'

const MARK = {
  light: require('../../../assets/images/abertura.png'),
  dark: require('../../../assets/images/abertura-escura.png')
}
const MARK_SIZE = 112

/** Gate is what the person sees before the app opens: the saved session being read, or waiting for Face ID. */
export function Gate() {
  const { status, notice } = useSession()
  return (
    <Cover>
      {status === 'locked' ? (
        <Locked onUnlock={restoreSession} />
      ) : notice ? (
        <>
          <ErrorState error={notice} onRetry={() => void retryRestore()} />
          <Leave />
        </>
      ) : (
        <Waiting />
      )}
    </Cover>
  )
}

const PATIENCE_MS = 1000

/** Waiting shows that something is going on, but only when the server takes long to answer. */
function Waiting() {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), PATIENCE_MS)
    return () => clearTimeout(timer)
  }, [])
  return late ? <Spinner size={24} /> : null
}

/** LockCover hides the app when it comes back after a while, until Face ID says who is there. */
export function LockCover() {
  const locked = useLock((state) => state.locked)
  if (!locked) return null
  const cover = (
    <View style={StyleSheet.absoluteFill}>
      <Cover>
        <Locked onUnlock={unlock} />
      </Cover>
    </View>
  )
  // On iOS only a window of its own covers a screen presented as a modal.
  return Platform.OS === 'ios' ? <FullWindowOverlay>{cover}</FullWindowOverlay> : cover
}

/** Cover repeats the opening image, so the app opens without a jump. */
function Cover({ children }: { children?: React.ReactNode }) {
  const styles = useStyles()
  const { scheme } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={styles.cover}>
      <Image source={MARK[scheme]} style={styles.mark} contentFit="contain" />
      <View style={[styles.bottom, { paddingBottom: insets.bottom + space(6) }]}>{children}</View>
      <OverlayHost />
    </View>
  )
}

function Locked({ onUnlock }: { onUnlock: () => Promise<void> }) {
  const styles = useStyles()
  const [kind, setKind] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)

  const ask = async () => {
    setAsking(true)
    try {
      await onUnlock()
    } finally {
      setAsking(false)
    }
  }

  useEffect(() => {
    void lockKind().then(setKind)
  }, [])

  return (
    <View style={styles.box}>
      <Text size="lg" weight="semibold" align="center" accessibilityRole="header">
        {t('app.lock.title')}
      </Text>
      <Text color="mutedForeground" align="center">
        {t('app.lock.description', { kind: kind ?? t('app.lock.anyKind') })}
      </Text>
      <Button block label={t('app.lock.unlock')} loading={asking} onPress={() => void ask()} />
      <Leave />
    </View>
  )
}

/** Leave gives a way out to who cannot open the session here any more. */
function Leave() {
  const leave = async () => {
    const sure = await confirm({
      title: t('app.lock.leaveTitle'),
      description: t('app.lock.leaveDescription'),
      action: t('navigation.logout'),
      variant: 'destructive'
    })
    if (sure) await signOut()
  }
  return <Button variant="link" label={t('app.lock.leave')} onPress={() => void leave()} />
}

const useStyles = createStyles((colors) => ({
  cover: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background
  },
  mark: { width: MARK_SIZE, height: MARK_SIZE },
  bottom: {
    position: 'absolute',
    left: space(6),
    right: space(6),
    bottom: 0,
    alignItems: 'center'
  },
  box: { alignSelf: 'stretch', maxWidth: 384, gap: space(3), alignItems: 'center' }
}))
