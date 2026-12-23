const { generateKeyPairSync, verify } = require('crypto')

const { createToken, missingAt, outcome } = require('./testflight')

const build = (processingState, internalBuildState) => ({
  data: [{ attributes: { processingState } }],
  included: internalBuildState
    ? [{ type: 'buildBetaDetails', attributes: { internalBuildState } }]
    : []
})

test('the pass is signed with the key and lasts a few minutes', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const key = privateKey.export({ type: 'pkcs8', format: 'pem' })
  const token = createToken({ keyId: 'CHAVE', issuer: 'emissor', key }, 1_800_000_000_000)
  const [header, payload, signature] = token.split('.')
  expect(JSON.parse(Buffer.from(header, 'base64url'))).toEqual({
    alg: 'ES256',
    kid: 'CHAVE',
    typ: 'JWT'
  })
  expect(JSON.parse(Buffer.from(payload, 'base64url'))).toEqual({
    iss: 'emissor',
    iat: 1_800_000_000,
    exp: 1_800_000_900,
    aud: 'appstoreconnect-v1'
  })
  expect(
    verify(
      'sha256',
      Buffer.from(`${header}.${payload}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature, 'base64url')
    )
  ).toBe(true)
})

test.each([
  [{ data: [] }, 'waiting'],
  [build('PROCESSING'), 'waiting'],
  [build('VALID', 'PROCESSING'), 'waiting'],
  [build('VALID', 'READY_FOR_BETA_TESTING'), 'done'],
  [build('VALID', 'IN_BETA_TESTING'), 'done'],
  [build('INVALID'), 'failed'],
  [build('VALID', 'MISSING_EXPORT_COMPLIANCE'), 'failed']
])('reads how the processing is going (%#)', (answer, state) => {
  expect(outcome(answer).state).toBe(state)
})

describe('what is still missing at Apple', () => {
  const identifier = (...capabilities) => ({
    data: [
      {
        attributes: { identifier: 'com.viniciusluconi.vjud' },
        relationships: { bundleIdCapabilities: { data: capabilities.map((id) => ({ id })) } }
      }
    ],
    included: [
      { id: 'meu', attributes: { capabilityType: 'PUSH_NOTIFICATIONS' } },
      { id: 'de-outro', attributes: { capabilityType: 'PUSH_NOTIFICATIONS' } },
      { id: 'compras', attributes: { capabilityType: 'IN_APP_PURCHASE' } }
    ]
  })
  const app = { id: '1' }
  const internal = [{ attributes: { isInternalGroup: true } }]

  test.each([
    [
      'nothing registered',
      { identifiers: { data: [] }, groups: [] },
      ['identificador', 'app Vjud']
    ],
    ['no push', { identifiers: identifier('compras'), app, groups: internal }, ['Push']],
    ['no app', { identifiers: identifier('meu'), groups: [] }, ['app Vjud']],
    ['no testers', { identifiers: identifier('meu'), app, groups: [] }, ['teste interno']],
    [
      "a key that is not an administrator's",
      { identifiers: identifier('meu'), app, groups: internal, admin: false },
      ['Admin']
    ],
    ['all registered', { identifiers: identifier('meu'), app, groups: internal }, []]
  ])('%s', (_name, registered, words) => {
    const missing = missingAt({ admin: true, ...registered })
    expect(missing).toHaveLength(words.length)
    words.forEach((word, index) => expect(missing[index]).toContain(word))
  })
})
