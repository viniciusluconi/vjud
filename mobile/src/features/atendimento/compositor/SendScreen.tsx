import { Image } from 'expo-image'
import { useState, type Ref } from 'react'
import { Modal, Pressable, ScrollView, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardStickyView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { createStyles, space, useTheme, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { type } from '@/theme/typography'
import { IconButton } from '@/ui/Button'
import { Glass, OnGlass } from '@/ui/Glass'
import { confirm } from '@/ui/menus'
import { OverlayHost } from '@/ui/overlay'
import { useSize } from '@/ui/Screen'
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
import { Round } from './Round'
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

/**
 * SendScreen is WhatsApp's screen for files: the chosen one behind everything and, in glass over it, all of them small,
 * the caption, who gets them and send.
 */
export function SendScreen({ composer, field, start, visible, onClose, onClosed }: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const controls = useSize()
  const { content, place, conversation, kind, sending } = composer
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
  const to = isNote ? t('globals.terms.privateNote', 1) : fullName(conversation.contact)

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
        <View style={styles.screen} accessibilityLabel={t('conversation.media.sendPreview')}>
          {selected ? (
            <View
              style={[
                styles.stage,
                // Only a photo goes behind the glass: the rest is read, or has controls of its own.
                kindOfFile(selected.type) !== 'image' && {
                  top: insets.top + BAR,
                  bottom: controls.height + space(2)
                }
              ]}
            >
              <FilePreview
                key={selected.key}
                file={selected}
                onPages={(count) => setPages((before) => ({ ...before, [selected.key]: count }))}
              />
            </View>
          ) : null}

          <View style={[styles.top, { paddingTop: insets.top }]} pointerEvents="box-none">
            <Glass interactive>
              <IconButton
                header
                icon="close-rounded"
                label={t('globals.messages.close')}
                onPress={() => void discard()}
              />
            </Glass>
            <View style={styles.middle} pointerEvents="none">
              {selected && isNamed(selected) ? (
                <Glass style={styles.name}>
                  <Text weight="semibold" align="center" numberOfLines={1}>
                    {selected.name}
                  </Text>
                  {pages[selected.key] ? (
                    <Text size="12" color="mutedForeground" align="center">
                      {t(
                        'conversation.document.pages',
                        { count: pages[selected.key]! },
                        pages[selected.key]
                      )}
                    </Text>
                  ) : null}
                </Glass>
              ) : null}
            </View>
          </View>

          <KeyboardStickyView
            offset={{ opened: insets.bottom }}
            style={styles.end}
            pointerEvents="box-none"
          >
            <View
              {...controls.view}
              style={[styles.controls, { paddingBottom: insets.bottom + space(2) }]}
              pointerEvents="box-none"
            >
              {/* One that is already there needs no small copy of itself. */}
              {files.length > 1 || files.some(({ media }) => !media) ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  alwaysBounceHorizontal={false}
                  keyboardShouldPersistTaps="always"
                  style={styles.strip}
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
                </ScrollView>
              ) : null}

              <View>
                {emoji ? (
                  <EmojiPanel onPick={composer.insert} />
                ) : (
                  <Suggestions composer={composer} />
                )}
                <Glass tint={isNote ? 'private' : undefined} style={styles.caption}>
                  <OnGlass value>
                    <QuoteLine composer={composer} />
                    <View style={styles.writing}>
                      <View style={styles.beside}>
                        <Round
                          icon="library-add-outline-rounded"
                          label={t('conversation.media.addFile')}
                          loading={composer.choosing}
                          onPress={() =>
                            void chooseSource((source) => void composer.choose(source))
                          }
                        />
                      </View>
                      <MessageField
                        ref={field}
                        value={content.text}
                        onChangeText={composer.onChangeText}
                        onSelect={composer.onSelect}
                        onFocus={() => setEmoji(false)}
                        onBlur={composer.onBlur}
                        placeholder={t('conversation.media.addCaption')}
                        label={isNote ? t('globals.terms.privateNote', 1) : undefined}
                        style={styles.text}
                      />
                      <View style={styles.beside}>
                        <Round
                          icon={emoji ? 'keyboard-outline-rounded' : 'mood-outline-rounded'}
                          label={
                            emoji ? t('app.composer.closeEmoji') : t('globals.messages.addEmoji')
                          }
                          onPress={() => setEmoji(!emoji)}
                        />
                      </View>
                    </View>
                  </OnGlass>
                </Glass>
              </View>

              <View style={styles.final} pointerEvents="box-none">
                <View style={styles.fill} pointerEvents="none">
                  {to ? (
                    <Glass tint={isNote ? 'private' : undefined} style={styles.to}>
                      {isNote ? <Icon name="lock-rounded" size={14} color="warning600" /> : null}
                      <Text
                        weight="medium"
                        numberOfLines={1}
                        accessibilityLabel={isNote ? undefined : `${t('globals.terms.to')}: ${to}`}
                        style={styles.shrink}
                      >
                        {to}
                      </Text>
                    </Glass>
                  ) : null}
                </View>
                <Round
                  main
                  icon="send-rounded"
                  label={t('conversation.media.sendItems', { count: files.length }, files.length)}
                  loading={sending}
                  onPress={() => void composer.send()}
                >
                  {files.length > 1 ? (
                    <View style={styles.count}>
                      <Text
                        size="12"
                        weight="semibold"
                        color="background"
                        tabular
                        allowFontScaling={false}
                      >
                        {files.length}
                      </Text>
                    </View>
                  ) : null}
                </Round>
              </View>
            </View>
          </KeyboardStickyView>
        </View>
        <OverlayHost active={open} />
        <Toaster inside />
      </GestureHandlerRootView>
    </Modal>
  )
}

/** The buttons at the top, with the room under them. */
const BAR = 54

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
  const { scheme } = useTheme()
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
                {/* Light over the veil, in both themes. */}
                <Spinner size={20} color={scheme === 'dark' ? 'foreground' : 'primaryForeground'} />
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

const FIELD = 44

const useStyles = createStyles((colors) => ({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  stage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center'
  },
  top: { flexDirection: 'row', gap: space(2), paddingHorizontal: space(4) },
  // As much at the other end as the button takes, so the name is in the middle.
  middle: { flex: 1, minWidth: 0, alignItems: 'center', marginRight: 44 + space(2) },
  name: { maxWidth: '100%', minHeight: 44, justifyContent: 'center', paddingHorizontal: space(4) },
  end: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  controls: { gap: space(2), paddingHorizontal: space(4) },
  strip: { flexGrow: 0, marginHorizontal: -space(4) },
  thumbnails: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(3)
  },
  thumbnailPlace: { width: 64, height: 68, alignItems: 'center', justifyContent: 'center' },
  thumbnail: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 0.5,
    borderColor: colors.input,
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
    top: 0,
    right: 0,
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: withAlpha(fixedColors.black, 0.6)
  },
  caption: { minHeight: FIELD, borderRadius: FIELD / 2 },
  writing: { flexDirection: 'row', alignItems: 'flex-end' },
  beside: { height: FIELD, justifyContent: 'center', paddingHorizontal: 2 },
  // What does not fit is cut a little before the edge of the glass.
  text: {
    ...type('base'),
    flex: 1,
    minWidth: 0,
    maxHeight: 124,
    marginVertical: space(1),
    paddingVertical: 7
  },
  final: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  to: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space(1.5),
    maxWidth: '100%',
    minHeight: 34,
    paddingHorizontal: space(3.5)
  },
  shrink: { flexShrink: 1 },
  count: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1),
    borderRadius: 10,
    backgroundColor: colors.foreground
  }
}))
