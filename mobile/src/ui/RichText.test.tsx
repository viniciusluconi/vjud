import { fireEvent, screen } from '@testing-library/react-native'
import * as Clipboard from 'expo-clipboard'
import { Linking } from 'react-native'

import { configureClient } from '@/api/client'
import { useMedia } from '@/features/arquivos/media'
import { routes } from '@/navigation/routes'
import { renderUi } from '../../testes/render'
import { openWith, router } from '../../testes/router'
import { RichText } from './RichText'

const SERVER = 'https://vjud.exemplo.invalid'
const SESSION = { Authorization: 'Bearer vja_teste' }

jest.mock('expo-router', () => jest.requireActual('../../testes/router'))
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }))
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual('react')
  const { View } = jest.requireActual('react-native')
  return { Image: (props: object) => createElement(View, { testID: 'picture', ...props }) }
})

const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue()

beforeEach(() => {
  openWith()
  openURL.mockClear()
  configureClient({
    connection: () => ({ server: SERVER, headers: SESSION }),
    isOnline: () => true,
    onUnauthorized: () => undefined
  })
})

const sources = () => screen.getAllByTestId('picture').map(({ props }) => props.source)

test('a note is read with its lists, tables and quotes', async () => {
  await renderUi(
    <RichText html="<p>Combinado com o <strong>cliente</strong>:</p><ol><li><p>Entrada</p></li><li><p>Parcelas</p></li></ol><blockquote><p>Ok</p></blockquote><table><tbody><tr><th>Parcela</th><td>R$ 812,40</td></tr></tbody></table>" />
  )
  for (const text of ['cliente', '1.', 'Entrada', '2.', 'Parcelas', 'Ok', 'Parcela', 'R$ 812,40'])
    expect(screen.getByText(text)).toBeOnTheScreen()
})

test('a link opens outside the app, and a page of the app inside it', async () => {
  await renderUi(
    <RichText
      html={`<p><a href="https://exemplo.invalid/lei">A lei</a> e <a href="${SERVER}/contacts/4">o contato</a></p>`}
    />
  )
  await fireEvent.press(screen.getByRole('link', { name: 'A lei' }))
  expect(openURL).toHaveBeenCalledWith('https://exemplo.invalid/lei')
  await fireEvent.press(screen.getByRole('link', { name: 'o contato' }))
  expect(router.navigate).toHaveBeenCalledWith(routes.contact(4))
  expect(openURL).toHaveBeenCalledTimes(1)
})

test('an address that would run something is only text', async () => {
  await renderUi(<RichText html={`<p><a href="javascript:alert(1)">Clique</a></p>`} />)
  expect(screen.getByText('Clique')).toBeOnTheScreen()
  expect(screen.queryByRole('link')).toBeNull()
})

test('a picture of the server goes with the session, and one from outside without it', async () => {
  await renderUi(
    <RichText
      html={`<img src="${SERVER}/uploads/a1?sig=x&amp;exp=1"><img src="https://exemplo.invalid/b.png?token=2">`}
    />
  )
  expect(sources()).toEqual([
    expect.objectContaining({ uri: `${SERVER}/uploads/a1`, headers: SESSION }),
    expect.objectContaining({ uri: 'https://exemplo.invalid/b.png?token=2', headers: {} })
  ])
})

test('touching a picture opens it among the others of the text', async () => {
  await renderUi(
    <RichText
      html={`<img src="${SERVER}/uploads/a1?sig=x&amp;exp=1" alt="recibo.png"><ul><li><img src="https://exemplo.invalid/b.png" alt="fachada.png"></li></ul>`}
    />
  )
  await fireEvent.press(screen.getByLabelText('Abrir foto, fachada.png'))
  expect(useMedia.getState()).toEqual({
    index: 1,
    items: [
      { kind: 'image', path: `${SERVER}/uploads/a1`, name: 'recibo.png' },
      { kind: 'image', path: 'https://exemplo.invalid/b.png', name: 'fachada.png' }
    ]
  })
  expect(router.navigate).toHaveBeenCalled()
})

test('a picture that does not load leaves its name', async () => {
  await renderUi(<RichText html={`<img src="${SERVER}/uploads/a1" alt="recibo.png">`} />)
  await fireEvent(screen.getByTestId('picture'), 'error', { error: '404' })
  expect(screen.getByText('recibo.png')).toBeOnTheScreen()
})

test("an AI's answer has its code in a box that copies it, and titles as large as the text", async () => {
  const html =
    '<h2>Resumo</h2><pre><code class="language-sql">select 1;</code></pre><p>Veja <a href="/contacts/4">Ana</a></p>'
  await renderUi(<RichText answer size="base" html={html} />)
  expect(screen.getByRole('header', { name: 'Resumo' })).toHaveStyle({ fontSize: 17 })
  expect(screen.getByText('SQL')).toBeOnTheScreen()
  await fireEvent.press(screen.getByRole('button', { name: 'Copiar' }))
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith('select 1;')
  // Where it looked, with room around the name.
  await fireEvent.press(screen.getByRole('link', { name: /Ana/ }))
  expect(router.navigate).toHaveBeenCalledWith(routes.contact(4))
})
