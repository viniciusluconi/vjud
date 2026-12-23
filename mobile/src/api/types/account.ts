/** The agent's presence. `away_manual` was chosen by the person; `away` came from idleness. */
export type Availability = 'online' | 'away' | 'away_manual' | 'offline' | 'away_and_reassigning'

export interface AgentTeam {
  id: number
  name: string
  emoji: string | null
}

/** GET /agents/me */
export interface CurrentAgent {
  id: number
  first_name: string
  last_name: string
  email: string | null
  avatar_url: string | null
  availability_status: Availability
  roles: string[]
  permissions: string[]
  teams: AgentTeam[]
}

export interface SsoProvider {
  id: number
  name: string
  logo_url: string
  disabled?: boolean
}

/** GET /config: what the sign-in screen needs, public. */
export interface PublicConfig {
  'app.site_name'?: string
  'app.logo_url'?: string
  'app.lang'?: string
  'app.sso_providers'?: SsoProvider[]
  'auth.local_login_enabled'?: boolean
}

/** What this server offers to the app beyond the web's routes. Null in a server without them. */
export interface AppInfo {
  session: boolean
  oidc: boolean
  push: boolean
  /** How far the last message of each conversation got, for the list. Servers from before it do not say. */
  last_messages?: boolean
}

export interface AppSession {
  id: number
  device_name: string
  device_model: string
  app_version: string
  created_at: string
  last_used_at: string
  expires_at: string
  current: boolean
}
