import { Component, type ReactNode } from 'react'

import { t } from '@/i18n'
import { useAgent } from '@/session/store'
import { Button } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { InSheet, Screen } from '@/ui/Screen'
import { Centered, EmptyState } from '@/ui/states'
import { mayOpen, screens } from './screens'

/** ScreenFrame is around every screen over the tabs, wherever it was opened from: only who may sees it. */
export function ScreenFrame({ name, children }: { name: string; children: ReactNode }) {
  const { needs, options } = screens[name] ?? {}
  const permissions = useAgent()?.permissions
  return (
    <InSheet value={options?.presentation === 'modal'}>
      <ScreenBoundary>
        {mayOpen(needs, permissions) ? (
          children
        ) : (
          <Screen header={<Header title="" leave={options?.presentation ? 'close' : 'back'} />}>
            <Centered>
              <EmptyState
                icon="lock-outline-rounded"
                title={t('status.deniedPermission')}
                description={t('app.state.deniedDescription')}
              />
            </Centered>
          </Screen>
        )}
      </ScreenBoundary>
    </InSheet>
  )
}

/** ScreenBoundary keeps a screen that broke from taking the others with it. */
class ScreenBoundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }

  static getDerivedStateFromError = () => ({ broken: true })

  override render() {
    if (!this.state.broken) return this.props.children
    return (
      <Screen header={<Header title="" leave="back" />}>
        <BrokenScreen onRetry={() => this.setState({ broken: false })} />
      </Screen>
    )
  }
}

export const BrokenScreen = ({ onRetry }: { onRetry: () => void }) => (
  <Centered>
    <EmptyState
      icon="error-outline-rounded"
      title={t('globals.messages.somethingWentWrong')}
      description={t('app.error.crash')}
      action={<Button variant="outline" label={t('viajud.action.tryAgain')} onPress={onRetry} />}
    />
  </Centered>
)
