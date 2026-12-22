import { avatarColor as webColor } from '../../../frontend/shared-ui/utils/avatar'
import { avatarColor } from './avatar'

const NAMES = [
  'Marina Souza',
  '  marina   SOUZA ',
  'Metalúrgica Modelo Ltda.',
  'João 🙂',
  '+55 11 91234 5678',
  'Zé',
  '',
  null
]

test.each(NAMES)('%p has the same colour as in the web', (name) => {
  const color = webColor(name)!.replace(/-./g, (dash) => dash[1]!.toUpperCase())
  const { surface, content } = avatarColor(name)
  expect(surface.toLowerCase()).toBe(`avatar${color}surface`.toLowerCase())
  expect(content.toLowerCase()).toBe(`avatar${color}content`.toLowerCase())
})
