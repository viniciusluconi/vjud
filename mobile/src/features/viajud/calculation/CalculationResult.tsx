import type { Ref } from 'react'
import { View, type HostInstance } from 'react-native'

import type { CalculationResult as Result } from '@/api/types/calculo'
import type { CaseFile } from '@/api/types/viajud'
import { t } from '@/i18n'
import { isoDayToBR, splitCriterion } from '@/shared/viajud'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Card, NoteBox } from '@/ui/Card'
import { Text } from '@/ui/Text'
import { Fact, FileList } from '../components/case'
import { money, number } from '../format'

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
    <Card>
      <View style={styles.blocks}>
        <View ref={titleRef} accessible accessibilityRole="header">
          <Text size="base" weight="semibold">
            {t('viajud.calc.result')}
          </Text>
        </View>
        {files.length ? (
          <View>
            <FileList files={files} />
          </View>
        ) : null}
        {result.avisos.length ? (
          <NoteBox tone="warning">
            {result.avisos.map((warning, index) => (
              <Text key={index} style={styles.relaxed}>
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
    </Card>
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
    <View style={styles.facts}>
      {facts.map(({ label, value }) => (
        <Fact key={label + value} label={label}>
          {value}
        </Fact>
      ))}
    </View>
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
  const styles = useStyles()
  const { parcelas, totais_parcelas: totals, rotulo_juros: interestLabel } = result
  return (
    <View style={styles.frame}>
      {parcelas.map((row, index) => (
        <View key={index} style={[styles.row, index > 0 && styles.rowLine]}>
          <View style={styles.rowTitle}>
            <Text color="mutedForeground" tabular>
              {index + 1}
            </Text>
            <Text weight="medium" style={styles.fill}>
              {row.descricao}
            </Text>
          </View>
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
        </View>
      ))}
      <View style={[styles.row, styles.totals]}>
        <Text weight="bold">{t('viajud.calc.totals')}</Text>
        <Line strong label={t('viajud.calc.original')} value={number(totals.valor)} />
        <Line strong label={t('viajud.calc.corrected')} value={number(totals.valor_corrigido)} />
        <Line strong label={interestLabel} value={number(totals.juros_valor)} />
        <Line strong label={t('viajud.total')} value={number(totals.total)} />
      </View>
    </View>
  )
}

function Payments({ payments }: { payments: Result['abatimentos'] }) {
  const styles = useStyles()
  return (
    <View style={styles.group}>
      <Text weight="semibold" accessibilityRole="header">
        {t('viajud.calc.payments')}
      </Text>
      <View style={styles.frame}>
        {payments.map((row, index) => (
          <View key={index} style={[styles.row, index > 0 && styles.rowLine]}>
            {row.descricao ? <Text weight="medium">{row.descricao}</Text> : null}
            <Line label={t('globals.terms.date')} value={isoDayToBR(row.data)} />
            <Line label={t('viajud.calc.paid')} value={number(row.valor)} />
            <Line label={t('viajud.calc.toInterest')} value={number(row.juros)} />
            <Line label={t('viajud.calc.toCapital')} value={number(row.capital)} />
          </View>
        ))}
      </View>
    </View>
  )
}

function Totals({ result, until }: { result: Result; until: string }) {
  const styles = useStyles()
  return (
    <View style={styles.group}>
      <View style={styles.sums}>
        {result.abatimentos.length ? (
          <>
            <Sum label={t('viajud.calc.updatedInstalments')} value={result.bruto} />
            {/* Never minus zero, when no payment was deducted. */}
            <Sum label={t('viajud.calc.updatedPayments')} value={0 - result.abatido} />
          </>
        ) : null}
        <View style={styles.subtotal}>
          <Sum strong label={t('viajud.calc.subtotal')} value={result.subtotal} />
        </View>
        {result.acrescimos.map((row, index) => (
          <Sum
            key={index}
            label={`${row.descricao} (${number(row.percentual)}%)`}
            value={row.valor}
          />
        ))}
      </View>
      <View style={styles.total} accessible>
        <Text weight="semibold" style={styles.label}>
          {t('viajud.calc.grandTotal')}
        </Text>
        <Text size="xl" weight="bold" tabular selectable align="right" style={styles.value}>
          {money(result.total)}
        </Text>
      </View>
      <Text size="xs" color="mutedForeground" selectable>
        {t('viajud.calc.inWords', { text: result.placeholders.TOTAL_CALCULO, date: until })}
      </Text>
    </View>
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

const useStyles = createStyles((colors) => ({
  blocks: { gap: space(5) },
  relaxed: { lineHeight: 22 },
  facts: { gap: space(2.5) },
  frame: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden'
  },
  row: { gap: space(1.5), paddingHorizontal: space(3), paddingVertical: space(3) },
  rowLine: { borderTopWidth: 1, borderTopColor: withAlpha(colors.border, 0.6) },
  rowTitle: { flexDirection: 'row', gap: space(2) },
  fill: { flex: 1 },
  totals: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: withAlpha(colors.muted, 0.4)
  },
  // The value goes to the line below when the name would be left with too little room.
  line: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space(4) },
  label: { flexGrow: 1, flexShrink: 1, flexBasis: space(30) },
  value: { marginLeft: 'auto' },
  group: { gap: space(2) },
  sums: { gap: space(1.5) },
  subtotal: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space(1.5) },
  total: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: space(4),
    paddingHorizontal: space(3.5),
    paddingVertical: space(3),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.accent
  }
}))
