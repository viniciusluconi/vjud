import { cleanEmail, emailDocument, touchedPicture } from './email'

const RUN = "document.title='x'"

// What an e-mail may try against the screen that shows it.
const HOSTILE = `<html><head>
<meta http-equiv="refresh" content="0;url=https://exemplo.invalid/fuga"><base href="https://exemplo.invalid/">
<link rel="stylesheet" href="https://exemplo.invalid/x.css"><title>Título</title>
<style>body { background: #ff0000 } @import url(https://exemplo.invalid/y.css);</style>
</head><body onload="${RUN}">
<p onclick="${RUN}">Texto</p>
<div style="position:fixed;top:0;width:100vw;height:100vh;background:#000">COBERTURA</div>
<iframe src="https://exemplo.invalid/quadro">quadro</iframe>
<object data="https://exemplo.invalid/objeto.swf">objeto</object>
<form action="https://exemplo.invalid/roubo"><input type="password" name="senha"><button>Entrar</button></form>
<p><a href="javascript:${RUN}">Script</a> <a href="https://exemplo.invalid/ok" target="_blank">Comum</a>
<a href="vjud://conta">App</a> <a href="/admin">Servidor</a></p>
<svg onload="${RUN}"><circle r="8"/></svg>
<script>${RUN}</script><img src="x-invalido" onerror="${RUN}">
<img src="https://exemplo.invalid/foto.png" srcset="https://exemplo.invalid/2x.png 2x" width="600" height="200" alt="Foto &quot;1&quot;">
</body></html>`

test('an e-mail keeps its text, layout and pictures', () => {
  const { body, styles } = cleanEmail(
    '<html><head><style><!--\np.MsoNormal { margin: 0cm }\n--></style></head><body lang="PT-BR"><div class="WordSection1"><p class="MsoNormal">Aprovado: <b>10 &lt; 12</b> &amp; pronto&nbsp;</p><table width="600" cellpadding="6"><tr bgcolor="#f4f7fb"><td colspan="2" align="right">R$ 10,00</td></tr></table><img src="https://exemplo.invalid/logo.png?a=1&amp;b=2" width="48"><br></div></body></html>'
  )
  expect(body).toBe(
    '<div class="WordSection1"><p class="MsoNormal">Aprovado: <b>10 &lt; 12</b> &amp; pronto\u00a0</p><table width="100%" cellpadding="6"><tr bgcolor="#f4f7fb"><td colspan="2" align="right">R$ 10,00</td></tr></table><a href="imagem:0"><img width="48" src="https://exemplo.invalid/logo.png?a=1&amp;b=2"></a><br></div>'
  )
  expect(styles.trim()).toBe('p.MsoNormal { margin: 0cm }')
})

test('nothing in it can run, leave, ask for a password or cover the screen', () => {
  const page = emailDocument(HOSTILE, 1)
  const { body } = cleanEmail(HOSTILE)
  expect(page).not.toMatch(/<(script|iframe|object|form|input|button|svg|base|link)\b/i)
  expect(page).not.toMatch(
    /javascript:|vjud:|onload|onclick|onerror|refresh|srcset|roubo|fuga|\/admin/i
  )
  expect(page).not.toMatch(/position\s*:|height:\s*100vh/i)
  expect(body).toContain('<a>Script</a> <a href="https://exemplo.invalid/ok">Comum</a>')
  expect(body).toContain('<a>App</a> <a>Servidor</a>')
  expect(body).toContain('Texto')
  expect(body).toContain('COBERTURA')
  expect(body).toContain('Entrar')
  expect(body).not.toContain('Título')
  expect(body).toContain('width="100%" height="200"')
  expect(body).toContain('alt="Foto &quot;1&quot;"')
})

test('the page itself forbids everything but pictures and its own styles', () => {
  const page = emailDocument('<p>Oi</p>', 1.3)
  expect(page).toMatch(
    /Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: http:; base-uri 'none'; form-action 'none'/
  )
  expect(page).toContain('content="no-referrer"')
  expect(page).toContain('-webkit-text-size-adjust: 130%')
})

test('what was made for the screen of a computer fills the phone, with letters of the same size', () => {
  const { body, styles } = cleanEmail(
    '<style>.w { max-width: 600px; width: 600px } .c { width:280px } @media (max-width:480px) { .c { width: 100% } }</style>' +
      '<table width="640" style="width:480.0pt; min-width:600px"><tr><td width="500">a</td><td style="width: 440px">b</td><td width="50%">c</td></tr></table>' +
      '<img src="https://exemplo.invalid/a.png" width="600" style="width:600px">'
  )
  expect(styles.trim()).toBe(
    '.w { max-width: 600px; width: 100% } .c { width:280px } @media (max-width:480px) { .c { width: 100% } }'
  )
  expect(body).toBe(
    '<table width="100%" style="width:100%; min-width:600px"><tr><td width="auto">a</td><td style="width: auto">b</td><td width="50%">c</td></tr></table>' +
      '<a href="imagem:0"><img width="100%" style="width:100%" src="https://exemplo.invalid/a.png"></a>'
  )
})

describe('the pictures of an e-mail', () => {
  const photo = (name: string) => `<img src="https://exemplo.invalid/${name}.jpg" alt="${name}">`

  test('each one can be touched, and the viewer turns them like pages', () => {
    const { body, pictures } = cleanEmail(`<p>${photo('frente')}</p><p>${photo('verso')}</p>`)
    expect(body).toMatch(/<a href="imagem:0"><img [^>]*frente[^>]*><\/a>.*<a href="imagem:1"><img/)
    expect(pictures).toEqual([
      { address: 'https://exemplo.invalid/frente.jpg', label: 'frente' },
      { address: 'https://exemplo.invalid/verso.jpg', label: 'verso' }
    ])
    expect(touchedPicture('imagem:1')).toBe(1)
    expect(touchedPicture('https://exemplo.invalid/imagem:1')).toBeUndefined()
  })

  test('as in the web, one with a link around it is shown too', () => {
    const { body } = cleanEmail(
      `<a href="https://exemplo.invalid/site" style="padding:8px"><span>${photo('faixa')}</span></a>`
    )
    expect(body).toMatch(
      /^<a href="imagem:0" [^>]*style="padding:8px"[^>]*><span><img [^>]*><\/span><\/a>$/
    )
  })

  test('a link with words around it still opens its page', () => {
    const { body } = cleanEmail(`<a href="https://exemplo.invalid/site">${photo('seta')} Ler</a>`)
    expect(body).toMatch(/^<a href="https:\/\/exemplo.invalid\/site"><img [^>]*> Ler<\/a>$/)
  })

  test('the mark that tells the sender it was opened is not one of them', () => {
    const { pictures } = cleanEmail(
      '<img src="https://exemplo.invalid/m.gif" width="1" height="1">'
    )
    expect(pictures).toEqual([])
  })
})

test('a picture that cannot be shown leaves no hole, unless it has a name', () => {
  expect(cleanEmail('<img src="x-invalido" width="1"><img src="cid:logo" alt="Logo">').body).toBe(
    '<img alt="Logo">'
  )
})

test('a style cannot end before its time and become a page', () => {
  const { styles } = cleanEmail(
    '<style>a{} </stposition:x}yle><meta http-equiv="refresh" content="0"></style><p>Oi</p>'
  )
  expect(styles).not.toContain('<')
})

test('the place of a background is not a fixed position', () => {
  expect(
    cleanEmail('<p style="background-position: center; position : fixed; color: red">x</p>').body
  ).toBe('<p style="background-position: center; ; color: red">x</p>')
})

test('an e-mail with thousands of tables, one inside the other, is still read', () => {
  const { body } = cleanEmail(
    `${'<table><tr><td>'.repeat(20_000)}fundo${'</td></tr></table>'.repeat(20_000)}`
  )
  expect(body).toContain('fundo')
  expect(cleanEmail('').body).toBe('')
})
