import { AVATAR_COLORS } from '@/shared/atendimento'
import { colors } from '@/theme/values.generated'
import { avatarColor } from './avatar'

test('the theme has every colour that the web gives to a name', () => {
  const given = Array.from({ length: 200 }, (_, index) => avatarColor(`Contato ${index}`))
  expect(new Set(given.map(({ surface }) => surface)).size).toBe(AVATAR_COLORS.length)
  for (const { surface, content } of given) {
    expect(colors.light).toHaveProperty(surface)
    expect(colors.light).toHaveProperty(content)
  }
})
