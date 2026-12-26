import type { ComponentRef, ReactNode, Ref } from 'react'
import { View } from 'react-native'

import type { UploadFile } from '@/api/multipart'
import type { EprocDeadline } from '@/api/types/viajud'
import { t, tAny } from '@/i18n'
import {
  eprocExtra,
  hasDocumentNamed,
  type EprocDocument as Document,
  type EprocDraft,
  type FilingProblem
} from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { NoteBox } from '@/ui/Card'
import { CheckLine } from '@/ui/controls'
import { Field } from '@/ui/Input'
import { Select } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { Records } from '../case/Records'
import { TextList } from '../components/case'
import { EprocDocument } from './EprocDocument'
import { AddPdfs, Box, Subheading } from './parts'

const CONFERENCES = ['incluidos', 'na_peca', 'nos_autos'] as const

/** What became of the question about the event of a case. Before its turn comes, nothing. */
export interface EprocQuery {
  running?: boolean
  answered?: boolean
  /** Why it failed. */
  error?: string
}

const withPdf = (item: EprocDraft, file: UploadFile): EprocDraft => ({
  ...item,
  documentos: [...item.documentos, eprocExtra(item, file)]
})

// What the server takes in one request, with some room for what is not a file.
const MAX_BYTES = 99 * 1024 * 1024

const sizeOf = ({ documentos }: EprocDraft) =>
  documentos.reduce((total, { arquivo }) => total + (arquivo?.size ?? 0), 0)

/** EprocFilingItem is one case under review in a filing on eproc. */
export function EprocFilingItem({
  item,
  batch,
  disabled,
  query,
  problem,
  problemRef,
  onChange,
  onQuery
}: {
  item: EprocDraft
  /** There are other cases, and each may be left out. */
  batch: boolean
  disabled: boolean
  query: EprocQuery
  /** What is missing, said after trying to send. */
  problem: FilingProblem | null
  problemRef: Ref<ComponentRef<typeof View>> | undefined
  /** Changes the case as it is at that moment: eproc may answer while a list or the file picker is open. */
  onChange: (change: (item: EprocDraft) => EprocDraft) => void
  /** Asks eproc what this event takes. */
  onQuery: (event: string) => void
}) {
  const styles = useStyles()
  const off = disabled || !item.incluido
  // The answer is about an event: without one chosen there is nothing to show of it.
  const answered = Boolean(query.answered && item.evento)
  const marked = item.elegiveis.filter((deadline) => deadline.marcado).length
  const hint = !item.evento
    ? t('viajud.filing.eproc.eventNotOffered')
    : answered && !item.tipos.length
      ? t('viajud.filing.eproc.eventWithoutDocuments')
      : ''

  const changeDocument = (name: string, change: Partial<Document>) =>
    onChange((draft) => ({
      ...draft,
      documentos: draft.documentos.map((other) =>
        other.nome === name ? { ...other, ...change } : other
      )
    }))

  const add = (files: UploadFile[]) => {
    let named = item
    const fresh = files.filter((file) => {
      if (hasDocumentNamed(named, file.name)) {
        toast.error(t('viajud.filing.eproc.sameName', { name: file.name }))
        return false
      }
      if (sizeOf(named) + (file.size ?? 0) > MAX_BYTES) {
        toast.error(t('app.court.filesTooLarge', { name: file.name }))
        return false
      }
      named = withPdf(named, file)
      return true
    })
    onChange((draft) => fresh.reduce(withPdf, draft))
  }

  return (
    <Box style={!item.incluido && styles.leftOut}>
      <Records gap={space(4)}>
        <View style={styles.part}>
          <View>
            <Subheading tabular>{item.numero}</Subheading>
            <Text size="xs" color="mutedForeground">
              {t('viajud.filing.eproc.petitionVersion', { version: item.versao })}
            </Text>
          </View>
          {batch ? (
            <CheckLine
              checked={item.incluido}
              disabled={disabled}
              label={t('viajud.filing.eproc.include')}
              onChange={(incluido) => onChange((draft) => ({ ...draft, incluido }))}
            />
          ) : null}
          {item.jaProtocolada ? (
            <NoteBox tone="warning">
              {t('viajud.filing.eproc.alreadyFiled', { receipt: item.jaProtocolada })}
            </NoteBox>
          ) : null}
          {item.abrir ? (
            <NoteBox tone="warning">{t('viajud.filing.eproc.willOpen')}</NoteBox>
          ) : null}
          {item.providencia ? <Text>{item.providencia}</Text> : null}
        </View>

        <View style={styles.part}>
          <Field label={t('viajud.filing.eproc.event')}>
            <Select
              wrap
              value={item.evento}
              options={item.eventos.map((event) => ({ value: event, label: event }))}
              title={t('viajud.filing.eproc.event')}
              placeholder={t('viajud.filing.eproc.chooseEvent')}
              disabled={off}
              onChange={(event) => {
                if (event === item.evento) return
                onChange((draft) => ({ ...draft, evento: event }))
                onQuery(event)
              }}
            />
          </Field>
          {query.running ? (
            <NoteBox tone="progress">{t('viajud.filing.eproc.querying')}</NoteBox>
          ) : query.error ? (
            <NoteBox tone="error">
              <Text relaxed>{query.error}</Text>
              <Button
                size="sm"
                variant="outline"
                label={t('viajud.filing.eproc.queryAgain')}
                disabled={off}
                onPress={() => onQuery(item.evento)}
              />
            </NoteBox>
          ) : hint ? (
            <Text color="warningText">{hint}</Text>
          ) : null}
        </View>

        {answered ? (
          <Part title={t('viajud.filing.eproc.deadlines')}>
            {item.elegiveis.map((deadline) => (
              <DeadlineLine
                key={deadline.seq}
                deadline={deadline}
                checked={deadline.marcado}
                disabled={off}
                onChange={(marcado) =>
                  onChange((draft) => ({
                    ...draft,
                    elegiveis: draft.elegiveis.map((other) =>
                      other.seq === deadline.seq ? { ...other, marcado } : other
                    )
                  }))
                }
              />
            ))}
            {item.elegiveis.length ? null : (
              <Text color="mutedForeground">
                {t(
                  item.obrigatorio
                    ? 'viajud.filing.eproc.deadlineRequired'
                    : 'viajud.filing.eproc.deadlinesStay'
                )}
              </Text>
            )}
          </Part>
        ) : null}
        {answered && item.pendentes.length ? (
          <Part title={t('viajud.filing.eproc.pending')}>
            {item.pendentes.map((pdf) =>
              pdf.situacao === 'anterior' ? (
                <CheckLine
                  key={pdf.documento.id}
                  checked={pdf.substituir}
                  disabled={off}
                  label={t('viajud.filing.eproc.replace', {
                    old: pdf.documento.versao,
                    name: pdf.documento.nome,
                    version: item.versao
                  })}
                  onChange={(substituir) =>
                    onChange((draft) => ({
                      ...draft,
                      pendentes: draft.pendentes.map((other) =>
                        other.documento.id === pdf.documento.id ? { ...other, substituir } : other
                      )
                    }))
                  }
                />
              ) : (
                <Text key={pdf.documento.id} color="mutedForeground">
                  <Text weight="medium">{pdf.documento.nome}</Text> ·{' '}
                  {t(
                    pdf.situacao === 'atual'
                      ? 'viajud.filing.eproc.pendingCurrent'
                      : 'viajud.filing.eproc.pendingOther'
                  )}
                </Text>
              )
            )}
          </Part>
        ) : null}

        <Part title={t('viajud.filing.eproc.documents')}>
          {item.documentos.map((document) => (
            <EprocDocument
              key={document.nome}
              document={document}
              types={item.tipos}
              secrecy={item.sigilos}
              disabled={off}
              onChange={(change) => changeDocument(document.nome, change)}
              onRemove={() =>
                onChange((draft) => ({
                  ...draft,
                  documentos: draft.documentos.filter((other) => other.nome !== document.nome)
                }))
              }
            />
          ))}
          <AddPdfs
            number={item.numero}
            hint={t('viajud.filing.eproc.extrasHint')}
            disabled={off}
            onAdd={add}
          />
        </Part>

        {item.previstos.length ? (
          <Part title={t('viajud.filing.eproc.named')}>
            <TextList items={item.previstos} />
            <Field label={t('viajud.filing.eproc.conference')}>
              <Select
                value={item.conferencia}
                options={CONFERENCES.map((value) => ({
                  value: value as string,
                  label: t(`viajud.filing.eproc.conferenceOption.${value}`)
                }))}
                title={t('viajud.filing.eproc.conference')}
                placeholder={t('viajud.filing.eproc.choose')}
                disabled={off}
                onChange={(conferencia) => onChange((draft) => ({ ...draft, conferencia }))}
              />
            </Field>
          </Part>
        ) : null}

        {(item.pronto && item.incluido) || problem ? (
          <View style={styles.part}>
            {item.pronto && item.incluido ? (
              <Text color="mutedForeground">
                {t('viajud.count.pdfs', item.documentos.length)} ·{' '}
                {t('viajud.filing.eproc.marked', marked)}
              </Text>
            ) : null}
            {problem ? (
              <View ref={problemRef}>
                <NoteBox tone="error">{tAny(problem.key, problem.params)}</NoteBox>
              </View>
            ) : null}
          </View>
        ) : null}
      </Records>
    </Box>
  )
}

/** Part is something of the case with its name over it. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles()
  return (
    <View style={styles.part}>
      <Text weight="semibold">{title}</Text>
      {children}
    </View>
  )
}

/** DeadlineLine is a deadline the filing may end, with the court's own dates. */
function DeadlineLine({
  deadline,
  ...props
}: {
  deadline: EprocDeadline
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  const event = t('viajud.filing.eproc.eventNumber', { number: deadline.seq })
  const details = [
    deadline.ato,
    deadline.data && t('viajud.filing.eproc.sentAt', { date: deadline.data }),
    deadline.fim && t('viajud.filing.eproc.endsAt', { date: deadline.fim }),
    deadline.pendente && t('viajud.filing.eproc.toOpen')
  ]
    .filter(Boolean)
    .map((detail) => ` · ${detail}`)
    .join('')
  return (
    <CheckLine {...props} label={event + details}>
      <Text weight="semibold">{event}</Text>
      {details}
    </CheckLine>
  )
}

const useStyles = createStyles(() => ({
  leftOut: { opacity: 0.7 },
  part: { gap: space(3) }
}))
