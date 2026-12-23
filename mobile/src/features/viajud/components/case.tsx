import { useState } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'

import { useAgentById } from '@/api/people'
import type { CaseFile, Notice, ViajudCase } from '@/api/types/viajud'
import { filePath } from '@/api/viajudPaths'
import { openFile, shareFile } from '@/features/arquivos/files'
import { t, tAny } from '@/i18n'
import {
  canPreview,
  courtDay,
  courtUnitName,
  fileLabelKey,
  isProjudi,
  noticeSituation,
  titleCase,
  type CaseAction
} from '@/shared/viajud'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import {
  Button,
  IconButton,
  type ButtonSize,
  type ButtonVariant,
  type IconButtonSize
} from '@/ui/Button'
import { Separator } from '@/ui/Card'
import { showMenu } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { ACTION_ICONS, actionName, runCaseAction } from '../actions'
import { useViajudAgent } from '../agent'
import { useCourts } from '../courts'
import { FileTypeIcon } from './badges'

type RunOptions = Parameters<typeof runCaseAction>[2]

/**
 * useCaseAction runs an action of a case once at a time: a second touch waits for the first to end. `options` is
 * read when an action starts.
 */
export function useCaseAction(item: ViajudCase, options?: () => RunOptions) {
  const [running, setRunning] = useState<CaseAction | null>(null)
  // It may take minutes and changes nothing in the case: nothing else waits for it.
  const [downloading, setDownloading] = useState(false)
  const run = async (action: CaseAction) => {
    const isDownload = action.action === 'zip'
    if (isDownload ? downloading : running) return
    if (isDownload) setDownloading(true)
    else setRunning(action)
    try {
      await runCaseAction(action, item, options?.())
    } finally {
      if (isDownload) setDownloading(false)
      else setRunning(null)
    }
  }
  return { running, downloading, run }
}

export type CaseActionState = ReturnType<typeof useCaseAction>

/** The rules make the actions anew each time: one is known by what it does, and to which notice. */
export const isRunning = ({ running }: CaseActionState, { action, chave }: CaseAction) =>
  running?.action === action && running.chave === chave

/** CaseActionButton is the next step of a case, as a button. */
export function CaseActionButton({
  item,
  action,
  state,
  size = 'sm',
  variant = action.action === 'cancelar' ? 'outline' : 'default',
  style
}: {
  item: ViajudCase
  action: CaseAction
  state: CaseActionState
  size?: ButtonSize
  variant?: ButtonVariant
  style?: StyleProp<ViewStyle>
}) {
  return (
    <Button
      label={tAny(action.label)}
      accessibilityLabel={actionName(action, item.numero)}
      icon={ACTION_ICONS[action.action]}
      size={size}
      variant={variant}
      style={style}
      loading={isRunning(state, action)}
      disabled={state.running !== null}
      onPress={() => void state.run(action)}
    />
  )
}

/** CaseMenuButton opens the other actions of a case. It is not drawn when there is none. */
export function CaseMenuButton({
  item,
  primary,
  actions,
  state,
  size = 'icon-sm',
  variant,
  header
}: {
  item: ViajudCase
  /** The main action, when its own button has no text: the menu names it, before the others. */
  primary?: CaseAction | null
  actions: CaseAction[]
  state: CaseActionState
  size?: IconButtonSize
  variant?: ButtonVariant
  header?: boolean
}) {
  const listed = primary ? [primary, ...actions] : actions
  if (!listed.length) return null
  return (
    <IconButton
      icon="more-vert-outline-rounded"
      label={t('viajud.action.moreFor', { number: item.numero })}
      size={header ? 'icon' : size}
      variant={variant}
      header={header}
      loading={actions.some((action) => isRunning(state, action))}
      busy={state.downloading && actions.some(({ action }) => action === 'zip')}
      disabled={state.running !== null}
      onPress={() =>
        void showMenu({
          title: item.numero,
          items: listed.map((action) => ({
            label: tAny(action.label),
            icon: ACTION_ICONS[action.action],
            destructive: action.action === 'cancelar',
            disabled: action.action === 'zip' && state.downloading,
            onPress: () => void state.run(action)
          }))
        })
      }
    />
  )
}

/** CaseOwner says who is working on a case, with the lock to reserve or release it. */
export function CaseOwner({
  item,
  lock,
  state,
  free
}: {
  item: ViajudCase
  lock?: CaseAction | null
  state?: CaseActionState
  /** What to say of a case nobody holds. */
  free?: string
}) {
  const styles = useStyles()
  const { userId } = useViajudAgent()
  const agentById = useAgentById()
  const { bloqueado_por: owner, bloqueado_nome: name } = item
  return (
    <View style={styles.owner}>
      {lock && state ? (
        <IconButton
          icon={ACTION_ICONS[lock.action]}
          label={actionName(lock, item.numero)}
          size="icon-xs"
          color="mutedForeground"
          loading={isRunning(state, lock)}
          disabled={state.running !== null}
          onPress={() => void state.run(lock)}
        />
      ) : null}
      {owner ? (
        <>
          <Avatar name={name} uri={agentById(owner)?.avatar_url} size={24} />
          <Text numberOfLines={1} style={styles.shrink}>
            {owner === userId ? t('globals.terms.you') : name || t('viajud.owner.other')}
          </Text>
        </>
      ) : (
        <Text color="mutedForeground" numberOfLines={1} style={styles.shrink}>
          {free ?? '—'}
        </Text>
      )}
    </View>
  )
}

/** TextList is a list of short texts with bullets, without the empty ones. */
export function TextList({ items }: { items: string[] | null | undefined }) {
  const styles = useStyles()
  const shown = (items ?? []).filter((text) => String(text).trim())
  if (!shown.length) return null
  return (
    <View style={styles.list}>
      {shown.map((text, index) => (
        <View key={index} style={styles.bulletLine}>
          <Text size="lg" style={styles.bullet}>
            •
          </Text>
          <Text selectable relaxed style={styles.shrink}>
            {text}
          </Text>
        </View>
      ))}
    </View>
  )
}

export const fileLabel = (file: CaseFile) => {
  const key = fileLabelKey(file)
  return key ? tAny(key) : file.rotulo || t('globals.terms.file')
}

/** openCaseFile opens a file of the case in the viewer, or shares what cannot be shown. */
export const openCaseFile = (file: CaseFile) =>
  openFile({ name: file.nome, path: filePath(file.caminho, { inline: true }) })

/** FileList is the files of a case: each one opens, and can be saved or sent. */
export function FileList({ files }: { files: CaseFile[] }) {
  const styles = useStyles()
  return (
    <View style={styles.files}>
      {files.map((file, index) => (
        <View key={file.caminho}>
          {index ? <Separator soft /> : null}
          <View style={styles.file}>
            <FileTypeIcon name={file.nome} />
            <View style={styles.fileText}>
              <Text weight="medium" numberOfLines={1}>
                {fileLabel(file)}
              </Text>
              <Text size="xs" color="mutedForeground" numberOfLines={1}>
                {file.nome}
              </Text>
            </View>
            {canPreview(file.nome) ? (
              <IconButton
                size="icon-sm"
                icon="visibility-outline-rounded"
                label={`${t('viajud.action.open')} · ${fileLabel(file)}`}
                onPress={() => openCaseFile(file)}
              />
            ) : null}
            <ShareButton file={file} />
          </View>
        </View>
      ))}
    </View>
  )
}

/** shareCaseFile brings a file of the case and opens the share sheet, where it is saved or sent. */
export const shareCaseFile = (file: CaseFile) =>
  shareFile({ name: file.nome, path: filePath(file.caminho) }).catch(toast.error)

function ShareButton({ file }: { file: CaseFile }) {
  const [busy, setBusy] = useState(false)
  return (
    <IconButton
      size="icon-sm"
      icon="download-outline-rounded"
      label={`${t('viajud.action.download')} · ${fileLabel(file)}`}
      loading={busy}
      onPress={async () => {
        setBusy(true)
        await shareCaseFile(file)
        setBusy(false)
      }}
    />
  )
}

/** Fact is a value with its name over it. */
export function Fact({ label, children }: { label: string; children: string }) {
  return (
    <View>
      <Text size="xs" color="mutedForeground">
        {label}
      </Text>
      <Text selectable>{children}</Text>
    </View>
  )
}

/** NoticeDetails is a court notice in full. `item` is its case; only the system is needed. */
export function NoticeDetails({
  notice,
  item
}: {
  notice: Notice
  item: Pick<ViajudCase, 'sistema'> & Partial<ViajudCase>
}) {
  const styles = useStyles()
  const { courtOf } = useCourts()
  const projudi = isProjudi(item.sistema)
  const lines = projudi
    ? notice.linhas?.length
      ? notice.linhas.join(' · ')
      : notice.parte_juizo
    : ''
  const start = courtDay(notice.inicio_prazo)
  const end = courtDay(notice.final_prazo)
  const situation = `viajud.situation.${projudi ? 'projudi' : 'eproc'}.${noticeSituation(notice, item)}`
  const facts: [string, string | undefined][] = [
    [t('viajud.notice.state'), tAny(situation)],
    [t('viajud.notice.sent'), courtDay(notice.data_envio)],
    [t('viajud.notice.readUntil'), courtDay(notice.ultimo_dia_ciencia)],
    ...(projudi
      ? ([
          [
            t('viajud.notice.deadline'),
            start && end ? t('viajud.deadline.range', { from: start, to: end }) : start || end
          ],
          [t('viajud.notice.addressee'), notice.destino]
        ] as [string, string | undefined][])
      : ([
          [t('viajud.notice.deadline'), notice.prazo],
          [t('viajud.notice.starts'), start],
          [t('viajud.notice.ends'), end],
          [t('viajud.cases.kind'), titleCase(notice.classe)],
          [t('viajud.notice.subject'), notice.assunto],
          [
            t('viajud.cases.unit'),
            courtUnitName(item.capa?.juizo || notice.juizo, courtOf(item.sistema))
          ]
        ] as [string, string | undefined][]))
  ]
  return (
    <View style={styles.notice}>
      <Text weight="medium" selectable>
        {notice.evento || t('viajud.notice.noDescription')}
      </Text>
      {lines ? (
        <Text color="mutedForeground" selectable>
          {lines}
        </Text>
      ) : null}
      <View style={styles.facts}>
        {facts.map(([label, value]) =>
          value ? (
            <Fact key={label} label={label}>
              {value}
            </Fact>
          ) : null
        )}
      </View>
    </View>
  )
}

const useStyles = createStyles(() => ({
  shrink: { flexShrink: 1 },
  owner: { flexDirection: 'row', alignItems: 'center', gap: space(1.5), flexShrink: 1 },
  list: { gap: space(1.5) },
  bulletLine: { flexDirection: 'row' },
  bullet: { flexShrink: 0, width: space(5), paddingLeft: 1.5, lineHeight: 21 },
  // Only between the files is there space around the line.
  files: { marginVertical: -space(2) },
  file: { flexDirection: 'row', alignItems: 'center', gap: space(2.5), paddingVertical: space(2) },
  fileText: { flex: 1, minWidth: 0 },
  notice: { gap: space(2) },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space(6), rowGap: space(2) }
}))
