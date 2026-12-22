import mitt from 'mitt'

// What changed on the server, from the websocket to the open screen:
// `processos` (ids), `listas` (systems), `novas` ({ sistema, nome, quantidade }), `reconnect`, and
// `refresh`, sent by the screens themselves after an action.
export const viajudEvents = mitt()
