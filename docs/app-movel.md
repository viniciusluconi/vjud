# App móvel

O app fica em `mobile/` (React Native com Expo). Ele usa as mesmas rotas do web. Só três coisas são próprias dele: a sessão, o aviso no
aparelho e a situação da última mensagem na lista de conversas. As três são opcionais: num servidor sem estas rotas, o app entra com a sessão
do web, que dura menos, não recebe avisos e mostra na lista só o texto da última mensagem.

## Rotas

Base `/api/v1`, no envelope do libredesk.

| Método e caminho | Quem pode | Corpo → resposta |
|---|---|---|
| GET `/app/info` | qualquer um | → `{session, oidc, push, last_messages}`: o que este servidor oferece ao app. `push` só é verdadeiro com a chave da Apple |
| POST `/app/sessions` | qualquer um | `{email, password, platform, device_name, device_model, app_version}` → `{token, expires_at, user}` |
| GET `/app/sessions` | agente | → aparelhos em que o agente está: `[{id, device_name, device_model, platform, app_version, created_at, last_used_at, expires_at, current}]` |
| DELETE `/app/sessions/{id}` | agente | encerra um aparelho; `current` é o que pede |
| GET `/app/oidc/authorize?challenge=&state=` | janela de entrada | → volta ao app em `vjud://entrar?code=&state=` ou `?error=&state=` |
| POST `/app/oidc/exchange` | qualquer um | `{code, verifier, platform, device_name, …}` → como `/app/sessions` |
| GET `/app/last-messages?uuids=` | agente com `messages:read` | conversas separadas por vírgula, até 50 → `[{conversation_uuid, uuid, type, private, status, provider_status, sender_id, sender_type, content_type, file_name, files, created_at, contact_last_seen_at}]` |
| PUT `/notifications/devices` | app | `{token, environment: production\|sandbox}`: este aparelho passa a receber os avisos |
| DELETE `/notifications/devices` | app | este aparelho para de receber |

## Sessão

O token começa com `vja_` e vai em `Authorization: Bearer`, também no WebSocket. O banco guarda só o hash dele (`app_sessions`). O navegador
nunca manda esse cabeçalho sozinho, por isso ele dispensa o `X-CSRFTOKEN`.

A sessão acaba depois de `app.server.app_session_lifetime` sem uso (30 dias), quando a pessoa a encerra, ou quando o agente troca a senha, é
desativado ou apagado.

Tirar a pessoa do provedor externo não encerra a sessão do aparelho, que se renova com o uso. Desative o agente no painel.

## Entrada por provedor externo

1. O app sorteia um `verifier` e abre, na janela de entrada do iPhone, `/api/v1/oidc/{id}/login?next=/api/v1/app/oidc/authorize?challenge=…&state=…`.
   O `challenge` é o SHA-256 do `verifier` em base64url (PKCE).
2. O provedor devolve a pessoa para a rota de sempre do web, que cria a sessão e segue para o `next`.
3. `/app/oidc/authorize` troca essa sessão, que tem de ter acabado de nascer, por um código de uso único que vale 2 minutos, e volta ao app.
4. O app manda o código e o `verifier` em `/app/oidc/exchange` e recebe o token.

O código também deixa de valer se, nesse meio tempo, a senha mudar ou o agente for desativado. Nada muda no cadastro do provedor: o endereço
de retorno é o mesmo do web.

## Última mensagem na lista

`/app/last-messages` diz até onde a última mensagem de cada conversa chegou e se tem arquivo, para o app mostrar as confirmações e o ícone, como
no WhatsApp. O painel lê o mesmo em `last_message_info`, que já vem em cada conversa da lista; os dois precisam escolher a mesma mensagem.

- É a mesma mensagem de onde veio o `last_message` da conversa. Notas e atividades contam. O e-mail que repete o chat para quem saiu dele, não.
- `content_type` e `file_name` são do primeiro arquivo, e `files` é a quantidade. As imagens do corpo de um e-mail não contam.
- `provider_status` é o que o WhatsApp informou (`sent`, `delivered`, `read` ou `failed`) e pode vir vazio, como os campos do arquivo. No chat ao
  vivo, a mensagem foi lida se `created_at` não passa de `contact_last_seen_at`.
- A conversa que o agente não pode ler fica de fora da resposta, como a que não existe e a que não tem mensagem.
- Nenhuma conversa, mais de 50 ou um UUID inválido dá erro 400.

## Avisos no iPhone

O aviso segue o canal "push" das preferências de notificação, o mesmo do navegador. O texto da tela bloqueada diz só o tipo do aviso ("Menção
em uma conversa"). Número de processo, nome e texto da conversa nunca vão para a Apple. Os das intimações dizem o tribunal, as quantidades e
as datas: intimações novas, prazos de hoje e do próximo dia útil, e a lista que parou de ser lida.

Para ligar, crie uma chave em Apple Developer › Certificates, Identifiers & Profiles › Keys, com **Apple Push Notifications service (APNs)**
marcado, e preencha `[notification.apns]` no `config.toml`:

```toml
[notification.apns]
key_id = "…"          # Key ID, na página da chave
team_id = "…"         # Team ID, em Membership details
key_file = "/caminho/AuthKey_….p8"
```

Ou por variáveis de ambiente: `LIBREDESK_NOTIFICATION__APNS__KEY_ID`, `…__TEAM_ID` e `…__KEY` (o conteúdo do arquivo). A chave não é a mesma do
App Store Connect e não entra no repositório.

## Para publicar

A versão com estas rotas tem a migração `v2.10.0-rc.10` (tabelas `app_sessions` e `notification_devices`). Rode `--upgrade` antes de iniciar.
