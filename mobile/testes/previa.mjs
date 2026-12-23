// One address for the app in the browser: the API of the fictitious server and Metro's bundle, which the browser
// would refuse to mix.
//
//   node testes/previa.mjs [port] [server's port] [Metro's port]
import http from 'node:http'
import net from 'node:net'

const [port = 8080, api = 9100, metro = 8081] = process.argv.slice(2).map(Number)
const ofApi = (url) => /^\/(api|ws|uploads|images|favicon)/.test(url)
let token = ''

// In a browser the router counts no room for the clock and for the bar at the end of the phone. An iPhone's is put in
// the bundle, so the screens are seen where they will be.
const withRoom = (code) =>
  code.replace(
    /(ZERO_INSETS = Object\.freeze\(\{\s*top: )0(,\s*right: 0,\s*bottom: )0/,
    (_, top, bottom) => `${top}62${bottom}34`
  )

http
  .createServer((request, response) => {
    const target = ofApi(request.url) ? api : metro
    const auth = request.headers.authorization
    if (auth?.startsWith('Bearer ')) token = auth
    const headers = { ...request.headers, host: `localhost:${target}` }
    if (target === api && headers.origin) headers.origin = `http://localhost:${api}`
    const isBundle = target === metro && request.url.includes('.bundle')
    if (isBundle) delete headers['accept-encoding']
    const forward = http.request(
      { host: '127.0.0.1', port: target, path: request.url, method: request.method, headers },
      (answer) => {
        if (!isBundle) {
          response.writeHead(answer.statusCode, answer.headers)
          answer.pipe(response)
          return
        }
        const parts = []
        answer.on('data', (part) => parts.push(part))
        answer.on('end', () => {
          const { 'content-length': _, 'transfer-encoding': __, ...rest } = answer.headers
          response.writeHead(answer.statusCode, rest)
          response.end(withRoom(Buffer.concat(parts).toString()))
        })
      }
    )
    forward.on('error', () => {
      response.writeHead(502)
      response.end()
    })
    request.pipe(forward)
  })
  .on('upgrade', (request, socket, head) => {
    const target = ofApi(request.url) ? api : metro
    const upstream = net.connect(target, '127.0.0.1', () => {
      const headers = { ...request.headers, host: `localhost:${target}` }
      if (target === api) {
        headers.origin = `http://localhost:${api}`
        // A browser cannot send the session in the handshake, as the iPhone does. `?t=` says whose it is.
        const own = new URL(request.url, 'http://x').searchParams.get('t')
        headers.authorization = own ? `Bearer ${own}` : token
      }
      upstream.write(
        `${request.method} ${request.url} HTTP/1.1\r\n${Object.entries(headers)
          .map(([name, value]) => `${name}: ${value}`)
          .join('\r\n')}\r\n\r\n`
      )
      upstream.write(head)
      upstream.pipe(socket)
      socket.pipe(upstream)
    })
    upstream.on('error', () => socket.destroy())
    socket.on('error', () => upstream.destroy())
  })
  .listen(port)
console.log(`http://localhost:${port}`)
