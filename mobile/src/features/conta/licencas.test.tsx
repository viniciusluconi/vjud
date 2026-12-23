import { fireEvent, screen } from '@testing-library/react-native'
import { Linking } from 'react-native'

import '@/session'
import { dependencies } from '../../../package.json'
import { renderUi, signInAs } from '../../../testes/render'
import { router } from '../../../testes/router'
import { LicencesScreen, LicenceScreen } from './LicencesScreen'
import { appLicence, licences } from './licencas.generated'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))

test('every library of the app has its licence', () => {
  // Without it, run: npm run licencas
  expect(Object.keys(dependencies).filter((name) => !licences[name])).toEqual([])
  expect(Object.values(licences).every((text) => text.length > 100)).toBe(true)
  expect(appLicence).toContain('GNU AFFERO GENERAL PUBLIC LICENSE')
})

test('the code of the app is one touch away', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
  signInAs([])
  await renderUi(<LicencesScreen />)
  await fireEvent.press(screen.getByText('Código-fonte desta versão'))
  expect(open).toHaveBeenCalledWith(
    expect.stringContaining('https://github.com/viniciusluconi/vjud/tree/')
  )
  await fireEvent.press(screen.getByText('Material Symbols'))
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/conta/licenca',
    params: { nome: 'Material Symbols' }
  })
})

test('a licence shows its whole text', async () => {
  await renderUi(<LicenceScreen name="zustand" />)
  expect(screen.getByText(/Permission is hereby granted/)).toBeOnTheScreen()
})
