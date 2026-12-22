import { t } from '@/i18n'
import { EmptyState } from '@/ui/states'
import { useViajudAgent } from '../agent'

/** NoCourt says that no court has an access yet. It is registered on the web, by a manager. */
export function NoCourt() {
  const { canManage } = useViajudAgent()
  return (
    <EmptyState
      icon="account-balance-outline-rounded"
      title={t('viajud.home.noCourt')}
      description={canManage ? t('app.viajud.courtAccess') : t('viajud.home.noCourtDescription')}
    />
  )
}
