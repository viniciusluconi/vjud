import { Component, type ReactNode } from 'react'

import { t } from '@/i18n'
import { Button } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { Screen } from '@/ui/Screen'
import { Centered, EmptyState } from '@/ui/states'

/** ScreenBoundary keeps a screen that broke from taking the others with it. */
export class ScreenBoundary extends Component<{ children: ReactNode }, { broken: boolean }> {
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
      action={
        <Button size="sm" variant="outline" label={t('viajud.action.tryAgain')} onPress={onRetry} />
      }
    />
  </Centered>
)
