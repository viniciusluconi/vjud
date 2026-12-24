// The emoji of the panel's picker: which there are, how one is found and in which skin tone it goes.
import { useStorage } from '@vueuse/core'
import { foldText } from '@main/features/viajud/lib/text'

const RECENT_MAX = 24

// Shared by every picker of this browser: the last ones picked, and the skin tone last chosen for each.
export const recentEmojis = useStorage('recentEmojis', [])
export const emojiTones = useStorage('emojiTones', {})

export function rememberEmoji (emoji) {
  recentEmojis.value = [emoji, ...recentEmojis.value.filter((other) => other !== emoji)].slice(0, RECENT_MAX)
}

const splitWords = (text) => foldText(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

// A country's flag is written as the two letters of its code.
const regionOf = (emoji) => {
  const letters = [...emoji].map((char) => char.codePointAt(0) - 0x1f1e6)
  if (letters.length !== 2 || letters.some((letter) => letter < 0 || letter > 25)) return ''
  return String.fromCharCode(...letters.map((letter) => letter + 65))
}

/**
 * WhatsApp Web's emoji by category, in its order, each with the words that find it in a language.
 * emojiList.txt has a line for each, with its words in Portuguese and in English. The countries' flags
 * have none there: the browser knows the names.
 *
 * @param {string} locale
 * @param {string} flag the word that finds every flag
 */
export async function loadEmojis (locale, flag) {
  const { default: text } = await import('./emojiList.txt?raw')
  const column = locale.startsWith('pt') ? 1 : 2
  const regions = new Intl.DisplayNames([locale], { type: 'region' })
  const categories = []
  for (const line of text.split('\n')) {
    if (!line) continue
    if (line.startsWith('# ')) {
      categories.push({ key: line.slice(2), emojis: [] })
      continue
    }
    const fields = line.split('\t')
    const region = regionOf(fields[0])
    categories.at(-1).emojis.push({
      emoji: fields[0],
      words: splitWords(region ? `${flag} ${regions.of(region)}` : fields[column])
    })
  }
  return categories
}

/** The emoji that have every word typed, or words that start with them; whole words come first. */
export function searchEmojis (categories, typed) {
  const terms = splitWords(typed)
  if (!terms.length) return []
  const whole = []
  const begun = []
  for (const { emoji, words } of categories.flatMap((category) => category.emojis)) {
    if (terms.every((term) => words.includes(term))) whole.push(emoji)
    else if (terms.every((term) => words.some((word) => word.startsWith(term)))) begun.push(emoji)
  }
  return [...whole, ...begun]
}

// No skin tone, which is yellow, then from the lightest to the darkest.
export const TONES = ['', '🏻', '🏼', '🏽', '🏾', '🏿']

/** Whether an emoji can still take a skin tone. Families have people in them but take none. */
export const takesTone = (emoji) =>
  /\p{Emoji_Modifier_Base}/u.test(emoji) && !/\p{Emoji_Modifier}/u.test(emoji) && !emoji.includes('\u200d🧒')

/** The emoji with a skin tone on everyone in it. */
export const withTone = (emoji, tone) =>
  tone ? emoji.replace(/(\p{Emoji_Modifier_Base})\uFE0F?/gu, `$1${tone}`) : emoji
