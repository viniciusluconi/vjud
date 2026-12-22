import type { ReactNode } from 'react'
import { useWindowDimensions, View } from 'react-native'

import type { CalculationForm as Form, CalculationOptions, Criterion } from '@/api/types/calculo'
import { t } from '@/i18n'
import { emptyAddition, emptyInstalment, emptyPayment, ratesOf } from '@/shared/viajud'
import { createStyles, space, withAlpha } from '@/theme'
import { Button, IconButton } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { CheckLine } from '@/ui/controls'
import { DateField } from '@/ui/DateField'
import { Field, Input } from '@/ui/Input'
import { Select } from '@/ui/menus'
import { MAX_FONT_SCALE, Text } from '@/ui/Text'
import { DecimalInput } from './DecimalInput'

/** Changes a value from what it is at that moment: two fields may change before the screen is drawn again. */
type Edit<T> = (edit: (value: T) => T) => void

interface Props {
  options: CalculationOptions
  form: Form
  onEdit: Edit<Form>
}

const PARTIES = ['autos', 'credor', 'devedor'] as const
// As the server reads an emptied rate.
const DEFAULT_RATE = '1'

/** CalculationForm asks for the criteria, for what is owed and paid, and for what is added in the end. */
export function CalculationForm({ options, form, onEdit }: Props) {
  const criterion = options.criterios.find(({ id }) => id === form.criterio)
  const change = (values: Partial<Form>) => onEdit((form) => ({ ...form, ...values }))
  return (
    <>
      <Criteria options={options} criterion={criterion} form={form} onChange={change} />
      <Instalments
        rows={form.parcelas}
        onEdit={(edit) => onEdit((form) => ({ ...form, parcelas: edit(form.parcelas) }))}
        interest={criterion?.juros_anterior !== 'nenhum' || criterion.juros_posterior !== 'nenhum'}
      />
      <Payments
        rows={form.abatimentos}
        onEdit={(edit) => onEdit((form) => ({ ...form, abatimentos: edit(form.abatimentos) }))}
      />
      <Card
        title={t('viajud.calc.additions')}
        actions={
          <AddButton
            label={t('viajud.calc.addPercentage')}
            onPress={() =>
              onEdit((form) => ({ ...form, acrescimos: [...form.acrescimos, emptyAddition()] }))
            }
          />
        }
      >
        <CheckLine
          checked={form.multa}
          onChange={(multa) => change({ multa })}
          label={t('viajud.calc.fine')}
        />
        <CheckLine
          checked={form.honorarios}
          onChange={(honorarios) => change({ honorarios })}
          label={t('viajud.calc.fees')}
        />
        <Percentages
          rows={form.acrescimos}
          onEdit={(edit) => onEdit((form) => ({ ...form, acrescimos: edit(form.acrescimos) }))}
        />
      </Card>
    </>
  )
}

const choices = (options: { id: string; nome: string; descricao?: string }[]) =>
  options.map(({ id, nome, descricao }) => ({ value: id, label: nome, hint: descricao }))

function Criteria({
  options,
  criterion,
  form,
  onChange
}: Omit<Props, 'onEdit'> & {
  criterion: Criterion | undefined
  onChange: (values: Partial<Form>) => void
}) {
  const styles = useStyles()
  const rates = ratesOf(criterion)
  return (
    <Card title={t('viajud.calc.criteria')}>
      <View style={styles.fields}>
        <Field label={t('viajud.calc.interestCriterion')} hint={criterion?.descricao}>
          <Select
            title={t('viajud.calc.interestCriterion')}
            value={form.criterio}
            options={choices(options.criterios)}
            onChange={(criterio) => onChange({ criterio })}
          />
        </Field>
        <Field label={t('viajud.calc.index')}>
          <Select
            title={t('viajud.calc.index')}
            value={form.indice}
            options={choices(options.indices)}
            onChange={(indice) => onChange({ indice })}
          />
        </Field>
        <Field label={t('viajud.calc.indexBefore')}>
          <Select
            title={t('viajud.calc.indexBefore')}
            value={form.indice_anterior}
            options={[
              { value: '', label: t('viajud.calc.sameIndex') },
              ...choices(options.indices)
            ]}
            onChange={(indice_anterior) => onChange({ indice_anterior })}
          />
        </Field>
        <Field label={t('viajud.calc.method')}>
          <Select
            title={t('viajud.calc.method')}
            value={form.metodo_correcao}
            options={choices(options.metodos)}
            onChange={(metodo_correcao) => onChange({ metodo_correcao })}
          />
        </Field>
        <Field label={t('viajud.calc.date')}>
          <DateField
            title={t('viajud.calc.date')}
            value={form.data_calculo}
            onChange={(data_calculo) => onChange({ data_calculo })}
          />
        </Field>
        {rates.before ? (
          <Field label={t(rates.after ? 'viajud.calc.rate' : 'viajud.calc.rateBefore')}>
            <DecimalInput
              value={form.taxa_anterior}
              onChange={(taxa_anterior) => onChange({ taxa_anterior })}
              placeholder={DEFAULT_RATE}
            />
          </Field>
        ) : null}
        {rates.before && rates.after ? (
          <Field label={t('viajud.calc.rateAfter')}>
            <DecimalInput
              value={form.taxa_posterior}
              onChange={(taxa_posterior) => onChange({ taxa_posterior })}
              placeholder={DEFAULT_RATE}
            />
          </Field>
        ) : null}
        {PARTIES.map((party) => (
          <Field key={party} label={t(`viajud.calc.${party}`)}>
            <Input
              value={form[party]}
              onChangeText={(text) => onChange({ [party]: text })}
              autoCorrect={false}
              autoCapitalize={party === 'autos' ? 'none' : 'words'}
            />
          </Field>
        ))}
      </View>
    </Card>
  )
}

// ---------------------------------------------------------------- rows

const changeRow =
  <Row,>(at: number, values: Partial<Row>) =>
  (rows: Row[]) =>
    rows.map((row, index) => (index === at ? { ...row, ...values } : row))

const removeRow =
  (at: number) =>
  <Row,>(rows: Row[]) =>
    rows.filter((_, index) => index !== at)

const AddButton = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Button size="sm" variant="outline" icon="add-rounded" label={label} onPress={onPress} />
)

/** RowBox is one line of the calculation: its number, the button that removes it and its fields. */
function RowBox({
  title,
  removeLabel,
  onRemove,
  first,
  children
}: {
  title: string
  removeLabel: string
  onRemove: () => void
  /** Without the line that splits it from what is above. */
  first?: boolean
  children: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={[styles.row, !first && styles.rowLine]}>
      <View style={styles.rowTitle}>
        <Text weight="medium" color="mutedForeground">
          {title}
        </Text>
        <IconButton
          size="icon-sm"
          icon="close-rounded"
          label={removeLabel}
          onPress={onRemove}
          style={styles.remove}
        />
      </View>
      {children}
    </View>
  )
}

const HALF_WIDTH = 140

/** Half shares its line with another one, or takes it all when the iPhone's text is large. */
function Half({ children }: { children?: ReactNode }) {
  const styles = useStyles()
  const { fontScale } = useWindowDimensions()
  // The text itself stops growing there: more than that would be wider than the card.
  const width = HALF_WIDTH * Math.min(fontScale, MAX_FONT_SCALE)
  return <View style={[styles.half, { flexBasis: width }]}>{children}</View>
}

function Instalments({
  rows,
  onEdit,
  interest
}: {
  rows: Form['parcelas']
  onEdit: Edit<Form['parcelas']>
  /** Whether the criterion has interest. */
  interest: boolean
}) {
  const styles = useStyles()
  return (
    <Card
      title={t('viajud.calc.instalments')}
      actions={
        <AddButton
          label={t('viajud.calc.addInstalment')}
          onPress={() => onEdit((rows) => [...rows, emptyInstalment()])}
        />
      }
    >
      {rows.map((row, index) => {
        const change = (values: Partial<typeof row>) => onEdit(changeRow(index, values))
        const noDate = interest && row.valor.trim() && !row.juros_desde && !row.sem_juros
        return (
          <RowBox
            key={index}
            title={t('app.calc.instalment', { number: index + 1 })}
            removeLabel={t('viajud.calc.removeInstalment', { number: index + 1 })}
            first={index === 0}
            // There is always at least one.
            onRemove={() =>
              onEdit((rows) => (rows.length > 1 ? removeRow(index)(rows) : [emptyInstalment()]))
            }
          >
            <Field label={t('viajud.calc.description')}>
              <Input
                value={row.descricao}
                onChangeText={(descricao) => change({ descricao })}
                placeholder={t('viajud.calc.instalmentPlaceholder')}
              />
            </Field>
            <View style={styles.pair}>
              <Half>
                <Field label={t('viajud.calc.value')}>
                  <DecimalInput
                    value={row.valor}
                    onChange={(valor) => change({ valor })}
                    placeholder="0,00"
                  />
                </Field>
              </Half>
              <Half>
                <Field label={t('viajud.calc.baseDate')}>
                  <DateField
                    title={t('viajud.calc.baseDate')}
                    value={row.data}
                    onChange={(data) => change({ data })}
                  />
                </Field>
              </Half>
            </View>
            <View style={styles.pair}>
              <Half>
                <Field label={t('viajud.calc.interestSince')}>
                  <DateField
                    title={t('viajud.calc.interestSince')}
                    value={row.juros_desde}
                    onChange={(juros_desde) => change({ juros_desde })}
                    disabled={row.sem_juros}
                    clearable
                  />
                </Field>
              </Half>
              <Half>
                <View style={styles.besideField}>
                  <CheckLine
                    checked={row.sem_juros}
                    onChange={(sem_juros) => change({ sem_juros })}
                    label={t('viajud.calc.noInterest')}
                  />
                </View>
              </Half>
            </View>
            {noDate ? (
              <Text size="xs" color="warning600" accessibilityLiveRegion="polite">
                {t('app.calc.noInterestDate')}
              </Text>
            ) : null}
          </RowBox>
        )
      })}
      <Text size="xs" color="mutedForeground" style={styles.after}>
        {t('viajud.calc.interestHint')}
      </Text>
    </Card>
  )
}

function Payments({
  rows,
  onEdit
}: {
  rows: Form['abatimentos']
  onEdit: Edit<Form['abatimentos']>
}) {
  const styles = useStyles()
  return (
    <Card
      title={t('viajud.calc.payments')}
      actions={
        <AddButton
          label={t('viajud.calc.addPayment')}
          onPress={() => onEdit((rows) => [...rows, emptyPayment()])}
        />
      }
    >
      {rows.length ? (
        rows.map((row, index) => {
          const change = (values: Partial<typeof row>) => onEdit(changeRow(index, values))
          return (
            <RowBox
              key={index}
              title={t('app.calc.payment', { number: index + 1 })}
              removeLabel={t('viajud.calc.removePayment', { number: index + 1 })}
              first={index === 0}
              onRemove={() => onEdit(removeRow(index))}
            >
              <Field label={t('viajud.calc.description')}>
                <Input
                  value={row.descricao}
                  onChangeText={(descricao) => change({ descricao })}
                  placeholder={t('viajud.calc.paymentPlaceholder')}
                />
              </Field>
              <View style={styles.pair}>
                <Half>
                  <Field label={t('viajud.calc.value')}>
                    <DecimalInput
                      value={row.valor}
                      onChange={(valor) => change({ valor })}
                      placeholder="0,00"
                    />
                  </Field>
                </Half>
                <Half>
                  <Field label={t('globals.terms.date')}>
                    <DateField
                      title={t('globals.terms.date')}
                      value={row.data}
                      onChange={(data) => change({ data })}
                    />
                  </Field>
                </Half>
              </View>
            </RowBox>
          )
        })
      ) : (
        <Text color="mutedForeground">{t('viajud.calc.noPayments')}</Text>
      )}
    </Card>
  )
}

function Percentages({
  rows,
  onEdit
}: {
  rows: Form['acrescimos']
  onEdit: Edit<Form['acrescimos']>
}) {
  return rows.map((row, index) => {
    const change = (values: Partial<typeof row>) => onEdit(changeRow(index, values))
    return (
      <RowBox
        key={index}
        title={t('app.calc.percentage', { number: index + 1 })}
        removeLabel={t('viajud.calc.removePercentage', { number: index + 1 })}
        onRemove={() => onEdit(removeRow(index))}
      >
        <Field label={t('viajud.calc.description')}>
          <Input
            value={row.descricao}
            onChangeText={(descricao) => change({ descricao })}
            placeholder={t('viajud.calc.additionPlaceholder')}
          />
        </Field>
        <Field label={t('viajud.calc.percentage')}>
          <DecimalInput
            value={row.percentual}
            onChange={(percentual) => change({ percentual })}
            placeholder="10"
          />
        </Field>
      </RowBox>
    )
  })
}

const useStyles = createStyles((colors) => ({
  fields: { gap: space(5) },
  row: { gap: space(3) },
  rowLine: {
    marginTop: space(4),
    paddingTop: space(2),
    borderTopWidth: 1,
    borderTopColor: withAlpha(colors.border, 0.6)
  },
  rowTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  remove: { marginRight: -space(2) },
  pair: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: space(3) },
  half: { flexGrow: 1 },
  besideField: { minHeight: 40, justifyContent: 'center' },
  after: { marginTop: space(4) }
}))
