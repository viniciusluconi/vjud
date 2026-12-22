// The outside services of the inboxes, on this machine: Meta's Graph API (WhatsApp) and a mail server.
import crypto from 'node:crypto'
import net from 'node:net'

import { localOnly } from './comum.mjs'

export const WHATSAPP = {
  phoneNumberId: '100000000000001',
  wabaId: '200000000000001',
  accessToken: 'token-ficticio-da-meta',
  appSecret: 'segredo-ficticio-do-app',
  verifyToken: 'verificacao-ficticia',
  display: '+55 11 90000-0000'
}

// The message with this text stays pending: its answer takes long and is always a refusal, and a trigger
// (semear.mjs) keeps the server from marking it as failed. The server sends one message of a conversation at
// a time, lowest id first, so this one has the highest id and gives way when another is waiting.
export const STUCK_TEXT =
  'Segue o endereço do escritório para a assinatura do acordo na quarta-feira.'
export const STUCK_ID = 2_000_000_000
const STUCK_SECONDS = 25

const refusal = (message, code = 100) => ({
  error: { message, type: 'OAuthException', code, error_user_msg: message, fbtrace_id: 'FICTICIO' }
})

/**
 * GraphApi answers what the server asks Meta. Messages are accepted, and the deliveries and the reading are
 * sent back through the webhook, signed as Meta does.
 */
export class GraphApi {
  constructor({ server, db }) {
    localOnly(new URL(server).hostname, 'O endereço do servidor')
    this.server = server
    this.db = db
    this.counter = 0
    this.media = new Map()
    this.templates = []
    this.sent = []
  }

  /** handle gives [status, body] for a request below /meta, or null when the address is unknown. */
  async handle(method, path, body, raw) {
    const [, , id, resource] = path.split('/')
    if (!id) return null
    if (resource === 'messages' && method === 'POST') return this.accept(body)
    if (resource === 'media' && method === 'POST') {
      const mediaId = `midia-${++this.counter}`
      this.media.set(mediaId, raw.length)
      return [200, { id: mediaId }]
    }
    if (resource === 'phone_numbers') {
      return [
        200,
        { data: [{ id: WHATSAPP.phoneNumberId, display_phone_number: WHATSAPP.display }] }
      ]
    }
    if (resource === 'subscribed_apps') return [200, { success: true }]
    if (resource === 'message_templates') return [200, { data: this.templates, paging: {} }]
    if (!resource && method === 'GET') {
      return [
        200,
        { id, display_phone_number: WHATSAPP.display, verified_name: 'Escritório Exemplo' }
      ]
    }
    return null
  }

  async accept(body) {
    if (body?.status === 'read') return [200, { success: true }]
    const text = body?.text?.body || ''
    if (text === STUCK_TEXT) {
      await this.waitForTurn()
      return [400, refusal('Resposta fictícia: a mensagem continua na fila.', 131000)]
    }
    const id = `wamid.FICTICIO${Date.now()}${++this.counter}`
    this.sent.push({ id, para: body?.to, tipo: body?.type, texto: text || undefined })
    ;['sent', 'delivered', 'read'].forEach((status, index) =>
      setTimeout(() => this.report(id, body?.to, status), 1200 + index * 1800)
    )
    return [
      200,
      {
        messaging_product: 'whatsapp',
        contacts: [{ input: body?.to, wa_id: body?.to }],
        messages: [{ id }]
      }
    ]
  }

  waitForTurn() {
    return this.db.exec(`DO $$ BEGIN
      FOR i IN 1..${STUCK_SECONDS * 2} LOOP
        PERFORM 1 FROM conversation_messages m JOIN conversation_messages s ON s.id = ${STUCK_ID}
          WHERE m.conversation_id = s.conversation_id AND m.id < s.id AND m.status = 'pending' AND NOT m.private;
        EXIT WHEN FOUND;
        PERFORM pg_sleep(0.5);
      END LOOP;
    END $$;`)
  }

  report(id, to, status) {
    const timestamp = String(Math.floor(Date.now() / 1000))
    return this.webhook({ statuses: [{ id, status, timestamp, recipient_id: to }] }).catch(() => {})
  }

  /** receive delivers a text as if the client had written it now. */
  receive({ from, name, text }) {
    const id = `wamid.RECEBIDA${Date.now()}${++this.counter}`
    const timestamp = String(Math.floor(Date.now() / 1000))
    return this.webhook({
      contacts: [{ profile: { name }, wa_id: from }],
      messages: [{ from, id, timestamp, type: 'text', text: { body: text } }]
    })
  }

  async webhook(value) {
    const body = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: WHATSAPP.wabaId,
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: WHATSAPP.display,
                  phone_number_id: WHATSAPP.phoneNumberId
                },
                ...value
              }
            }
          ]
        }
      ]
    })
    const signature = crypto.createHmac('sha256', WHATSAPP.appSecret).update(body).digest('hex')
    const inbox = await this.db.one(
      "SELECT id FROM inboxes WHERE channel = 'whatsapp' ORDER BY id LIMIT 1"
    )
    const response = await fetch(`${this.server}/webhooks/whatsapp/${inbox.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${signature}` },
      body
    })
    if (!response.ok) throw new Error(`O servidor recusou a mensagem (${response.status}).`)
  }
}

/** startMailServer accepts every message and throws it away, keeping only the addresses. */
export function startMailServer(port) {
  const received = []
  const server = net.createServer((socket) => {
    let data = false
    let mail = { de: '', para: [] }
    let rest = ''
    const say = (line) => socket.write(`${line}\r\n`)
    socket.on('error', () => {})
    say('220 correio ficticio')
    socket.on('data', (chunk) => {
      rest += chunk.toString('utf8')
      let end
      while ((end = rest.indexOf('\r\n')) >= 0) {
        const line = rest.slice(0, end)
        rest = rest.slice(end + 2)
        if (data) {
          if (line !== '.') continue
          data = false
          received.push(mail)
          mail = { de: '', para: [] }
          say('250 recebida')
          continue
        }
        const command = line.slice(0, 4).toUpperCase()
        if (command === 'EHLO') socket.write('250-correio ficticio\r\n250 8BITMIME\r\n')
        else if (command === 'DATA') {
          data = true
          say('354 envie')
        } else if (command === 'QUIT') {
          say('221 ate logo')
          socket.end()
        } else {
          if (command === 'MAIL') mail.de = (/<([^>]*)>/.exec(line) || [])[1] || ''
          if (command === 'RCPT') mail.para.push((/<([^>]*)>/.exec(line) || [])[1] || '')
          say('250 ok')
        }
      }
    })
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve({ server, received }))
  })
}
