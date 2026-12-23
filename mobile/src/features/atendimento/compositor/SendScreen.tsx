import { Image } from 'expo-image'
import { useState, type Ref } from 'react'
import { Modal, Pressable, ScrollView, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, radius, space, useTheme, withAlpha } from '@/theme'
import { fixedColors, shadows } from '@/theme/effects'
import { IconButton } from '@/ui/Button'
import { confirm } from '@/ui/menus'
import { OverlayHost } from '@/ui/overlay'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { Toaster } from '@/ui/Toaster'
import { filePath, pictureSource } from '../conversa/attachments'
import { DocumentIcon } from '../conversa/DocumentCard'
import { useVideoPoster } from '../conversa/videoPoster'
import type { StagedFile } from './content'
import { EmojiPanel } from './EmojiPanel'
import { FilePreview } from './FilePreview'
import { asFileLike, discardFiles, kindOfFile, removeFile, sendAhead, useProgress } from './files'
import { chooseSource } from './menu'
import { MessageField, type FieldHandle } from './MessageField'
import { QuoteLine } from './Pieces'
import { Suggestions } from './Suggestions'
import type { Composer } from './useComposer'

interface Props {
  composer: Composer
  field: Ref<FieldHandle>
  /** The file it opens at. */
  start?: string
  visible: boolean
  onClose: () => void
  onClosed: () => void
}

/** SendScreen is WhatsApp's screen for files: the chosen one, the caption, all of them small, and send. */
export function SendScreen({ composer, field, start, visible, onClose, onClosed }: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { content, place, kind, sending } = composer
  const isNote = kind === 'private_note'
  // Sent or thrown away, they stay in sight while the screen leaves.
  const [files, setFiles] = useState(content.files)
  if (content.files.length && content.files !== files) setFiles(content.files)
  const open = visible && content.files.length > 0

  const keys = files.map(({ key }) => key)
  const [chosen, setChosen] = useState(start)
  const [known, setKnown] = useState(keys)
  if (keys.join() !== known.join()) {
    // A new file comes up selected, and the neighbour of one that was taken out.
    const added = keys.find((key) => !known.includes(key))
    const next = Math.min(known.indexOf(chosen ?? ''), keys.length - 1)
    if (added) setChosen(added)
    else if (!keys.includes(chosen ?? '')) setChosen(keys[Math.max(0, next)])
    setKnown(keys)
  }
  const selected = files.find(({ key }) => key === chosen) ?? files[0]
  const [pages, setPages] = useState<Record<string, number>>({})
  const [emoji, setEmoji] = useState(false)

  const discard = async () => {
    const sure = await confirm({
      title: t('conversation.media.discardTitle'),
      action: t('conversation.media.discard'),
      variant: 'destructive'
    })
    if (sure) discardFiles(place)
  }

  return (
    <Modal
      visible={open}
      animationType="slide"
      presentationStyle="fullScreen"
      backdropColor={colors.background}
      onRequestClose={() => void discard()}
      onDismiss={() => {
        onClose()
        onClosed()
      }}
    >
      <GestureHandlerRootView style={styles.fill}>
        <KeyboardAvoidingView
          behavior="padding"
          // The space for the home indicator is already at the end of the screen.
          keyboardVerticalOffset={-insets.bottom}
          style={[styles.screen, { paddingTop: insets.top }]}
          accessibilityLabel={t('conversation.media.sendPreview')}
        >
          <View style={styles.top}>
            <IconButton
              icon="close-rounded"
              label={t('globals.messages.close')}
              color="mutedForeground"
              onPress={() => void discard()}
            />
            <View style={styles.name}>
              {selected && isNamed(selected) ? (
                <>
                  <Text numberOfLines={1} align="center">
                    {selected.name}
                  </Text>
                  {pages[selected.key] ? (
                    <Text size="xs" color="mutedForeground" align="center">
                      {t(
                        'conversation.document.pages',
                        { count: pages[selected.key]! },
                        pages[selected.key]
                      )}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </View>
          </View>

          <View style={styles.preview}>
            {selected ? (
              <View style={styles.stage}>
                <FilePreview
                  key={selected.key}
                  file={selected}
                  onPages={(count) => setPages((before) => ({ ...before, [selected.key]: count }))}
                />
              </View>
            ) : null}
          </View>

          <View style={styles.writing}>
            {emoji ? <EmojiPanel onPick={composer.insert} /> : <Suggestions composer={composer} />}
            <QuoteLine composer={composer} />
            <View style={[styles.caption, isNote && styles.private]}>
              <MessageField
                ref={field}
                value={content.text}
                onChangeText={composer.onChangeText}
                onSelect={composer.onSelect}
                onBlur={composer.onBlur}
                placeholder={t('conversation.media.addCaption')}
                label={isNote ? t('globals.terms.privateNote', 1) : undefined}
                style={styles.text}
              />
              <IconButton
                icon="mood-outline-rounded"
                label={emoji ? t('app.composer.closeEmoji') : t('globals.messages.addEmoji')}
                color={emoji ? 'primary' : 'mutedForeground'}
                onPress={() => setEmoji(!emoji)}
                style={styles.emoji}
              />
            </View>
          </View>

          <View style={[styles.bottom, { paddingBottom: insets.bottom + space(2) }]}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
              contentContainerStyle={styles.thumbnails}
            >
              {files.map((file) => (
                <Thumbnail
                  key={file.key}
                  file={file}
                  selected={file.key === selected?.key}
                  onPress={() => {
                    setChosen(file.key)
                    if (file.failed) void sendAhead(place, file.key)
                  }}
                  onRemove={() => removeFile(place, file.key)}
                />
              ))}
              <Pressable
                onPress={() => void chooseSource((source) => void composer.choose(source))}
                disabled={composer.choosing}
                accessibilityRole="button"
                accessibilityLabel={t('conversation.media.addFile')}
                style={({ pressed }) => [styles.add, pressed && styles.pressed]}
              >
                {composer.choosing ? (
                  <Spinner size={20} color="mutedForeground" />
                ) : (
                  <Icon name="add-rounded" size={24} color="mutedForeground" />
                )}
              </Pressable>
            </ScrollView>
            <IconButton
              icon="send-rounded"
              variant="default"
              label={t('conversation.media.sendItems', { count: files.length }, files.length)}
              loading={sending}
              onPress={() => void composer.send()}
              style={styles.send}
            >
              {files.length > 1 ? (
                <View style={styles.count}>
                  <Text size="base" style={styles.countText} allowFontScaling={false}>
                    {files.length}
                  </Text>
                </View>
              ) : null}
            </IconButton>
          </View>
        </KeyboardAvoidingView>
        <OverlayHost active={open} />
        <Toaster inside />
      </GestureHandlerRootView>
    </Modal>
  )
}

/** WhatsApp only names the files it shows as documents. */
const isNamed = ({ type }: StagedFile) => ['audio', 'document'].includes(kindOfFile(type))

/** Thumbnail is a chosen file, with how much of it went up. One that did not get there is sent again at a touch. */
function Thumbnail({
  file,
  selected,
  onPress,
  onRemove
}: {
  file: StagedFile
  selected: boolean
  onPress: () => void
  onRemove: () => void
}) {
  const styles = useStyles()
  const { name, media, failed } = file
  const progress = useProgress((all) => all[file.key] ?? 0)
  const kind = kindOfFile(file.type)
  const poster = useVideoPoster(asFileLike(file), kind === 'video')
  const picture =
    kind === 'image' ? pictureSource(filePath(asFileLike(file))) : (poster?.image ?? null)
  const uploading = !media && !failed
  return (
    <View style={styles.thumbnailPlace}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t(
          kind === 'image' ? 'conversation.media.openPhoto' : 'conversation.media.openDocument',
          { name }
        )}
        accessibilityHint={failed ? t('globals.terms.tryAgain') : undefined}
        accessibilityState={{ selected, busy: uploading }}
        style={[styles.thumbnail, selected && styles.selected, failed && styles.failed]}
      >
        {picture ? (
          <Image source={picture} contentFit="cover" cachePolicy="memory" style={styles.fillBox} />
        ) : (
          <DocumentIcon name={name} />
        )}
        {uploading || failed ? (
          <View style={styles.veil}>
            {failed ? (
              <Icon name="replay-rounded" size={24} tint={fixedColors.white} />
            ) : (
              <>
                <Spinner size={20} color="primaryForeground" />
                <View style={[styles.progress, { width: `${progress * 100}%` }]} />
              </>
            )}
          </View>
        ) : null}
      </Pressable>
      {selected ? (
        <Pressable
          onPress={onRemove}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={`${t('globals.messages.removeAttachment')}: ${name}`}
          style={styles.remove}
        >
          <Icon name="close-rounded" size={14} tint={fixedColors.white} />
        </Pressable>
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: space(2) },
  name: { flex: 1, gap: space(1), marginRight: 40 },
  preview: { flex: 1, padding: space(5) },
  stage: { flex: 1, justifyContent: 'center' },
  writing: { paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(4) },
  caption: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space(2),
    minHeight: 45,
    paddingLeft: space(4),
    paddingRight: space(1.5),
    paddingVertical: space(1),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.muted
  },
  private: { backgroundColor: colors.private },
  text: { flex: 1, fontSize: 17, lineHeight: 25, maxHeight: 125, marginVertical: space(1.5) },
  // Smaller to the box around it than to the finger.
  emoji: { margin: -2 },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(4),
    paddingTop: space(2),
    paddingHorizontal: space(4),
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  thumbnails: { alignItems: 'center', flexGrow: 1 },
  thumbnailPlace: { width: 64, height: 72, alignItems: 'center', justifyContent: 'center' },
  thumbnail: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 5,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card
  },
  selected: { width: 58, height: 58, borderWidth: 3, borderColor: colors.primary },
  failed: { borderColor: colors.destructive },
  fillBox: { width: '100%', height: '100%' },
  veil: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(fixedColors.black, 0.4)
  },
  progress: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: 3,
    backgroundColor: fixedColors.white
  },
  remove: {
    position: 'absolute',
    top: 2,
    right: 0,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: withAlpha(fixedColors.black, 0.6)
  },
  add: {
    width: 52,
    height: 52,
    marginHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 5,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.mutedForeground
  },
  pressed: { backgroundColor: colors.chatHover },
  send: { width: 60, height: 60, borderRadius: 30, boxShadow: shadows.medium },
  count: {
    position: 'absolute',
    top: -2,
    right: -6,
    minWidth: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1),
    borderRadius: 12,
    backgroundColor: fixedColors.white,
    boxShadow: shadows.medium
  },
  countText: { color: fixedColors.ink, lineHeight: 20 }
}))
