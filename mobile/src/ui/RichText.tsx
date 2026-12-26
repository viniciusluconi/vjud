import { Image } from 'expo-image'
import { createContext, Fragment, use, useState, type ReactNode } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  Text as NativeText,
  View,
  type TextStyle
} from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { openLink } from '@/navigation/links'
import { useBackOnline } from '@/realtime/network'
import { createStyles, radius, space, useTheme, withAlpha, type Colors } from '@/theme'
import { fonts, type, type TextSize } from '@/theme/typography'
import { IconButton } from './Button'
import { readHtml, type Block, type Cell, type Picture, type Run } from './html'
import { openPictures, pictureSource } from './pictures'
import { copyText } from './rows'
import { Text, type TextProps } from './Text'

export { htmlToText } from './html'

type Look = Pick<TextProps, 'size' | 'color' | 'weight' | 'selectable'>

interface Props extends Omit<Look, 'weight'> {
  /** HTML written in the web's editor, or by the server: paragraphs, lists, bold, links, quotes, tables. */
  html: string
  /** It is what an AI answers in a conversation, with the look WhatsApp gives to its own. */
  answer?: boolean
}

/** Its titles are as large as the text, what is copied from it is in a box, and the pages of the app stand out. */
const Answer = createContext(false)

/** RichText draws the HTML of a note, of an agent's answer or of the AI with native text. */
export function RichText({ html, answer = false, ...look }: Props) {
  const blocks = readHtml(html)
  const pictures = picturesIn(blocks)
  return (
    <Answer value={answer}>
      <Blocks
        blocks={blocks}
        look={look}
        onOpenPicture={(picture) => openPictures(pictures, pictures.indexOf(picture))}
      />
    </Answer>
  )
}

/** picturesIn lists the pictures of a text, which the viewer turns like pages. */
function picturesIn(blocks: Block[]): Picture[] {
  return blocks.flatMap((block) => {
    if (block.kind === 'image') return [block.picture]
    if (block.kind === 'quote') return picturesIn(block.blocks)
    if (block.kind === 'list') return block.items.flatMap((item) => picturesIn(item.blocks))
    if (block.kind === 'table') return block.rows.flat().flatMap((cell) => picturesIn(cell.blocks))
    return []
  })
}

interface BlocksProps {
  blocks: Block[]
  look: Look
  onOpenPicture: (picture: Picture) => void
}

/** What has more room around it in an answer. */
const APART: Block['kind'][] = ['code', 'quote', 'list', 'table']

function Blocks({ blocks, look, onOpenPicture }: BlocksProps) {
  const styles = useStyles()
  const answer = use(Answer)

  const inside = (nested: Block[], change?: Look) => (
    <Blocks blocks={nested} look={{ ...look, ...change }} onOpenPicture={onOpenPicture} />
  )

  const draw = (block: Block): ReactNode => {
    switch (block.kind) {
      case 'text':
        return (
          <Text {...look}>
            <Runs runs={block.runs} size={look.size} />
          </Text>
        )
      case 'heading': {
        const size = answer ? look.size : 'xl'
        return (
          <Text
            {...look}
            size={size}
            weight={answer ? 'semibold' : 'bold'}
            accessibilityRole="header"
          >
            <Runs runs={block.runs} size={size} />
          </Text>
        )
      }
      case 'code': {
        const code = (
          <Text {...look} style={monospace(look.size)}>
            {block.text}
          </Text>
        )
        return answer ? (
          <CodeBox text={block.text} language={block.language}>
            {code}
          </CodeBox>
        ) : (
          code
        )
      }
      case 'image':
        return <TextPicture picture={block.picture} onPress={() => onOpenPicture(block.picture)} />
      case 'quote':
        return (
          <View style={styles.quote}>{inside(block.blocks, { color: 'mutedForeground' })}</View>
        )
      case 'list':
        return (
          <View>
            {block.items.map(({ marker, blocks: item }, index) => (
              <View key={index} style={styles.item}>
                <Text {...look} align="right" style={styles.marker}>
                  {marker}
                </Text>
                <View style={styles.shrink}>{inside(item)}</View>
              </View>
            ))}
          </View>
        )
      case 'table':
        return <Table rows={block.rows} inside={inside} />
      case 'line':
        return <View style={styles.line} />
    }
  }

  // A text alone lies in a bubble as any other text does.
  if (blocks.length === 1 && blocks[0]!.kind === 'text') return draw(blocks[0]!)
  return (
    <View style={styles.blocks}>
      {blocks.map((block, index) =>
        answer && APART.includes(block.kind) ? (
          <View
            key={index}
            style={[index > 0 && styles.apart, index < blocks.length - 1 && styles.apartBelow]}
          >
            {draw(block)}
          </View>
        ) : (
          <Fragment key={index}>{draw(block)}</Fragment>
        )
      )}
    </View>
  )
}

/** CodeBox is a piece of code to be copied, under a bar that says what it is written in. Its lines slide sideways. */
function CodeBox({
  text,
  language = '',
  children
}: {
  text: string
  language?: string
  children: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={styles.code}>
      <View style={styles.codeBar}>
        <Text size="xs" color="mutedForeground" numberOfLines={1} style={styles.shrink}>
          {language.toUpperCase()}
        </Text>
        <IconButton
          icon="content-copy-outline-rounded"
          size="icon-sm"
          color="mutedForeground"
          label={t('globals.terms.copy')}
          onPress={() => void copyText(text, t('globals.messages.copied'))}
        />
      </View>
      <ScrollView
        horizontal
        scrollsToTop={false}
        alwaysBounceHorizontal={false}
        contentContainerStyle={styles.codeText}
      >
        {children}
      </ScrollView>
    </View>
  )
}

// ---------------------------------------------------------------- text

const MONOSPACE = Platform.select({ ios: 'Menlo', default: 'monospace' })

const sizeOf = (size: TextSize = 'sm') => type(size).fontSize!

/** Letters of the same width look larger than the others at the same size. */
const monospace = (size?: TextSize): TextStyle => ({
  fontFamily: MONOSPACE,
  fontSize: sizeOf(size) * 0.9
})

/** A page of the app, in an answer: a chip, as WhatsApp shows where its AI looked. */
const isChip = (run: Run, answer: boolean) => answer && Boolean(run.link?.startsWith('/'))

const chipStyle = (size: TextSize | undefined, colors: Colors): TextStyle => ({
  ...fonts.semibold,
  fontSize: sizeOf(size) * 0.8,
  color: colors.mutedForeground,
  backgroundColor: withAlpha(colors.foreground, 0.06)
})

function styleOf(run: Run, size: TextSize | undefined, colors: Colors): TextStyle {
  const { bold, italic, strike } = run
  const underline = run.underline || (run.link && !run.mention)
  return {
    ...(run.mention
      ? {
          ...fonts.semibold,
          color: colors.link
        }
      : run.link
        ? { color: colors.link }
        : {}),
    ...(bold && italic ? fonts.boldItalic : bold ? fonts.bold : italic ? fonts.italic : {}),
    ...(run.code ? monospace(size) : {}),
    ...(run.small ? { fontSize: sizeOf(size) * 0.75 } : {}),
    ...(underline && strike
      ? { textDecorationLine: 'underline line-through' }
      : underline
        ? { textDecorationLine: 'underline' }
        : strike
          ? { textDecorationLine: 'line-through' }
          : {})
  }
}

function Runs({ runs, size }: { runs: Run[]; size?: TextSize }) {
  const { colors } = useTheme()
  const answer = use(Answer)
  return runs.map((run, index) => {
    const chip = isChip(run, answer)
    return (
      <NativeText
        key={index}
        style={chip ? chipStyle(size, colors) : styleOf(run, size, colors)}
        onPress={run.link ? () => void openLink(run.link!) : undefined}
        accessibilityRole={run.link ? 'link' : undefined}
      >
        {chip ? `\u2009${run.text}\u2009` : run.text}
      </NativeText>
    )
  })
}

// ---------------------------------------------------------------- pictures

// The room for a picture until its size is known.
const UNKNOWN = { width: 240, height: 180 }

function TextPicture({ picture, onPress }: { picture: Picture; onPress: () => void }) {
  const styles = useStyles()
  const [loaded, setLoaded] = useState<{ width: number; height: number }>()
  const [broken, setBroken] = useState(false)
  useBackOnline(() => setBroken(false))
  const source = pictureSource(picture.address)
  if (!source || broken) {
    return (
      <View style={styles.broken}>
        <Icon name="hide-image-outline-rounded" color="mutedForeground" />
        <Text size="xs" color="mutedForeground" style={styles.shrink}>
          {picture.label || t('conversation.document.previewUnavailable')}
        </Text>
      </View>
    )
  }
  const { width, height } =
    loaded ?? (picture.width && picture.height ? (picture as typeof UNKNOWN) : UNKNOWN)
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="imagebutton"
      accessibilityLabel={
        picture.label
          ? t('conversation.media.openPhoto', { name: picture.label })
          : t('conversation.media.image')
      }
      style={styles.picture}
    >
      <Image
        source={source}
        cachePolicy="memory"
        contentFit="contain"
        transition={100}
        onLoad={({ source: { width, height } }) => {
          if (width && height) setLoaded({ width, height })
        }}
        onError={() => setBroken(true)}
        style={[styles.fits, { width: picture.width ?? width, aspectRatio: width / height }]}
      />
    </Pressable>
  )
}

// ---------------------------------------------------------------- tables

const NARROW = 108
const WIDE = 144

/** Table keeps its columns readable: with more than two it may be wider than the room, and slides sideways. */
function Table({
  rows,
  inside
}: {
  rows: Cell[][]
  inside: (blocks: Block[], change?: Look) => ReactNode
}) {
  const styles = useStyles()
  const columns = Math.max(...rows.map((row) => row.reduce((sum, cell) => sum + cell.columns, 0)))
  const [room, setRoom] = useState(Infinity)
  const width = columns > 2 ? NARROW : Math.min(WIDE, Math.floor((room - 1) / columns))
  return (
    <ScrollView
      horizontal
      scrollsToTop={false}
      alwaysBounceHorizontal={false}
      onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.width)}
      style={styles.fits}
      contentContainerStyle={styles.table}
    >
      <View>
        {rows.map((row, index) => (
          <View key={index} style={styles.row}>
            {row.map((cell, at) => (
              <View
                key={at}
                style={[
                  styles.cell,
                  { width: width * cell.columns },
                  cell.header && styles.headerCell
                ]}
              >
                {inside(cell.blocks, cell.header ? { weight: 'semibold' } : undefined)}
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  )
}

const useStyles = createStyles((colors) => ({
  blocks: { gap: space(2) },
  apart: { marginTop: space(2) },
  apartBelow: { marginBottom: space(2) },
  code: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    borderCurve: 'continuous'
  },
  codeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: space(3),
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  codeText: { paddingHorizontal: space(3), paddingVertical: space(2.5) },
  quote: { borderLeftWidth: 2, borderLeftColor: colors.border, paddingLeft: space(3) },
  item: { flexDirection: 'row' },
  marker: { minWidth: space(5), marginRight: space(2) },
  // Never wider than its text, so a bubble with only a list is as narrow as it can be.
  shrink: { flexShrink: 1 },
  line: { height: 1, backgroundColor: colors.border },
  picture: { alignSelf: 'flex-start', maxWidth: '100%' },
  fits: { maxWidth: '100%', flexGrow: 0 },
  broken: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  table: {
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm / 2,
    overflow: 'hidden'
  },
  row: { flexDirection: 'row' },
  cell: {
    borderLeftWidth: 1,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space(2),
    paddingVertical: space(1.5)
  },
  headerCell: { backgroundColor: colors.muted }
}))
