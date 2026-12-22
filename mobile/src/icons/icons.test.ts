import fs from 'node:fs'

import * as generator from '../../scripts/gerar-icones'

test('every icon the screens name is drawn', () => {
  // When this fails: run `npm run icones`.
  expect(fs.readFileSync(generator.OUTPUT, 'utf8')).toBe(generator.generate())
})
