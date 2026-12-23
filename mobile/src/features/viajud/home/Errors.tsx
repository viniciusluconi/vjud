import type { ViajudHome } from '@/api/types/viajud'
import { t } from '@/i18n'
import { useToday } from '@/lib/clock'
import { Group, Row } from '@/ui/rows'
import { stateColor, stateName } from '../components/badges'
import { useCourts } from '../courts'
import { count, when } from '../format'
import { CaseLine } from './CaseLine'
import { Section } from './Section'

/** Errors is the latest cases that went wrong, each with why. */
export function Errors({ home }: { home: ViajudHome }) {
  const today = useToday()
  const { labelOf } = useCourts()
  const { erros: errors, pendentes: pending } = home
  const total = pending.erro?.total ?? 0
  return (
    <Section title={t('viajud.home.errors')}>
      <Group
        icons={!errors.length}
        footer={
          errors.length && total > errors.length
            ? t('viajud.home.latestOf', { shown: errors.length, total: count(total) })
            : undefined
        }
      >
        {errors.length ? (
          errors.map(({ id, numero, sistema, estado, mensagem, atualizado_em }) => {
            const text = mensagem || labelOf(sistema)
            const at = when(atualizado_em, today)
            return (
              <CaseLine
                key={id}
                id={id}
                number={numero}
                lead={stateName(estado)}
                color={stateColor(estado)}
                text={text}
                aside={at}
                label={[numero, stateName(estado), at, text].filter(Boolean).join(', ')}
              />
            )
          })
        ) : (
          <Row icon="check-circle-outline-rounded" title={t('viajud.home.noErrors')} />
        )}
      </Group>
    </Section>
  )
}
