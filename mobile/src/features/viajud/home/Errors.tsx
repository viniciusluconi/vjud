import type { ViajudHome } from '@/api/types/viajud'
import { t } from '@/i18n'
import { Card } from '@/ui/Card'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { CaseStateBadge } from '../components/badges'
import { useCourts } from '../courts'
import { count, when } from '../format'
import { CaseLine } from './CaseLine'

/** Errors is the latest cases that went wrong, each with why. */
export function Errors({ home }: { home: ViajudHome }) {
  const { labelOf } = useCourts()
  const { erros: errors, pendentes: pending } = home
  const total = pending.erro?.total ?? 0
  return (
    <Card
      title={t('viajud.home.errors')}
      actions={
        total > errors.length ? (
          <Text size="xs" color="mutedForeground">
            {t('viajud.home.latestOf', { shown: errors.length, total: count(total) })}
          </Text>
        ) : undefined
      }
    >
      {errors.length ? (
        errors.map((error) => (
          <CaseLine
            key={error.id}
            id={error.id}
            number={error.numero}
            text={error.mensagem || labelOf(error.sistema)}
            aside={
              <Text size="xs" color="mutedForeground" tabular>
                {when(error.atualizado_em)}
              </Text>
            }
            asideBelow={<CaseStateBadge state={error.estado} />}
          />
        ))
      ) : (
        <EmptyState icon="check-circle-outline-rounded" title={t('viajud.home.noErrors')} />
      )}
    </Card>
  )
}
