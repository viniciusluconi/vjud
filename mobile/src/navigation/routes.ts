import type { Href } from 'expo-router'

import type { NoticeFilter } from '@/api/types/viajud'
import { readQuery } from '@/lib/text'
import type { CaseTab } from '@/shared/viajud'

// Every screen's address, in one place. A screen is opened with `router.navigate(routes.case(12))`.
export const routes = {
  home: (): Href => '/inicio',
  /** The list of a court; without one, the last that was open. */
  notices: (system?: string, filter?: NoticeFilter): Href => ({
    pathname: '/intimacoes',
    params: { tribunal: system, filtro: filter }
  }),
  cases: (): Href => '/processos',
  case: (id: number, tab?: CaseTab): Href => ({
    pathname: '/processo/[id]',
    params: { id: String(id), aba: tab }
  }),
  registerCase: (): Href => '/cadastrar-processo',
  calculation: (): Href => '/calculo',
  rules: (): Href => '/aprendizado',

  // Orders to a court. They open over everything and only close by their own buttons.
  fileProjudi: (ids: number[]): Href => ({
    pathname: '/protocolo/projudi',
    params: { ids: ids.join(',') }
  }),
  fileEproc: (ids: number[]): Href => ({
    pathname: '/protocolo/eproc',
    params: { ids: ids.join(',') }
  }),
  waiveProjudi: (id: number, notice: string): Href => ({
    pathname: '/renuncia/projudi',
    params: { id: String(id), chave: notice }
  }),
  waiveEproc: (id: number): Href => ({ pathname: '/renuncia/eproc', params: { id: String(id) } }),
  /** The page of a case over the list of the ones whose order had no answer, to go back to the others. */
  checkCase: (id: number): Href => ({
    pathname: '/conferencia/[id]',
    params: { id: String(id), aba: 'intimacoes' }
  }),

  /** A file in the viewer. Use `openFile`. */
  file: (): Href => '/arquivo',

  /** Photos and videos over the whole screen. Use `openMedia`. */
  media: (): Href => '/midia',

  conversations: (): Href => '/conversas',
  /** An open conversation, at a message when there is one to show. */
  conversation: (uuid: string, message?: string): Href => ({
    pathname: '/conversa/[uuid]',
    params: { uuid, mensagem: message }
  }),
  conversationDetails: (uuid: string): Href => ({
    pathname: '/conversa/detalhes',
    params: { uuid }
  }),
  /** The photos, documents and links of a conversation, by month. */
  sharedMedia: (uuid: string): Href => ({ pathname: '/conversa/midia', params: { uuid } }),
  /** The search in the messages of a conversation. */
  conversationSearch: (uuid: string): Href => ({ pathname: '/conversa/busca', params: { uuid } }),
  /** The photos, documents and links of every conversation. */
  mediaHub: (): Href => '/midias',
  /** The private chat with the AI about a conversation. */
  juno: (uuid: string): Href => ({ pathname: '/conversa/juno', params: { uuid } }),
  /** The person's own conversation with Juno. */
  junoChat: (): Href => '/juno',
  junoInfo: (): Href => '/juno/dados',
  /** What the person sent to Juno. */
  junoFiles: (): Href => '/juno/arquivos',
  junoSearch: (): Href => '/juno/busca',
  junoStarred: (): Href => '/juno/favoritas',
  /** A chat with the AI about the cases and conversations. */
  assistant: (id: string): Href => ({ pathname: '/assistente/[id]', params: { id } }),
  /** The search in every conversation, already with a term when there is one. */
  search: (term?: string): Href => ({ pathname: '/busca', params: { termo: term || undefined } }),
  /** Writes to someone first, or already to a contact. `template` skips who is in the linked phone's WhatsApp. */
  newConversation: (contact?: number, template?: 'modelo'): Href => ({
    pathname: '/nova-conversa',
    params: { contato: contact === undefined ? undefined : String(contact), por: template }
  }),
  /** The empty chat with who was just chosen. Use `chatWith`. */
  newChat: (): Href => '/conversa/nova',
  /** Creates a saved view, or changes one. */
  view: (id?: number): Href => ({
    pathname: '/visualizacao',
    params: { id: id === undefined ? undefined : String(id) }
  }),

  contacts: (): Href => '/contatos',
  contact: (id: number): Href => ({ pathname: '/contatos/[id]', params: { id: String(id) } }),
  newContact: (): Href => '/contatos/novo',
  editContact: (id: number): Href => ({ pathname: '/contatos/editar', params: { id: String(id) } }),

  more: (): Href => '/mais',
  notifications: (): Href => '/notificacoes',
  notificationSettings: (): Href => '/conta/avisos',
  profile: (): Href => '/conta/perfil',
  devices: (): Href => '/conta/aparelhos',
  licences: (): Href => '/conta/licencas',
  licence: (name: string): Href => ({ pathname: '/conta/licenca', params: { nome: name } }),

  signIn: (): Href => '/entrar',
  forgotPassword: (): Href => '/redefinir-senha'
}

/**
 * routeOfWebPath turns a page of the web, which is what notifications carry, into the app's screen. Null
 * when the app does not have it.
 */
export function routeOfWebPath(path: string): Href | null {
  const parts = path.split('?')[0]!.split('/').filter(Boolean)
  const query = readQuery(path)
  if (parts[0] === 'viajud') {
    if (parts[1] === 'intimacoes') return routes.notices(parts[2])
    if (parts[1] === 'processos') {
      const id = Number(parts[2])
      return id ? routes.case(id, parts[3] as CaseTab | undefined) : routes.cases()
    }
    if (parts[1] === 'calculo') return routes.calculation()
    if (parts[1] === 'aprendizado') return routes.rules()
    return routes.home()
  }
  if (parts[0] === 'inboxes') {
    if (parts.at(-1) === 'juno') return routes.junoChat()
    const uuid = parts[parts.indexOf('conversation') + 1]
    return parts.includes('conversation') && uuid
      ? routes.conversation(uuid, query.scrollTo)
      : routes.conversations()
  }
  if (parts[0] === 'contacts') {
    const id = Number(parts[1])
    return id ? routes.contact(id) : routes.contacts()
  }
  return null
}
