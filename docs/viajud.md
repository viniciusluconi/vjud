# Viajud dentro do libredesk

O Viajud lê as intimações do Projudi e do eproc, baixa os autos, analisa, calcula, redige a peça com o timbrado e
protocola ou renuncia ao prazo. Aqui ele é um módulo do libredesk: mesmas telas, login, permissões, banco, avisos e IA.

## As partes

| Parte | Onde | O que faz |
|---|---|---|
| App | `internal/viajud`, `cmd/viajud*.go` (Go) | filas, análise pela IA, cálculo, regras, Início, busca, leitura automática, avisos, API |
| Telas | `frontend/apps/main/src/features/viajud`, `views/viajud` (Vue) | tudo o que a pessoa vê |
| Robô | `robo/` (Python) | navegador dos tribunais: login, listas, autos, protocolo, renúncia; OCR; PDF e DOCX com o timbrado |
| Banco | esquema `viajud` do mesmo Postgres | dados do app e do robô |
| Arquivos | `viajud.data_dir` (pasta comum ao app e ao robô) | `trabalho/` (autos), `saida/` (peças) |

O robô não tem tela nem login. Só o app fala com ele, em `127.0.0.1`, com um token.

## Um método só para cada função

| Função | Método único | Sai do Viajud antigo |
|---|---|---|
| Conexão com a IA | Admin › IA › Provedores (`internal/ai`): API da Anthropic, assinatura do Claude ou compatível com OpenAI | tela de IA própria, OAuth do Claude, Codex CLI, cliente da OpenAI |
| Login, equipe, perfil e sessões | agentes e papéis do libredesk | usuários e sessões próprios |
| Permissões | `viajud:read`, `viajud:write`, `viajud:file`, `viajud:manage` | administrador sim/não |
| Avisos | notificações do libredesk (app, e-mail e push da web) | APNs e app Swift |
| Atualização da tela | WebSocket do libredesk | consulta periódica e SSE |
| Segredos | `internal/crypto` com `app.encryption_key` | Fernet com `chave.key` |
| Banco | Postgres | SQLite |

## Permissões

- `viajud:read`: Início, intimações, processos, arquivos, cálculo e regras (consulta).
- `viajud:write`: processar, ajustar, orientar, assumir, liberar, cancelar, cadastrar, atualizar listas, regras, índices.
- `viajud:file`: protocolar, renunciar e registrar a conferência.
- `viajud:manage`: acessos aos tribunais, certificado, tela do tribunal, opções, uso da IA; assumir ou liberar o processo de outra pessoa.

Só o papel Admin recebe as permissões na instalação e na atualização.

## Quem grava o quê

As duas partes usam o mesmo banco. Para não haver duas versões da mesma regra:

- **Robô:** listas (`listas`, `processos.dados`, `assinatura`, `presente`, `intimacoes_recebidas`), autos (`pasta`, `dados.capa`), protocolos,
  renúncias, certificado, credenciais, `consultas_tribunal`. O texto de `processos.mensagem` durante a coleta.
- **App:** situação do processamento (`na_fila` … `concluido`), análise (`resultado`, `arquivos`, `versao`, `assinatura_gerada`), `versoes`,
  `regras`, `indices`, `busca`, `uso_ia`, opções.
- `status = 'protocolando'` só o robô põe e tira.
- Toda mudança de reserva, situação ou protocolo pega antes a trava `pg_advisory_xact_lock(7605176)` na transação (o `BEGIN IMMEDIATE` do SQLite).

Instantes são `TIMESTAMPTZ`. Marcas 0/1 são `SMALLINT`. `dados`, `resultado` e `arquivos` são `JSON` (a ordem dos campos importa para o pacote dos autos).

Mudanças em `processos` e `listas` saem no canal `viajud` do Postgres (`processo:<id>`, `lista:<sistema>`).

## API do app

Base `/api/v1/viajud`, no envelope do libredesk (`{"status": "success", "data": …}`). Os formatos dos corpos e das respostas são os do
Viajud (nomes em português); instantes em ISO 8601.

| Método e caminho | Permissão | Corpo → resposta |
|---|---|---|
| GET `/estado` | read | → `{robo, sistemas:[{id, nome, curto, tribunal, software, configurado, grupo, grau}]}` |
| GET `/inicio` | read | → resumo da tela Início |
| GET `/fila?sistema=` | read | → `{itens, listas}` |
| POST `/listas/atualizar` | write | `{sistemas:[id]}` ou `{todas:true}` → `{iniciados, situacao}` |
| POST `/processar` | write | `{ids, modo: gerar\|coletar\|analisar, orientacao?}` → `{enfileirados, bloqueados, ignorados}` |
| GET `/processos?q=&filtro=&pagina=` | read | → `{processos, total, pagina, paginas, por_pagina, contagem}` |
| POST `/processos/cadastrar` | write | `{numero, sistema?}` → `{id, numero, novo}` |
| GET `/processos/{id}` | read | → detalhe |
| GET `/processos/{id}/documentos?nome=` | read | → arquivo (inline) |
| POST `/processos/{id}/orientacao` | write | `{texto}` |
| POST `/processos/{id}/ajustar` | write | `{adendo, recoletar?, salvar_regra?}` → como processar |
| POST `/processos/{id}/assumir`, `/liberar` | write | `{responsavel_esperado?}` |
| POST `/processos/{id}/cancelar` | write | |
| POST `/processos/{id}/regra` | write | `{texto}` → `{regras, substituidas, resumo}` |
| GET `/arquivos?caminho=&ver=` | read | → arquivo (`ver=1`: inline) |
| POST `/zip` | read | `{ids, somente_pdf?}` → zip |
| GET `/calculo/opcoes`, POST `/calculo`, POST `/calculo/documento` | read | |
| GET `/indices?serie=`, POST `/indices/atualizar` | read / write | |
| GET `/regras`, POST `/regras`, PUT/DELETE `/regras/{id}`, GET `/regras/exportar` | read / write | POST `{texto}` → `{regras, substituidas, resumo}`; PUT `{texto?, ativo?}` |
| POST `/protocolos/projudi/previa` | file | `{ids}` → `{itens, tipos_documento, certificado}` |
| POST `/protocolos/projudi/catalogo` | file | `{id}` → `{tipos, sugestao, token, assinatura, versao, sem_ciencia?}` |
| POST `/protocolos/projudi` | file | `{itens:[{id, versao, assinatura, tipo, catalogo_token, urgente, anexos:[{token, descricao}]}], digital}` → `{enfileirados, recusados}` |
| POST `/processos/{id}/protocolo/anexos` | file | multipart `arquivo` → `{token, nome, bytes}` |
| POST `/protocolos/eproc/previa` | file | `{ids}` → `{itens, eventos, tipos, sigilos}` |
| POST `/processos/{id}/eproc/opcoes` | file | `{versao, assinatura, evento}` → `{eventos, prazos, tipos, sigilos, pendentes, obrigatorio, tipo_peca, tipo_exigido}` |
| POST `/processos/{id}/eproc/protocolar` | file | multipart `pedido` (JSON) e `anexos` |
| POST `/processos/{id}/eproc/renuncia/previa`, `/eproc/renunciar` | file | |
| POST `/renuncias/projudi/previa`, `/renuncias/projudi` | file | `{id, chave}` / `{id, chave, versao, assinatura, confirmar, confirmar_pendencia_cliente}` |
| POST `/processos/{id}/protocolos/{registro}/conferir`, `/processos/{id}/renuncias/{registro}/conferir` | file | `{confirmacao}` ou `{sem_movimento:true}` |
| GET/PUT `/config` | manage | `{config, segredos:{chave: bool}, sistemas:{id: estado}, certificado, soffice}` / opções |
| PUT `/config/segredos` | manage | `{<sistema>_usuario, _senha, _totp, _url_login, limpar:[]}` |
| PUT/DELETE `/config/certificado` | manage | `{nome, arquivo (base64), senha}` |
| GET `/ia/uso?dias=` | manage | |
| POST `/sistemas/{sistema}/{testar\|clicar\|digitar\|tecla\|rolar\|inicio\|fechar}` | manage | como no Viajud |
| GET `/sistemas/{sistema}/tela`, `/sistemas/{sistema}/codigo` | manage | JPEG com `X-Url` / código TOTP |

Eventos no WebSocket: `viajud_processos` `{ids:[…]}`, `viajud_listas` `{sistemas:[…]}`, `viajud_novas` `{sistema, nome, quantidade}`.

## API interna do robô

Cabeçalhos: `X-Robo-Token` (sempre), `X-Usuario-Id` e `X-Usuario-Admin: 0|1` (quem pediu). Erros: `{"detail": "mensagem para a pessoa"}`.
As rotas que já existiam no Viajud mantêm o caminho `/api/...` e os corpos. As novas:

| Rota | O que faz |
|---|---|
| GET `/api/robo/estado` | `{sistemas: {id: {nome, tribunal, software, configurado, suspenso, ocupado, atualizando, fila, navegador}}, soffice, certificado}` |
| POST `/api/robo/listas/{sistema}` | começa a leitura da lista; `{iniciado}` |
| POST `/api/robo/processos/{id}/coletar` | `{modo: gerar\|coletar, pedido}`; responde só no fim: `{ok, documentos, arquivos, assinatura}` ou `{ok:false, cancelado:true}` ou erro 4xx |
| POST `/api/robo/processos/{id}/cancelar` | `{pedido}`: interrompe a coleta na próxima etapa |
| GET `/api/robo/processos/{id}/assinatura` | assinatura das intimações do pacote coletado: `{assinatura}` (`null` sem pacote) |
| POST `/api/robo/gerar` | `{texto, nome, subpasta?, sem_timbrado?, tipo: peca\|calculo}` → `{codigo, erro, arquivos}`; `codigo` 2 = o gerador recusou a peça, 0 = pronto |
| POST `/api/robo/processos/{id}/relacionado` | `{}` → `{numero, indice, aviso}`; `{numero, movimento}` → `{texto, paginas, sem_texto, arquivo, aviso}` |
| POST `/api/robo/processos/{id}/imagens` | `{maximo}` → páginas escaneadas dos documentos na íntegra: `{imagens:[{ref, pagina, media_type, dados}]}` |
