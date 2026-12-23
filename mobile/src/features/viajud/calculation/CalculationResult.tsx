import type { ReactNode, Ref } from 'react'
import { View, type HostInstance } from 'react-native'

import type { CalculationResult as Result } from '@/api/types/calculo'
import type { CaseFile } from '@/api/types/viajud'
import { t } from '@/i18n'
import { isoDayToBR, splitCriterion } from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Card, NoteBox, Separator } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { FileRows } from '../case/FileRows'
import { Fact } from '../components/case'
import { money, number } from '../format'
import { Part } from './parts'

interface Props {
  result: Result
  /** The statement's PDF and DOCX, when they were made. */
  files: CaseFile[]
  titleRef: Ref<HostInstance>
}

/** CalculationResult is the updated debt: the files, the warnings, each amount and the totals. */
export function CalculationResult({ result, files, titleRef }: Props) {
  const styles = useStyles()
  const until = isoDayToBR(result.parametros.data_calculo)
  return (
    <View style={styles.parts}>
      <View ref={titleRef} accessible accessibilityRole="header" style={styles.title}>
        <Text size="xl" weight="bold">
          {t('viajud.calc.result')}
        </Text>
      </View>
      {files.length ? (
        <Card flush>
          <FileRows files={files} />
        </Card>
      ) : null}
      {result.avisos.length ? (
        <NoteBox tone="warning">
          {result.avisos.map((warning, index) => (
            <Text key={index} relaxed>
              {warning}
            </Text>
          ))}
        </NoteBox>
      ) : null}
      <Facts result={result} />
      <Instalments result={result} until={until} />
      {result.abatimentos.length ? <Payments payments={result.abatimentos} /> : null}
      <Totals result={result} until={until} />
    </View>
  )
}

function Facts({ result: { parametros, criterios_texto: criteria } }: { result: Result }) {
  const styles = useStyles()
  const facts = [
    { label: t('viajud.calc.caseNumber'), value: parametros.autos },
    { label: t('viajud.calc.creditor'), value: parametros.credor },
    { label: t('viajud.calc.debtor'), value: parametros.devedor },
    ...criteria.map(splitCriterion)
  ].filter(({ value }) => value)
  return (
    <Card>
      <View style={styles.facts}>
        {facts.map(({ label, value }) => (
          <Fact key={label + value} label={label}>
            {value}
          </Fact>
        ))}
      </View>
    </Card>
  )
}

/** Lines is a block with a row of the web's table: its name and its cells. */
function Lines({ title, children }: { title?: string; children: ReactNode }) {
  const styles = useStyles()
  return (
    <Card>
      <View style={styles.lines}>
        {title ? (
          <Text size="base" weight="semibold" style={styles.name}>
            {title}
          </Text>
        ) : null}
        {children}
      </View>
    </Card>
  )
}

/** Line is a cell of the web's table: the column's name and the value. */
function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const styles = useStyles()
  const weight = strong ? 'medium' : 'normal'
  return (
    <View style={styles.line} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text weight={weight} color={strong ? 'foreground' : 'mutedForeground'} style={styles.label}>
        {label}
      </Text>
      <Text weight={weight} tabular align="right" style={styles.value}>
        {value}
      </Text>
    </View>
  )
}

function Instalments({ result, until }: { result: Result; until: string }) {
  const { parcelas, totais_parcelas: totals, rotulo_juros: interestLabel } = result
  return (
    <Part title={t('viajud.calc.instalments')}>
      {parcelas.map((row, index) => (
        <Lines key={index} title={`${index + 1}. ${row.descricao}`}>
          <Line label={t('globals.terms.date')} value={isoDayToBR(row.data)} />
          <Line label={t('viajud.calc.original')} value={number(row.valor)} />
          <Line label={t('viajud.calc.corrected')} value={number(row.valor_corrigido)} />
          <Line label={interestLabel} value={number(row.juros_valor)} />
          <Line
            label={t('viajud.calc.interestPeriod')}
            value={
              row.juros_desde
                ? t('viajud.deadline.range', { from: isoDayToBR(row.juros_desde), to: until })
                : t('viajud.calc.noInterest')
            }
          />
          <Line strong label={t('viajud.total')} value={number(row.total)} />
        </Lines>
      ))}
      <Lines title={t('viajud.calc.totals')}>
        <Line strong label={t('viajud.calc.original')} value={number(totals.valor)} />
        <Line strong label={t('viajud.calc.corrected')} value={number(totals.valor_corrigido)} />
        <Line strong label={interestLabel} value={number(totals.juros_valor)} />
        <Line strong label={t('viajud.total')} value={number(totals.total)} />
      </Lines>
    </Part>
  )
}

function Payments({ payments }: { payments: Result['abatimentos'] }) {
  return (
    <Part title={t('viajud.calc.payments')}>
      {payments.map((row, index) => (
        <Lines key={index} title={row.descricao}>
          <Line label={t('globals.terms.date')} value={isoDayToBR(row.data)} />
          <Line label={t('viajud.calc.paid')} value={number(row.valor)} />
          <Line label={t('viajud.calc.toInterest')} value={number(row.juros)} />
          <Line label={t('viajud.calc.toCapital')} value={number(row.capital)} />
        </Lines>
      ))}
    </Part>
  )
}

/** Totals is how the debt adds up, with the total in large text at the end. */
function Totals({ result, until }: { result: Result; until: string }) {
  const styles = useStyles()
  return (
    <Card>
      <View style={styles.lines}>
        {result.abatimentos.length ? (
          <>
            <Sum label={t('viajud.calc.updatedInstalments')} value={result.bruto} />
            {/* Never minus zero, when no payment was deducted. */}
            <Sum label={t('viajud.calc.updatedPayments')} value={0 - result.abatido} />
            <Separator style={styles.rule} />
          </>
        ) : null}
        <Sum strong label={t('viajud.calc.subtotal')} value={result.subtotal} />
        {result.acrescimos.map((row, index) => (
          <Sum
            key={index}
            label={`${row.descricao} (${number(row.percentual)}%)`}
            value={row.valor}
          />
        ))}
        <Separator style={styles.rule} />
        <View style={[styles.line, styles.total]} accessible>
          <Text size="base" weight="semibold" style={styles.label}>
            {t('viajud.calc.grandTotal')}
          </Text>
          <Text size="2xl" weight="bold" tabular selectable align="right" style={styles.value}>
            {money(result.total)}
          </Text>
        </View>
        <Text size="xs" color="mutedForeground" selectable>
          {t('viajud.calc.inWords', { text: result.placeholders.TOTAL_CALCULO, date: until })}
        </Text>
      </View>
    </Card>
  )
}

function Sum({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  const styles = useStyles()
  const weight = strong ? 'medium' : 'normal'
  return (
    <View style={styles.line} accessible accessibilityLabel={`${label}: ${money(value)}`}>
      <Text weight={weight} style={styles.label}>
        {label}
      </Text>
      <Text weight={weight} tabular align="right" style={styles.value}>
        {money(value)}
      </Text>
    </View>
  )
}

const useStyles = createStyles(() => ({
  parts: { gap: space(6) },
  // Next to what comes first under it.
  title: { marginBottom: -space(3), paddingHorizontal: space(4) },
  facts: { gap: space(2.5) },
  lines: { gap: space(2) },
  name: { marginBottom: space(0.5) },
  // The value goes to the line below when the name would be left with too little room.
  line: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space(4) },
  label: { flexGrow: 1, flexShrink: 1, flexBasis: space(30) },
  value: { marginLeft: 'auto' },
  rule: { marginVertical: space(1) },
  total: { alignItems: 'baseline' }
}))
