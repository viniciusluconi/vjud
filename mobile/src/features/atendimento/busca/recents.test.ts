import AsyncStorage from '@react-native-async-storage/async-storage'

import { clearRecents, forgetOpened, rememberOpened, restoreRecents, useRecents } from './recents'

const KEY = 'vjud.conversas.recentes'
const now = () => useRecents.getState().uuids
const saved = async () => JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null')

beforeEach(async () => {
  clearRecents()
  await AsyncStorage.clear()
})

test('the one opened last comes first, each once, and no more than ten', async () => {
  for (const uuid of ['a', 'b', 'c', 'a']) rememberOpened(uuid)
  expect(now()).toEqual(['a', 'c', 'b'])
  for (let index = 0; index < 12; index++) rememberOpened(`c${index}`)
  expect(now()).toHaveLength(10)
  expect(now()[0]).toBe('c11')
  // Only which ones they are stays on the phone.
  expect(await saved()).toEqual(now())
})

test('the ones of the last time come after what was opened now', async () => {
  await AsyncStorage.setItem(KEY, '["b","a"]')
  rememberOpened('c')
  await AsyncStorage.setItem(KEY, '["b","a"]')
  await restoreRecents()
  expect(now()).toEqual(['c', 'b', 'a'])
})

test('what cannot be read does not stop anything', async () => {
  await AsyncStorage.setItem(KEY, 'isto não é uma lista')
  await expect(restoreRecents()).resolves.toBeUndefined()
  expect(now()).toEqual([])
})

test('one that is gone is forgotten, and clearing leaves nothing on the phone', async () => {
  rememberOpened('a')
  rememberOpened('b')
  forgetOpened('b')
  expect(await saved()).toEqual(['a'])
  clearRecents()
  expect(now()).toEqual([])
  expect(await AsyncStorage.getItem(KEY)).toBeNull()
})
