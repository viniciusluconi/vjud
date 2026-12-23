import { fireEvent, screen } from '@testing-library/react-native'
import type { ReactNode } from 'react'
import { View } from 'react-native'

import { renderUi } from '../../testes/render'
import { Footer, Screen } from './Screen'
import { Header, HeaderAction } from './Header'
import { usePullToRefresh } from './rows'
import { ScrollView } from './scroll'
import { Loading } from './Spinner'
import { Text } from './Text'

jest.mock('expo-router', () => jest.requireActual('../../testes/router'))

const layout = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 402, height } } })

function List({ children }: { children?: ReactNode }) {
  return (
    <ScrollView
      testID="lista"
      contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
      refreshControl={usePullToRefresh(async () => undefined)}
    >
      {children}
    </ScrollView>
  )
}

const padding = () => screen.getByTestId('lista').props.contentContainerStyle.flat().at(-1)

test('a list begins after the header and ends before the bar of the phone', async () => {
  await renderUi(
    <Screen header={<Header title="Processos" />}>
      <List />
    </Screen>
  )
  await fireEvent(screen.getByTestId('cabecalho'), 'layout', layout(168))
  expect(padding()).toEqual({ paddingTop: 168 + 16, paddingBottom: 34 + 24 })
  expect(screen.getByTestId('lista').props.refreshControl.props.progressViewOffset).toBe(168)
})

test('a bar at the end of the screen takes the place of the one of the phone', async () => {
  await renderUi(
    <Screen
      footer={
        <Footer>
          <Text>Salvar</Text>
        </Footer>
      }
    >
      <List />
    </Screen>
  )
  await fireEvent(screen.getByTestId('rodape'), 'layout', layout(102))
  expect(padding()).toEqual({ paddingTop: 16, paddingBottom: 102 + 24 })
})

test('what is in a list does not count the bars again', async () => {
  await renderUi(
    <Screen header={<Header title="Processos" />}>
      <List>
        <Loading />
      </List>
    </Screen>
  )
  await fireEvent(screen.getByTestId('cabecalho'), 'layout', layout(168))
  expect(screen.getByRole('progressbar')).toHaveStyle({ paddingTop: 24, paddingBottom: 24 })
})

test('out of a list, what is loading stays between the bars', async () => {
  await renderUi(
    <Screen header={<Header title="Processos" />}>
      <Loading />
    </Screen>
  )
  await fireEvent(screen.getByTestId('cabecalho'), 'layout', layout(168))
  expect(screen.getByRole('progressbar')).toHaveStyle({
    paddingTop: 168 + 24,
    paddingBottom: 34 + 24
  })
})

test('the first screen of a tab has a large title, read once', async () => {
  await renderUi(
    <Screen
      header={
        <Header
          title="Processos"
          main={<HeaderAction icon="add-rounded" label="Cadastrar" onPress={() => undefined} />}
        />
      }
    >
      <View />
    </Screen>
  )
  expect(screen.getAllByRole('header')).toHaveLength(1)
  expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Cadastrar' })).toBeEnabled()
})
