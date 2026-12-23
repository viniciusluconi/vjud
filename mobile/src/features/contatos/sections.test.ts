import type { ContactListItem } from './queries'
import { sectionsOf } from './sections'

const people = (...emails: (string | null)[]) =>
  emails.map((email, index) => ({ id: index + 1, email }) as ContactListItem)
const read = (contacts: ContactListItem[]) =>
  sectionsOf(contacts, 'users.email').map(({ title, data }) => [title, data.map(({ id }) => id)])

test('contacts by e-mail keep the order of the server, with who has none at the end', () => {
  const first = people('123@exemplo.invalid', 'ana@exemplo.invalid', 'Álvaro@exemplo.invalid', null)
  expect(read(first)).toEqual([
    ['#', [1]],
    ['A', [2, 3]],
    ['#', [4]]
  ])
})
