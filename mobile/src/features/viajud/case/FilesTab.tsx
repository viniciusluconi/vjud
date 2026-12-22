import { useState, type ReactNode } from 'react'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'

import type { CaseCollection, CaseDetail, CaseDocument, CaseFile } from '@/api/types/viajud'
import { documentPath } from '@/api/viajudPaths'
import { openFile, shareFile } from '@/features/arquivos/files'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { fileExtension, foldText } from '@/shared/viajud'
import { createStyles, radius, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Card, NoteBox } from '@/ui/Card'
import { SearchField } from '@/ui/Input'
import { showMenu } from '@/ui/menus'
import { EmptyState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { ToneBadge } from '../components/badges'
import { openCaseFile } from '../components/case'
import { when } from '../format'
import { CasePage, type PageFrame } from './CasePage'
import { Paragraph } from './text'

/** With a few documents, all of them are in view. */
const SEARCH_FROM = 10
// Once the keyboard is up, the field goes to the top of the page, so what is found shows under it.
const KEYBOARD_MS = 300

const nameOf = ({ ref, rotulo }: CaseDocument) => [ref, rotulo].filter(Boolean).join(' · ')

/** FilesTab is what was downloaded from the court: what the AI read in full and the rest, to be consulted. */
export function FilesTab({ item, frame }: { item: CaseDetail; frame: PageFrame }) {
  const styles = useStyles()
  const [search, setSearch] = useState('')
  const [othersOpen, setOthersOpen] = useState(false)
  if (!item.coleta) return null
  const { documentos: documents, avisos: warnings } = item.coleta
  const term = foldText(search.trim())
  const found = documents.filter((document) =>
    foldText(`${nameOf(document)} ${document.data ?? ''} ${document.motivo ?? ''}`).includes(term)
  )
  const inFull = found.filter(({ integra }) => integra !== false)
  const others = found.filter(({ integra }) => integra === false)
  const showOthers = othersOpen || term !== ''
  const rowsOf = (group: CaseDocument[]) =>
    group.map((document, index) => {
      const last = index === group.length - 1
      return (
        <Slice key={index} last={last} style={last && styles.rowsEnd}>
          <Document caseId={item.id} document={document} />
        </Slice>
      )
    })

  return (
    <CasePage frame={frame} gap={0}>
      {documents.length > SEARCH_FROM ? (
        <SearchField
          key="search"
          value={search}
          onChangeText={setSearch}
          onFocus={() => setTimeout(() => frame.showRow(1), KEYBOARD_MS)}
          placeholder={t('app.files.search')}
          style={styles.block}
        />
      ) : null}
      {term && !found.length ? (
        <EmptyState icon="search-off-rounded" title={t('app.files.noneFound')} />
      ) : null}
      {!term || inFull.length ? (
        <Slice first style={styles.heading}>
          <Heading title={t('viajud.files.readInFull')} />
          <Text color="mutedForeground" tabular>
            {inFull.length}
          </Text>
        </Slice>
      ) : null}
      {rowsOf(inFull)}
      {!term && !inFull.length ? (
        <Slice last style={styles.none}>
          <Text color="mutedForeground">{t('viajud.files.none')}</Text>
        </Slice>
      ) : null}
      {others.length ? (
        <Slice first last={!showOthers}>
          <Pressable
            onPress={() => setOthersOpen(!showOthers)}
            disabled={term !== ''}
            accessibilityRole="button"
            accessibilityState={{ expanded: showOthers }}
            style={styles.fold}
          >
            <Heading title={t('viajud.files.others', { count: others.length })} />
            {term ? null : (
              <Icon
                name={showOthers ? 'expand-less-rounded' : 'expand-more-rounded'}
                size={20}
                color="mutedForeground"
              />
            )}
          </Pressable>
        </Slice>
      ) : null}
      {showOthers ? rowsOf(others) : null}
      <About
        collection={item.coleta}
        complete={(item.arquivos ?? []).filter(({ tipo }) => tipo === 'processo_completo')}
      />
      {warnings?.length ? (
        <Card title={t('viajud.files.warnings')} style={styles.block}>
          <NoteBox tone="warning">
            {warnings.map((warning) => (
              <Paragraph key={warning}>{warning}</Paragraph>
            ))}
          </NoteBox>
        </Card>
      ) : null}
    </CasePage>
  )
}

/** Slice is a part of a card, so that each document can be a row of the page. */
function Slice({
  first,
  last,
  style,
  children
}: {
  first?: boolean
  last?: boolean
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={[styles.slice, first && styles.first, last && styles.last, style]}>
      {children}
    </View>
  )
}

function Heading({ title }: { title: string }) {
  const styles = useStyles()
  return (
    <Text size="base" weight="semibold" accessibilityRole="header" style={styles.shrink}>
      {title}
    </Text>
  )
}

function Document({ caseId, document }: { caseId: number; document: CaseDocument }) {
  const styles = useStyles()
  const { arquivo: file, data: date, motivo: reason } = document
  const name = nameOf(document)
  const served = { name: `${name}.${fileExtension(file)}`, path: documentPath(caseId, file) }
  return (
    <Pressable
      disabled={!file}
      onPress={() => openFile(served)}
      onLongPress={() =>
        void showMenu({
          title: name,
          description: reason ?? undefined,
          items: [
            {
              label: t('viajud.action.open'),
              icon: 'visibility-outline-rounded',
              onPress: () => openFile(served)
            },
            {
              label: t('viajud.action.download'),
              icon: 'download-outline-rounded',
              onPress: () => void shareFile(served).catch(toast.error)
            }
          ]
        })
      }
      accessibilityRole="button"
      accessibilityHint={reason ?? undefined}
      style={({ pressed }) => [styles.document, pressed && styles.pressed]}
    >
      <Icon name="description-outline-rounded" size={20} color="mutedForeground" />
      <Text style={styles.name}>
        {name}
        {date ? (
          <Text size="xs" color="mutedForeground">
            {'  '}
            {date}
          </Text>
        ) : null}
      </Text>
      <View>
        {document.sem_texto ? (
          <ToneBadge tone="attention" label={t('viajud.files.noText')} />
        ) : document.ocr ? (
          <ToneBadge label={t('viajud.files.scanned')} />
        ) : null}
      </View>
    </Pressable>
  )
}

function About({ collection, complete }: { collection: CaseCollection; complete: CaseFile[] }) {
  const styles = useStyles()
  const { coletado_em: at, documentos: documents, paginas: pages, origem: origin } = collection
  return (
    <Card title={t('viajud.files.about')} style={styles.block}>
      <View style={styles.about}>
        <Text>
          {[
            at && t('viajud.files.fetched', { when: when(at) }),
            t('viajud.count.documents', documents.length),
            pages && t('viajud.count.pages', pages),
            t(origin === 'exportacao' ? 'viajud.files.fromExport' : 'viajud.files.oneByOne')
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <Text size="xs" color="mutedForeground">
          {t('viajud.files.explanation')}
        </Text>
        {complete.map((file) => (
          <Button
            key={file.caminho}
            size="sm"
            variant="outline"
            icon="visibility-outline-rounded"
            label={file.rotulo || t('viajud.file.processo_completo')}
            onPress={() => openCaseFile(file)}
            style={styles.complete}
          />
        ))}
      </View>
    </Card>
  )
}

const useStyles = createStyles((colors) => ({
  block: { marginBottom: space(4) },
  slice: {
    paddingHorizontal: space(2),
    borderColor: colors.border,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    backgroundColor: colors.card
  },
  first: {
    borderTopWidth: 1,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg
  },
  last: {
    marginBottom: space(4),
    borderBottomWidth: 1,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space(2),
    paddingHorizontal: space(4),
    paddingTop: space(4),
    paddingBottom: space(3)
  },
  fold: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(2),
    minHeight: 48,
    paddingHorizontal: space(2),
    paddingVertical: space(2)
  },
  shrink: { flexShrink: 1 },
  rowsEnd: { paddingBottom: space(3.5) },
  none: { paddingHorizontal: space(4), paddingBottom: space(4) },
  document: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2.5),
    minHeight: 44,
    paddingHorizontal: space(2),
    paddingVertical: space(1.5),
    borderRadius: radius.xl,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  name: { flex: 1 },
  about: { gap: space(2) },
  complete: { alignSelf: 'flex-start', marginTop: space(1) }
}))
