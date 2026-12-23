import { fireEvent, screen } from '@testing-library/react-native'
import { Linking } from 'react-native'

import { configureClient } from '@/api/client'
import { useMedia } from '@/features/arquivos/media'
import { renderUi } from '../../testes/render'
import { router } from '../../testes/router'
import { EmailBody } from './EmailBody'

jest.mock('expo-router', () => jest.requireActual('../../testes/router'))
// The page itself is native: what matters here is what it receives and what is done with what it tells.
jest.mock('../../modules/visualizador', () => {
  const { createElement } = jest.requireActual('react')
  const { View } = jest.requireActual('react-native')
  return { EmailPage: (props: object) => createElement(View, { testID: 'page', ...props }) }
})

const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue()

const page = () => screen.getByTestId('page')

const picture = (signature: string) =>
  `<p>Segue o comprovante</p><img src="https://vjud.exemplo.invalid/uploads/a1?sig=${signature}&amp;exp=1">`

beforeEach(() => {
  openURL.mockClear()
  configureClient({
    connection: () => ({
      server: 'https://vjud.exemplo.invalid',
      headers: { Authorization: 'Bearer vja_teste' }
    }),
    isOnline: () => true,
    onUnauthorized: () => undefined
  })
})

test('the page is as tall as its content', async () => {
  await renderUi(<EmailBody html="<p>Olá</p>" />)
  await fireEvent(page(), 'height', 320)
  expect(page()).toHaveStyle({ height: 320 })
})

test('an e-mail that comes back to the screen has its height from the start', async () => {
  const view = await renderUi(<EmailBody html={picture('x')} />)
  expect(page()).toHaveStyle({ height: 1 })
  await fireEvent(page(), 'height', 540)
  await view.unmount()
  // Even with its pictures signed again.
  await renderUi(<EmailBody html={picture('y')} />)
  expect(page()).toHaveStyle({ height: 540 })
  expect(page().props.html).toContain('sig=y')
})

test('a link opens outside, and only after the touch', async () => {
  await renderUi(<EmailBody html='<a href="https://exemplo.invalid/nota">Nota</a>' />)
  expect(openURL).not.toHaveBeenCalled()
  await fireEvent(page(), 'link', 'https://exemplo.invalid/nota')
  expect(openURL).toHaveBeenCalledWith('https://exemplo.invalid/nota')
})

test('touching a picture opens it among the others of the e-mail', async () => {
  await renderUi(
    <EmailBody html='<img src="https://vjud.exemplo.invalid/uploads/a1?sig=x&amp;exp=1" alt="frente.jpg"><img src="https://exemplo.invalid/verso.jpg">' />
  )
  await fireEvent(page(), 'link', 'imagem:1')
  expect(openURL).not.toHaveBeenCalled()
  expect(router.navigate).toHaveBeenCalledWith('/midia')
  expect(useMedia.getState()).toMatchObject({
    index: 1,
    items: [
      { path: 'https://vjud.exemplo.invalid/uploads/a1', name: 'frente.jpg' },
      { path: 'https://exemplo.invalid/verso.jpg', name: 'Foto' }
    ]
  })
})

test('new signatures of the same pictures do not draw the page again, and another text does', async () => {
  const view = await renderUi(<EmailBody html={picture('primeira')} />)
  const first = page().props.html
  expect(first).toContain('sig=primeira')
  await view.rerender(<EmailBody html={picture('segunda')} />)
  expect(page().props.html).toBe(first)
  await view.rerender(<EmailBody html="<p>Texto corrigido</p>" />)
  expect(page().props.html).toContain('Texto corrigido')
})
