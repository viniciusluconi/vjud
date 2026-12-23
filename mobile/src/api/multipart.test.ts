import { encodeMultipart } from './multipart'

jest.mock('@/lib/files', () => ({
  readBytes: async (uri: string) => {
    if (uri === 'apagado.pdf') throw new Error('No such file')
    return new TextEncoder().encode(`conteúdo de ${uri}`)
  }
}))

const decode = (body: Uint8Array) => new TextDecoder().decode(body)

test('keeps the order of the fields and the names with accents', async () => {
  const { body, contentType } = await encodeMultipart(
    [
      ['pedido', '{"confirmar":true}'],
      ['anexos', { uri: 'a.pdf', name: 'Petição inicial.pdf', type: 'application/pdf' }],
      ['anexos', { uri: 'b.pdf', name: 'Procuração.pdf', type: 'application/pdf' }]
    ],
    'LIMITE'
  )
  expect(contentType).toBe('multipart/form-data; boundary=LIMITE')
  expect(decode(body)).toBe(
    [
      '--LIMITE',
      'Content-Disposition: form-data; name="pedido"',
      '',
      '{"confirmar":true}',
      '--LIMITE',
      'Content-Disposition: form-data; name="anexos"; filename="Petição inicial.pdf"',
      'Content-Type: application/pdf',
      '',
      'conteúdo de a.pdf',
      '--LIMITE',
      'Content-Disposition: form-data; name="anexos"; filename="Procuração.pdf"',
      'Content-Type: application/pdf',
      '',
      'conteúdo de b.pdf',
      '--LIMITE--',
      ''
    ].join('\r\n')
  )
})

test('a name cannot break the request', async () => {
  const { body } = await encodeMultipart(
    [['arquivo', { uri: 'x', name: 'a"\r\nX-Outro: 1.pdf', type: 'application/pdf' }]],
    'L'
  )
  expect(decode(body)).toContain('filename="a%22%0D%0AX-Outro: 1.pdf"')
})

test('a file that cannot be read is told as one, and as nothing sent', async () => {
  const file = { uri: 'apagado.pdf', name: 'a.pdf', type: 'application/pdf' }
  await expect(encodeMultipart([['arquivo', file]])).rejects.toMatchObject({
    kind: 'input',
    uncertain: false,
    message: 'Não foi possível ler o arquivo escolhido. Nada foi enviado.'
  })
})
