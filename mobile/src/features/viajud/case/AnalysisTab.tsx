import { View } from 'react-native'

import type { CaseAnalysis, CaseDetail } from '@/api/types/viajud'
import { t } from '@/i18n'
import { courtDeadline, isoDayToBR, templateName } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card, NoteBox } from '@/ui/Card'
import { copyText } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { Fact, TextList } from '../components/case'
import { money } from '../format'
import { CasePage, type PageFrame } from './CasePage'
import { Records } from './Records'
import { Paragraph, Strong } from './text'

const hasItems = (items: string[] | null | undefined) =>
  (items ?? []).some((text) => String(text).trim())

/** AnalysisTab is what the AI found: what to do and why, until when, about whom and how much is owed. */
export function AnalysisTab({ item, frame }: { item: CaseDetail; frame: PageFrame }) {
  const analysis = item.resultado ?? {}
  const { prazo: deadline, _calculo: calculation } = analysis
  const fromCourt = courtDeadline(item)
  const message = analysis.mensagem_cliente?.trim()
  return (
    <CasePage frame={frame}>
      <Advice analysis={analysis} />
      {hasItems(analysis.documentos_anexar) ? (
        <Card title={t('viajud.analysis.documents')}>
          <TextList items={analysis.documentos_anexar} />
        </Card>
      ) : null}
      {hasItems(analysis.riscos) ? (
        <Card title={t('viajud.analysis.risks')}>
          <TextList items={analysis.riscos} />
        </Card>
      ) : null}
      {hasItems(analysis.observacoes) ? (
        <Card title={t('viajud.analysis.notes')}>
          <TextList items={analysis.observacoes} />
        </Card>
      ) : null}
      {fromCourt || deadline?.termo_final_estimado || deadline?.base_legal ? (
        <Deadline fromCourt={fromCourt} deadline={deadline} />
      ) : null}
      <Sheet analysis={analysis} />
      {calculation ? (
        <Calculation calculation={calculation} sources={analysis.calculo?.fontes} />
      ) : null}
      {message ? <ClientMessage text={message} /> : null}
    </CasePage>
  )
}

function Advice({ analysis }: { analysis: CaseAnalysis }) {
  const styles = useStyles()
  return (
    <Card title={t('viajud.analysis.advice')}>
      <View style={styles.paragraphs}>
        <Text size="base" selectable>
          {analysis.providencia || '—'}
        </Text>
        {analysis.justificativa ? <Paragraph>{analysis.justificativa}</Paragraph> : null}
        {analysis.gerar_peca === false && analysis.motivo_sem_peca ? (
          <NoteBox tone="warning">
            <Paragraph>
              {analysis.depende_do_cliente ? (
                <Strong>{t('viajud.analysis.dependsOnClient')} </Strong>
              ) : null}
              {analysis.motivo_sem_peca}
            </Paragraph>
          </NoteBox>
        ) : null}
        {analysis.ato_pendente ? (
          <Paragraph>
            <Strong>{t('viajud.analysis.pendingAct')} </Strong>
            {analysis.ato_pendente}
          </Paragraph>
        ) : null}
      </View>
    </Card>
  )
}

function Deadline({
  fromCourt,
  deadline = {}
}: {
  /** The court's own date, which comes before the one worked out. */
  fromCourt: string
  deadline: CaseAnalysis['prazo']
}) {
  const styles = useStyles()
  return (
    <Card title={t(fromCourt ? 'viajud.notice.deadline' : 'viajud.analysis.deadline')}>
      <Text size="2xl" weight="bold" tabular selectable>
        {fromCourt || deadline.termo_final_estimado || '—'}
      </Text>
      <View style={styles.lines}>
        {deadline.base_legal ? (
          <Labelled label={t('viajud.analysis.legalBasis')}>{deadline.base_legal}</Labelled>
        ) : null}
        {deadline.contagem ? (
          <Labelled label={t('viajud.analysis.counting')}>{deadline.contagem}</Labelled>
        ) : null}
        {deadline.observacao ? (
          <Text color="mutedForeground" selectable>
            {deadline.observacao}
          </Text>
        ) : null}
        <Text size="xs" color="mutedForeground" style={styles.check}>
          {t(fromCourt ? 'viajud.analysis.courtDeadline' : 'viajud.analysis.checkDeadline')}
        </Text>
      </View>
    </Card>
  )
}

const Labelled = ({ label, children }: { label: string; children: string }) => (
  <Text selectable>
    <Text color="mutedForeground">{label} </Text>
    {children}
  </Text>
)

/** Sheet is who the case is about and where it stands. */
function Sheet({ analysis }: { analysis: CaseAnalysis }) {
  const { cliente: client, polo_cliente: side } = analysis
  const facts = [
    [t('viajud.analysis.client'), client && side ? `${client} (${side})` : client],
    [t('viajud.analysis.otherParty'), analysis.parte_contraria],
    [t('viajud.analysis.stage'), analysis.fase],
    [t('viajud.analysis.template'), templateName(analysis.modelo_utilizado)]
  ].filter((fact): fact is [string, string] => Boolean(fact[1]))
  if (!facts.length) return null
  return (
    <Card title={t('viajud.analysis.record')}>
      <Records gap={space(2.5)}>
        {facts.map(([label, value]) => (
          <Fact key={label} label={label}>
            {value}
          </Fact>
        ))}
      </Records>
    </Card>
  )
}

function Calculation({
  calculation,
  sources
}: {
  calculation: NonNullable<CaseAnalysis['_calculo']>
  sources?: string[]
}) {
  const styles = useStyles()
  return (
    <Card title={t('viajud.nav.calculation')}>
      <Text size="xs" color="mutedForeground">
        {t('viajud.analysis.totalUntil', {
          date: isoDayToBR(calculation.parametros?.data_calculo)
        })}
      </Text>
      <Text size="2xl" weight="bold" tabular selectable style={styles.total}>
        {money(calculation.total)}
      </Text>
      <TextList items={calculation.criterios_texto} />
      {sources?.length ? (
        <View style={styles.sources}>
          <Text size="xs" color="mutedForeground">
            {t('viajud.analysis.sources')}
          </Text>
          <TextList items={sources} />
        </View>
      ) : null}
      {calculation.avisos?.length ? (
        <NoteBox tone="warning" style={styles.warnings}>
          {calculation.avisos.map((warning) => (
            <Paragraph key={warning}>{warning}</Paragraph>
          ))}
        </NoteBox>
      ) : null}
    </Card>
  )
}

const ClientMessage = ({ text }: { text: string }) => (
  <Card
    title={t('viajud.analysis.clientMessage')}
    actions={
      <Button
        size="sm"
        variant="outline"
        icon="content-copy-outline-rounded"
        label={t('globals.terms.copy')}
        onPress={() => void copyText(text, t('viajud.toast.messageCopied'))}
      />
    }
  >
    <Paragraph>{text}</Paragraph>
  </Card>
)

const useStyles = createStyles(() => ({
  paragraphs: { gap: space(3) },
  lines: { gap: space(1.5), marginTop: space(2) },
  check: { marginTop: space(0.5) },
  total: { marginBottom: space(2) },
  sources: { gap: space(1), marginTop: space(3) },
  warnings: { marginTop: space(3) }
}))
