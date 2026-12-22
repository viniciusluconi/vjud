// The web's tests import from vitest; under Jest the same functions are global.
module.exports = {
  describe,
  it,
  test,
  expect,
  beforeEach,
  afterEach,
  beforeAll,
  afterAll,
  vi: jest
}
