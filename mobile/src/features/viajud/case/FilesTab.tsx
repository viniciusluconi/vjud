import { useState, type ReactNode } from 'react'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'

import type { CaseCollection, CaseDetail, CaseDocument, CaseFile } from '@/api/types/viajud'
import { documentPath } from '@/api/viajudPaths'
import { openFile, shareFile } from '@/features/arquivos/files'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useToday } from '@/lib/clock'
import { fileExtension, foldText } from '@/shared/viajud'
import { createStyles, greyFill, space } from '@/theme'
import { Button } from '@/ui/Button'
import { BLOCK_RADIUS, Card, NoteBox, Separator } from '@/ui/Card'
import { SearchField } from '@/ui/Input'
import { WithMenu } from '@/ui/menus'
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
    group.map((document, index) => (
      <Slice key={index} last={index === group.length - 1}>
        {index ? (
          <View style={styles.line}>
            <Separator />
          </View>
        ) : null}
        <Document caseId={item.id} document={document} />
      </Slice>
    ))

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
          <Text size="base" color="mutedForeground" tabular>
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
            style={({ pressed }) => [styles.heading, pressed && styles.pressed]}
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
        <Card title={t('viajud.files.warnings')}>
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

/** Slice is a part of a block, so that each document can be a row of the page. */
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
    <Text size="base" weight="semibold" accessibilityRole="header" style={styles.title}>
      {title}
    </Text>
  )
}

function Document({ caseId, document }: { caseId: number; document: CaseDocument }) {
  const styles = useStyles()
  const { arquivo: file, data: date, motivo: reason } = document
  const name = nameOf(document)
  const served = { name: `${name}.${fileExtension(file)}`, path: documentPath(caseId, file) }
  const about = [date, reason].filter(Boolean).join(' · ')
  return (
    <WithMenu
      surface="card"
      items={[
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
      ]}
    >
      {(onLongPress) => (
        <Pressable
          disabled={!file}
          onPress={() => openFile(served)}
          onLongPress={onLongPress}
          accessibilityRole="button"
          style={({ pressed }) => [styles.document, pressed && styles.pressed]}
        >
          <Icon name="description-outline-rounded" size={ICON} color="mutedForeground" />
          <View style={styles.name}>
            <Text size="base">{name}</Text>
            <View style={styles.details}>
              {about ? (
                <Text size="xs" color="mutedForeground">
                  {about}
                </Text>
              ) : null}
              {document.sem_texto ? (
                <ToneBadge tone="attention" label={t('viajud.files.noText')} />
              ) : document.ocr ? (
                <ToneBadge label={t('viajud.files.scanned')} />
              ) : null}
            </View>
          </View>
        </Pressable>
      )}
    </WithMenu>
  )
}

function About({ collection, complete }: { collection: CaseCollection; complete: CaseFile[] }) {
  const today = useToday()
  const styles = useStyles()
  const { coletado_em: at, documentos: documents, paginas: pages, origem: origin } = collection
  return (
    <Card title={t('viajud.files.about')} style={styles.block}>
      <View style={styles.about}>
        <Text>
          {[
            at && t('viajud.files.fetched', { when: when(at, today) }),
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
            block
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

const ICON = 22
const GAP = space(3.5)

const useStyles = createStyles((colors) => ({
  block: { marginBottom: space(6) },
  slice: { overflow: 'hidden', borderCurve: 'continuous', backgroundColor: colors.card },
  first: { borderTopLeftRadius: BLOCK_RADIUS, borderTopRightRadius: BLOCK_RADIUS },
  last: {
    marginBottom: space(6),
    borderBottomLeftRadius: BLOCK_RADIUS,
    borderBottomRightRadius: BLOCK_RADIUS
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 52,
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  title: { flexShrink: 1, flexGrow: 1 },
  none: { paddingHorizontal: space(4), paddingBottom: space(4) },
  // From where the names begin.
  line: { paddingLeft: space(4) + ICON + GAP, paddingRight: space(4) },
  document: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
    minHeight: 52,
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  pressed: { backgroundColor: greyFill(colors) },
  name: { flex: 1, minWidth: 0 },
  details: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space(2),
    rowGap: space(1)
  },
  about: { gap: space(2) },
  complete: { marginTop: space(1) }
}))
