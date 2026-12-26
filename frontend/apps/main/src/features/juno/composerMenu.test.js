// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { commandOf, findTrigger, linkMentions, matchCommands, mentionName, mentionsIn, withCommand, withMention } from './composerMenu'

const commands = [
  { key: 'learn', name: 'aprender', description: 'Ensina algo à IA', needs: 'text' },
  { key: 'memory', name: 'memória', description: 'Mostra o que a IA lembra', needs: '' },
  { key: 'reply', name: 'responder', description: 'Escreve a resposta', needs: 'conversation' }
]
const at = (text, mentions) => findTrigger(text, text.length, mentions)

describe('what opens a list', () => {
  it('is a slash only at the beginning', () => {
    expect(at('/apr')).toEqual({ kind: 'command', query: 'apr', from: 0, to: 4 })
    expect(at('/aprender que')).toBe(null)
    expect(at('hoje 12/1')).toBe(null)
  })
  it('is an at sign that starts a word', () => {
    expect(at('veja @João S')).toEqual({ kind: 'mention', query: 'João S', from: 5, to: 12 })
    expect(at('ana@exemplo')).toBe(null)
    expect(at('veja @ ')).toBe(null)
    expect(at('veja @João Souza e', [{ name: 'João Souza' }])).toBe(null)
  })
})

it('finds commands without accents, by name first', () => {
  expect(matchCommands(commands, 'memo').map((c) => c.key)).toEqual(['memory'])
  expect(matchCommands(commands, 'ensina').map((c) => c.key)).toEqual(['learn'])
  expect(commandOf(commands, '/MEMORIA')).toEqual({ command: commands[1], alone: true })
  expect(commandOf(commands, '/learn algo')).toEqual({ command: commands[0], alone: false })
  expect(commandOf(commands, '/nada')).toBe(null)
})

it('writes what was picked and keeps the rest', () => {
  expect(withCommand('/res', at('/res'), commands[2])).toEqual({ text: '/responder @', caret: 12 })
  expect(withMention('veja @jo agora', findTrigger('veja @jo agora', 8), 'João')).toEqual({ text: 'veja @João agora', caret: 11 })
  expect(mentionName({ name: 'Ana  Lima', uuid: 'b', number: '7' }, [{ name: 'Ana Lima', uuid: 'a' }])).toBe('Ana Lima #7')
  expect(mentionsIn('oi @Ana', [{ name: 'Ana' }, { name: 'Bia' }])).toEqual([{ name: 'Ana' }])
})

it('links each mention to its conversation, the longest name first', () => {
  const html = linkMentions('<p>@Ana Lima &lt;b&gt; e <code>@Ana</code></p>', [{ name: 'Ana', uuid: 'a' }, { name: 'Ana Lima', uuid: 'b' }])
  expect(html).toBe('<p><a href="/inboxes/all/conversation/b" data-conversation="b">@Ana Lima</a> &lt;b&gt; e <code>@Ana</code></p>')
  expect(linkMentions('<b>x</b>', null)).toBe('<b>x</b>')
})
