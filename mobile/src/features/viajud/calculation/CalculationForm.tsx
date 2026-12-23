import type { CalculationForm as Form, CalculationOptions, Criterion } from '@/api/types/calculo'
import { t } from '@/i18n'
import { emptyAddition, emptyInstalment, emptyPayment, ratesOf } from '@/shared/viajud'
import { DayRow } from '@/ui/DateField'
import { Group } from '@/ui/rows'
import { DEFAULT_RATE } from './calculation'
import { ActionRow, CheckRow, ChoiceRow, DecimalRow, NameRow, Part, TextRow } from './parts'

/** Changes a value from what it is at that moment: two fields may change before the screen is drawn again. */
type Edit<T> = (edit: (value: T) => T) => void

interface Props {
  options: CalculationOptions
  form: Form
  onEdit: Edit<Form>
}

const PARTIES = ['autos', 'credor', 'devedor'] as const

/** CalculationForm asks for the criteria, for what is owed and paid, and for what is added in the end. */
export function CalculationForm({ options, form, onEdit }: Props) {
  const criterion = options.criterios.find(({ id }) => id === form.criterio)
  const change = (values: Partial<Form>) => onEdit((form) => ({ ...form, ...values }))
  return (
    <>
      <Criteria options={options} criterion={criterion} form={form} onChange={change} />
      <Group>
        {PARTIES.map((party) => (
          <TextRow
            key={party}
            label={t(`viajud.calc.${party}`)}
            value={form[party]}
            onChangeText={(text) => change({ [party]: text })}
            autoCorrect={false}
            autoCapitalize={party === 'autos' ? 'none' : 'words'}
          />
        ))}
      </Group>
      <Instalments
        rows={form.parcelas}
        onEdit={(edit) => onEdit((form) => ({ ...form, parcelas: edit(form.parcelas) }))}
        interest={criterion?.juros_anterior !== 'nenhum' || criterion.juros_posterior !== 'nenhum'}
      />
      <Payments
        rows={form.abatimentos}
        onEdit={(edit) => onEdit((form) => ({ ...form, abatimentos: edit(form.abatimentos) }))}
      />
      <Part title={t('viajud.calc.additions')}>
        <Group>
          <CheckRow
            checked={form.multa}
            onChange={(multa) => change({ multa })}
            label={t('viajud.calc.fine')}
          />
          <CheckRow
            checked={form.honorarios}
            onChange={(honorarios) => change({ honorarios })}
            label={t('viajud.calc.fees')}
          />
        </Group>
        <Percentages
          rows={form.acrescimos}
          onEdit={(edit) => onEdit((form) => ({ ...form, acrescimos: edit(form.acrescimos) }))}
        />
      </Part>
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
  const rates = ratesOf(criterion)
  return (
    <>
      <Group title={t('viajud.calc.criteria')} footer={criterion?.descricao}>
        <ChoiceRow
          label={t('viajud.calc.interestCriterion')}
          value={form.criterio}
          options={choices(options.criterios)}
          onChange={(criterio) => onChange({ criterio })}
        />
        {rates.before ? (
          <DecimalRow
            label={t(rates.after ? 'viajud.calc.rate' : 'viajud.calc.rateBefore')}
            value={form.taxa_anterior}
            onChange={(taxa_anterior) => onChange({ taxa_anterior })}
            placeholder={DEFAULT_RATE}
          />
        ) : null}
        {rates.before && rates.after ? (
          <DecimalRow
            label={t('viajud.calc.rateAfter')}
            value={form.taxa_posterior}
            onChange={(taxa_posterior) => onChange({ taxa_posterior })}
            placeholder={DEFAULT_RATE}
          />
        ) : null}
      </Group>
      <Group>
        <ChoiceRow
          label={t('viajud.calc.index')}
          value={form.indice}
          options={choices(options.indices)}
          onChange={(indice) => onChange({ indice })}
        />
        <ChoiceRow
          label={t('viajud.calc.indexBefore')}
          value={form.indice_anterior}
          options={[{ value: '', label: t('viajud.calc.sameIndex') }, ...choices(options.indices)]}
          onChange={(indice_anterior) => onChange({ indice_anterior })}
        />
        <ChoiceRow
          label={t('viajud.calc.method')}
          value={form.metodo_correcao}
          options={choices(options.metodos)}
          onChange={(metodo_correcao) => onChange({ metodo_correcao })}
        />
        <DayRow
          label={t('viajud.calc.date')}
          value={form.data_calculo}
          onChange={(data_calculo) => onChange({ data_calculo })}
        />
      </Group>
    </>
  )
}

// ---------------------------------------------------------------- what is added one by one

const changeRow =
  <Row,>(at: number, values: Partial<Row>) =>
  (rows: Row[]) =>
    rows.map((row, index) => (index === at ? { ...row, ...values } : row))

const removeRow =
  (at: number) =>
  <Row,>(rows: Row[]) =>
    rows.filter((_, index) => index !== at)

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
  return (
    <Part title={t('viajud.calc.instalments')}>
      {rows.map((row, index) => {
        const change = (values: Partial<typeof row>) => onEdit(changeRow(index, values))
        const noDate = interest && row.valor.trim() && !row.juros_desde && !row.sem_juros
        return (
          <Group key={index}>
            <NameRow
              name={t('app.calc.instalment', { number: index + 1 })}
              removeLabel={t('viajud.calc.removeInstalment', { number: index + 1 })}
              // There is always at least one.
              onRemove={() =>
                onEdit((rows) => (rows.length > 1 ? removeRow(index)(rows) : [emptyInstalment()]))
              }
            />
            <TextRow
              label={t('viajud.calc.description')}
              value={row.descricao}
              onChangeText={(descricao) => change({ descricao })}
              placeholder={t('viajud.calc.instalmentPlaceholder')}
            />
            <DecimalRow
              label={t('viajud.calc.value')}
              value={row.valor}
              onChange={(valor) => change({ valor })}
              placeholder="0,00"
            />
            <DayRow
              label={t('viajud.calc.baseDate')}
              value={row.data}
              onChange={(data) => change({ data })}
            />
            <DayRow
              label={t('viajud.calc.interestSince')}
              value={row.juros_desde}
              onChange={(juros_desde) => change({ juros_desde })}
              disabled={row.sem_juros}
              clearable
              note={noDate ? t('app.calc.noInterestDate') : undefined}
            />
            <CheckRow
              checked={row.sem_juros}
              onChange={(sem_juros) => change({ sem_juros })}
              label={t('viajud.calc.noInterest')}
            />
          </Group>
        )
      })}
      <Group footer={t('viajud.calc.interestHint')}>
        <ActionRow
          icon="add-circle-rounded"
          label={t('viajud.calc.addInstalment')}
          onPress={() => onEdit((rows) => [...rows, emptyInstalment()])}
        />
      </Group>
    </Part>
  )
}

function Payments({
  rows,
  onEdit
}: {
  rows: Form['abatimentos']
  onEdit: Edit<Form['abatimentos']>
}) {
  return (
    <Part title={t('viajud.calc.payments')}>
      {rows.map((row, index) => {
        const change = (values: Partial<typeof row>) => onEdit(changeRow(index, values))
        return (
          <Group key={index}>
            <NameRow
              name={t('app.calc.payment', { number: index + 1 })}
              removeLabel={t('viajud.calc.removePayment', { number: index + 1 })}
              onRemove={() => onEdit(removeRow(index))}
            />
            <TextRow
              label={t('viajud.calc.description')}
              value={row.descricao}
              onChangeText={(descricao) => change({ descricao })}
              placeholder={t('viajud.calc.paymentPlaceholder')}
            />
            <DecimalRow
              label={t('viajud.calc.value')}
              value={row.valor}
              onChange={(valor) => change({ valor })}
              placeholder="0,00"
            />
            <DayRow
              label={t('globals.terms.date')}
              value={row.data}
              onChange={(data) => change({ data })}
            />
          </Group>
        )
      })}
      <Group footer={rows.length ? undefined : t('viajud.calc.noPayments')}>
        <ActionRow
          icon="add-circle-rounded"
          label={t('viajud.calc.addPayment')}
          onPress={() => onEdit((rows) => [...rows, emptyPayment()])}
        />
      </Group>
    </Part>
  )
}

function Percentages({
  rows,
  onEdit
}: {
  rows: Form['acrescimos']
  onEdit: Edit<Form['acrescimos']>
}) {
  return (
    <>
      {rows.map((row, index) => {
        const change = (values: Partial<typeof row>) => onEdit(changeRow(index, values))
        return (
          <Group key={index}>
            <NameRow
              name={t('app.calc.percentage', { number: index + 1 })}
              removeLabel={t('viajud.calc.removePercentage', { number: index + 1 })}
              onRemove={() => onEdit(removeRow(index))}
            />
            <TextRow
              label={t('viajud.calc.description')}
              value={row.descricao}
              onChangeText={(descricao) => change({ descricao })}
              placeholder={t('viajud.calc.additionPlaceholder')}
            />
            <DecimalRow
              label={t('viajud.calc.percentage')}
              value={row.percentual}
              onChange={(percentual) => change({ percentual })}
              placeholder="10"
            />
          </Group>
        )
      })}
      <Group>
        <ActionRow
          icon="add-circle-rounded"
          label={t('viajud.calc.addPercentage')}
          onPress={() => onEdit((rows) => [...rows, emptyAddition()])}
        />
      </Group>
    </>
  )
}
