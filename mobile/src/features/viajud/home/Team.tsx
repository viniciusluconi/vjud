import type { ViajudHome } from '@/api/types/viajud'
import { t } from '@/i18n'
import { Card } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { NumbersTable } from './NumbersTable'

type People = NonNullable<ViajudHome['cumpridas']['equipe']>

/** Team is what each person settled. The server only sends it to managers. */
export function Team({ people }: { people: People }) {
  return (
    <Card
      flush
      title={t('viajud.home.team')}
      actions={
        <Text size="xs" color="mutedForeground">
          {t('viajud.home.managersOnly')}
        </Text>
      }
    >
      <NumbersTable
        head={[
          t('globals.terms.name'),
          t('globals.terms.today'),
          t('viajud.home.inWeek'),
          t('viajud.home.inMonth')
        ]}
        widths={[4.5, 2, 3.5, 2.5]}
        lines={people.map(({ nome, hoje, semana, mes }) => ({
          name: nome,
          numbers: [hoje, semana, mes]
        }))}
      />
    </Card>
  )
}
