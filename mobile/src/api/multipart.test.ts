import { encodeMultipart } from './multipart'

jest.mock('@/lib/files', () => ({
  readBytes: async (uri: string) => new TextEncoder().encode(`conteúdo de ${uri}`)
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
