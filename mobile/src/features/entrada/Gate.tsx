import { useEffect, useState, type ReactNode } from 'react'
import { Alert, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FullWindowOverlay } from 'react-native-screens'

import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { restoreSession, retryRestore, signOut } from '@/session'
import { lockKind, unlock, useLock } from '@/session/lock'
import { useSession } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { AppMark } from './AppMark'

/** Gate is what the person sees before the app opens: the saved session being read, or waiting for Face ID. */
export function Gate() {
  const { status, notice } = useSession()
  if (status === 'locked') return <Locked onUnlock={restoreSession} />
  if (!notice) return <Waiting />
  return (
    <Cover title={t('app.state.errorTitle')} description={notice}>
      <Button
        block
        size="lg"
        label={t('viajud.action.tryAgain')}
        onPress={() => void retryRestore()}
      />
      <Leave />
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
  return <Cover>{late ? <Spinner size={24} color="mutedForeground" /> : null}</Cover>
}

/** LockCover hides the app when it comes back after a while, until Face ID says who is there. */
export function LockCover() {
  const locked = useLock((state) => state.locked)
  if (!locked) return null
  const cover = (
    <View style={StyleSheet.absoluteFill}>
      <Locked onUnlock={unlock} />
    </View>
  )
  // On iOS only a window of its own covers a screen presented as a modal.
  return Platform.OS === 'ios' ? <FullWindowOverlay>{cover}</FullWindowOverlay> : cover
}

const MARK = 112

/** Cover repeats the opening image, so the app opens without a jump. What it says goes under it. */
function Cover({
  title,
  description,
  children
}: {
  title?: string
  description?: string
  /** What can be done, at the end of the screen. */
  children?: ReactNode
}) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  return (
    <View style={styles.cover}>
      <View style={styles.half} />
      <AppMark size={MARK} />
      <View style={styles.half}>
        {/* A long text in large letters does not reach the buttons. */}
        <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.text}>
          {title ? (
            <>
              <Text size="xl" weight="bold" align="center" accessibilityRole="header">
                {title}
              </Text>
              <Text size="base" color="mutedForeground" align="center">
                {description}
              </Text>
            </>
          ) : null}
        </ScrollView>
        <View style={[styles.end, { paddingBottom: insets.bottom + space(2) }]}>{children}</View>
      </View>
    </View>
  )
}

const KIND_ICON: Record<string, IconName | undefined> = {
  'Face ID': 'frame-person-outline-rounded',
  'Touch ID': 'fingerprint-rounded'
}

function Locked({ onUnlock }: { onUnlock: () => Promise<void> }) {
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
    <Cover
      title={t('app.lock.title')}
      description={t('app.lock.description', { kind: kind ?? t('app.lock.anyKind') })}
    >
      <Button
        block
        size="lg"
        icon={KIND_ICON[kind ?? '']}
        label={t('app.lock.unlock')}
        loading={asking}
        onPress={() => void ask()}
      />
      <Leave />
    </Cover>
  )
}

/** Leave gives a way out to who cannot open the session here any more. */
function Leave() {
  // The lock covers the app from a window of its own, where only the iPhone's alert opens.
  const ask = () =>
    Alert.alert(t('app.lock.leaveTitle'), t('app.lock.leaveDescription'), [
      { text: t('globals.messages.cancel'), style: 'cancel' },
      { text: t('navigation.logout'), style: 'destructive', onPress: () => void signOut() }
    ])
  return <Button variant="ghost" label={t('app.lock.leave')} onPress={ask} />
}

const useStyles = createStyles((colors) => ({
  cover: { flex: 1, alignItems: 'center', backgroundColor: colors.background },
  // As much over the image as under it, which leaves it in the middle of the screen.
  half: { flex: 1, alignSelf: 'stretch' },
  text: { gap: space(1), paddingHorizontal: space(8), paddingTop: space(3) },
  end: { alignItems: 'center', gap: space(2), paddingHorizontal: space(4), paddingTop: space(2) }
}))
