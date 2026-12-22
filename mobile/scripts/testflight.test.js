const { generateKeyPairSync, verify } = require('crypto')

const { createToken, outcome } = require('./testflight')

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
