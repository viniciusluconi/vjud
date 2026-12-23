import type { ViajudHome } from '@/api/types/viajud'
import { t } from '@/i18n'
import { Group } from '@/ui/rows'
import { NumbersTable } from './NumbersTable'
import { Section } from './Section'

type People = NonNullable<ViajudHome['cumpridas']['equipe']>

/** Team is what each person settled. The server only sends it to managers. */
export function Team({ people }: { people: People }) {
  return (
    <Section title={t('viajud.home.team')}>
      <Group footer={t('viajud.home.managersOnly')}>
        <NumbersTable
          head={[
            t('globals.terms.name'),
            t('globals.terms.today'),
            t('viajud.home.inWeek'),
            t('viajud.home.inMonth')
          ]}
          widths={[6, 1.7, 3.2, 2.3]}
          lines={people.map(({ nome, hoje, semana, mes }) => ({
            name: nome,
            numbers: [hoje, semana, mes]
          }))}
        />
      </Group>
    </Section>
  )
}
