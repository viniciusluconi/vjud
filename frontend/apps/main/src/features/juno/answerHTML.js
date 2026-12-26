// Readies the HTML of Juno's answers, which the server renders from Markdown and escapes: code with
// its language and a copy button, tables that scroll sideways, links to the panel's conversations as
// WhatsApp's source chips, and, while an answer arrives, each new word fading in.
import { h, render } from 'vue'
import IconContentCopy from '~icons/material-symbols/content-copy-outline-rounded'

const FADE_MS = 250

function dressCode (root, copyLabel) {
  for (const pre of root.querySelectorAll('pre')) {
    const language = /language-(\S+)/.exec(pre.querySelector('code')?.className || '')?.[1] || ''
    const box = document.createElement('div')
    box.className = 'juno-code'
    const bar = document.createElement('div')
    bar.className = 'juno-code-bar'
    const name = document.createElement('span')
    name.textContent = language
    const copy = document.createElement('button')
    copy.type = 'button'
    copy.dataset.copyCode = ''
    copy.setAttribute('aria-label', copyLabel)
    render(h(IconContentCopy, { 'aria-hidden': 'true' }), copy)
    bar.append(name, copy)
    pre.replaceWith(box)
    box.append(bar, pre)
  }
}

function dressTables (root) {
  for (const table of root.querySelectorAll('table')) {
    const box = document.createElement('div')
    box.className = 'juno-table'
    table.replaceWith(box)
    box.append(table)
  }
}

function dressLinks (root) {
  for (const link of root.querySelectorAll('a[href]')) {
    if (link.getAttribute('href').startsWith('/')) {
      link.className = 'juno-chip'
    } else {
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
    }
  }
}

// Each update replaces the whole answer, so a word still fading picks up where it was.
function fadeWords (root, seen, now) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const texts = []
  while (walker.nextNode()) texts.push(walker.currentNode)
  let index = 0
  for (const text of texts) {
    const parts = []
    let fading = false
    for (const part of text.data.split(/(\s+)/)) {
      if (!part.trim()) {
        parts.push(part)
        continue
      }
      const age = now - (seen[index] ??= now)
      index++
      if (age >= FADE_MS) {
        parts.push(part)
        continue
      }
      const word = document.createElement('span')
      word.className = 'juno-word'
      word.style.animationDelay = `${-Math.round(age)}ms`
      word.textContent = part
      parts.push(word)
      fading = true
    }
    if (fading) text.replaceWith(...parts)
  }
}

/**
 * @param {string} html
 * @param {{ copyLabel: string, seen?: number[] | null, now?: number }} options seen holds when each
 *   word was first shown and is filled in here; without it nothing fades
 */
export function dressAnswer (html, { copyLabel, seen = null, now = 0 }) {
  const template = document.createElement('template')
  template.innerHTML = html
  const root = template.content
  if (seen) fadeWords(root, seen, now)
  dressCode(root, copyLabel)
  dressTables(root)
  dressLinks(root)
  return template.innerHTML
}
