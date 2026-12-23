import { screen } from '@testing-library/react-native'

import { renderUi } from '../../../../testes/render'
import { MediaGrid } from './MediaGrid'
import { attachment } from './testMessages'

jest.mock('./videoPoster', () => ({ useVideoPoster: () => undefined }))

test('an album says how many more photos it has', async () => {
  const files = [1, 2, 3, 4, 5, 6].map((n) => attachment({ uuid: `f${n}`, name: `foto-${n}.jpg` }))
  await renderUi(
    <MediaGrid
      files={files}
      box={{ width: 300, height: 300 }}
      onRatio={() => undefined}
      onOpen={() => undefined}
    />
  )
  const labels = screen.getAllByRole('imagebutton').map(({ props }) => props.accessibilityLabel)
  expect(labels).toEqual([
    'Abrir foto, foto-1.jpg',
    'Abrir foto, foto-2.jpg',
    'Abrir foto, foto-3.jpg',
    'Abrir foto, foto-4.jpg, +2'
  ])
})
