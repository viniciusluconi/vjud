// Stands in front of the fictitious server as if it still had not been published with the app's routes, to prove that
// the app works with the web's session until then.
//
//   node antigo.mjs <porta> <porta do servidor>
import http from 'node:http'
import net from 'node:net'

const [port, server] = process.argv.slice(2).map(Number)
const isNew = (path) => /^\/api\/v1\/(app|notifications\/devices)\b/.test(path)
const NOT_FOUND = JSON.stringify({ status: 'error', message: 'Route not found', data: null })

http
  .createServer((request, response) => {
    const { method, url: path, headers } = request
    if (isNew(path)) {
      response.writeHead(404, { 'Content-Type': 'application/json' }).end(NOT_FOUND)
      return
    }
    const forward = http.request({ port: server, method, path, headers }, (answer) => {
      response.writeHead(answer.statusCode, answer.headers)
      answer.pipe(response)
    })
    forward.on('error', () => response.destroy())
    request.pipe(forward)
  })
  .on('upgrade', ({ method, url: path, rawHeaders }, socket, head) => {
    const lines = [`${method} ${path} HTTP/1.1`]
    for (let i = 0; i < rawHeaders.length; i += 2)
      lines.push(`${rawHeaders[i]}: ${rawHeaders[i + 1]}`)
    const forward = net.connect(server, () => {
      forward.write(`${lines.join('\r\n')}\r\n\r\n`)
      forward.write(head)
      socket.pipe(forward).pipe(socket)
    })
    forward.on('error', () => socket.destroy())
    socket.on('error', () => forward.destroy())
  })
  .listen(port)
