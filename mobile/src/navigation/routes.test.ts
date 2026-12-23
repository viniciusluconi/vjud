import { routeOfWebPath, routes } from './routes'

test.each([
  ['/viajud/intimacoes/projudi', routes.notices('projudi')],
  ['/viajud/inicio', routes.home()],
  ['/viajud/processos/12/peca', routes.case(12, 'peca')],
  ['/viajud/processos', routes.cases()],
  ['/inboxes/assigned/conversation/5b0c?scrollTo=9f1a', routes.conversation('5b0c', '9f1a')],
  ['/inboxes/teams/3/conversation/5b0c', routes.conversation('5b0c')],
  ['/inboxes/all', routes.conversations()],
  ['/contacts/8', routes.contact(8)]
])('a notification with %s opens its screen', (path, route) => {
  expect(routeOfWebPath(path)).toEqual(route)
})

test('a page the app does not have opens nothing', () => {
  expect(routeOfWebPath('/admin/users')).toBeNull()
  expect(routeOfWebPath('')).toBeNull()
})
