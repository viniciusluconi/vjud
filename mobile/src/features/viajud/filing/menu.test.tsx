import { act, screen } from '@testing-library/react-native'

import { routes } from '@/navigation/routes'
import { openMenu } from '../../../../modules/visualizador'
import {
  button,
  later,
  openApp,
  openReview,
  pause,
  press,
  readReview,
  times
} from '../../../../testes/court'
import { serve, type Asked } from '../../../../testes/server'

// On an iPhone a list of a few options is the system's own menu, which is not a sheet of the app.
jest.mock('../../../../modules/visualizador', () => ({
  ...jest.requireActual('../../../../modules/visualizador'),
  hasMenus: true,
  openMenu: jest.fn()
}))
jest.mock('@/ui/anchor', () => ({ touched: jest.fn(), lastTouched: () => 12 }))

const BASE = '/api/v1/viajud/protocolos/projudi'
const ORDER = `POST ${BASE}`
const SEND = 'Assinar e protocolar 1 processo'

const item = {
  id: 1,
  numero: '0001-1',
  versao: 2,
  assinatura: 'sig1',
  intimacoes: 1,
  arquivos: [{ nome: 'Petição.pdf', caminho: 'x/Petição.pdf' }]
}

let asked: Asked[]

const closed: [string, number][] = [
  ['the option already chosen', 0],
  ['nothing', -1]
]
test.each(closed)(
  'the last button waits for the menu to leave, also when %s was chosen',
  async (_, answer) => {
    asked = serve({
      [`POST ${BASE}/previa`]: {
        itens: [item],
        certificado: { titular: 'ESCRITORIO', validade: '2027-07-24T10:00:00Z', digital: 'd1' }
      },
      [`POST ${BASE}/catalogo`]: {
        tipos: { '20': 'PETIÇÃO - ALVARÁ', '30': 'PETIÇÃO - MANIFESTAÇÃO' },
        sugestao: '20',
        token: 'cat1',
        assinatura: 'sig1',
        versao: 2
      },
      [ORDER]: { enfileirados: [1], recusados: [] }
    })
    await openApp()
    await openReview(routes.fileProjudi([1]))
    await screen.findByText('Peças para protocolo (1)')
    await readReview()
    expect(button(SEND)).toBeEnabled()

    const menu = later<number | undefined>()
    jest.mocked(openMenu).mockReturnValueOnce(menu.promise)
    const { onClick } = button('Tipo de movimento').props
    await act(async () => void onClick({}))
    expect(openMenu).toHaveBeenCalled()
    expect(button(SEND)).toBeDisabled()

    // A second touch, meant for the menu that has just closed.
    await menu.answer(answer)
    await press(SEND)
    expect(times(asked, ORDER)).toBe(0)
    await pause()
    expect(button(SEND)).toBeEnabled()
  }
)
