/** As in vitest: tries again until it no longer fails, for a second. */
async function waitFor(check: () => unknown) {
  for (let left = 20; ; left--) {
    try {
      return await check()
    } catch (error) {
      if (!left) throw error
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
}

// The web's tests import from vitest; under Jest the same functions are global.
module.exports = {
  describe,
  it,
  test,
  // In vitest it also takes what to say when it fails.
  expect: Object.assign((value: unknown) => expect(value), expect),
  beforeEach,
  afterEach,
  beforeAll,
  afterAll,
  vi: { ...jest, waitFor }
}
