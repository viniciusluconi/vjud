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
| Conexão com a IA | Administração › IA › Provedores (`internal/ai`): API da Anthropic, assinatura do Claude ou compatível com OpenAI | tela de IA própria, OAuth do Claude, Codex CLI, cliente da OpenAI |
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

## Leitura das listas

O app pede a lista de um tribunal por vez, no intervalo e no horário das opções. A que está na hora, ou foi pedida em "Atualizar listas",
passa na frente dos autos que ainda esperam na fila daquele tribunal. O pedido espera o tempo que for preciso.

Cada leitura termina de um destes jeitos, em `listas.mensagem`:

| `mensagem` | O que aconteceu | O que o robô grava |
|---|---|---|
| `N processo(s)` | leu tudo | a lista passa a ser exatamente a do tribunal; `atualizado_em` = agora |
| `parcial` | o tribunal não mostrou tudo | acrescenta o que veio e não tira ninguém; o motivo fica em `avisos` |
| `erro` | não conseguiu ler | nada muda; o motivo fica em `avisos` |

- `atualizado_em` é sempre o da última leitura **completa**, e `tentativa_em`, o da última tentativa.
- Depois de `parcial` ou `erro`, a próxima leitura vem em 2, 5, 10 e 20 minutos (`falhas` conta as seguidas).
- É parcial a leitura em que uma das listas não abre ou a paginação para antes do total. A lista do Projudi que vem vazia e sem a quantidade
  também é, enquanto houver intimações guardadas que deviam estar nela. Depois de 6 vezes seguidas a leitura vale, com um aviso, e essas
  intimações continuam na lista até o tribunal informar a quantidade ou o prazo delas passar.
- Os processos que o painel do eproc conta e o Viajud não lê viram um aviso na lista.

## Prazo que continua aberto

A petição protocolada tira a intimação da lista. Se uma leitura completa feita **depois** do protocolo ainda mostra a intimação, algum prazo
ficou aberto no tribunal: o processo volta à lista com `prazo_aberto`, entra em "Conferir" e nas contas de prazo. No eproc dá para gerar a peça
de novo e protocolar outra petição (`ja_protocolada`, na prévia, traz o recibo da primeira). No Projudi, só pelo site do tribunal.

`prazo_correndo` é outra coisa: o Viajud abriu a intimação, e o protocolo ou a renúncia não terminou.

A data do tribunal (`final_prazo`) vale mais que a estimada pela análise: a estimativa só aparece enquanto o tribunal não informa a dele.

## Avisos à equipe

Vão para quem tem `viajud:read`, pelos canais que cada um escolheu (no aplicativo, e-mail e iPhone ou navegador), todos na preferência "Novas
intimações dos tribunais". O texto aparece em telas bloqueadas: diz o tribunal, as quantidades e as datas, nunca o processo nem as partes.

| Aviso | Quando |
|---|---|
| Novas intimações | ao fim da leitura que as trouxe. Só depois de enviado o aviso elas são marcadas (`avisada_em`) |
| Intimações sem leitura | a lista está há 3 horas sem leitura completa, contando só o horário de leitura; 30 minutos se o tribunal recusou o acesso ou o robô não responde. Repete a cada 24 horas e avisa quando a lista volta |
| Prazos de hoje e do próximo dia útil | uma vez por dia, de segunda a sexta, a partir das 8h, se há intimação na lista com prazo vencendo |

## API do app

Base `/api/v1/viajud`, no envelope do libredesk (`{"status": "success", "data": …}`). Os formatos dos corpos e das respostas são os do
Viajud (nomes em português); instantes em ISO 8601.

| Método e caminho | Permissão | Corpo → resposta |
|---|---|---|
| GET `/estado` | read | → `{robo, sistemas:[{id, nome, curto, tribunal, software, configurado, grupo, grau}]}` |
| GET `/inicio` | read | → resumo da tela Início |
| GET `/fila?sistema=` | read | → `{itens, listas}`; em cada lista, `navegador` é `null` quando o robô não responde |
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
| GET `/indices?serie=`, POST `/indices/atualizar` | read / write | → `{status: {series, atualizado_em, atualizando}, tabela}`; `falhou` marca a série que a última atualização não trouxe, e `atualizado_em` é o da última completa |
| GET `/regras`, POST `/regras`, PUT/DELETE `/regras/{id}`, GET `/regras/exportar` | read / write | POST `{texto}` → `{regras, substituidas, resumo}`; PUT `{texto?, ativo?}` |
| POST `/protocolos/projudi/previa` | file | `{ids}` → `{itens, tipos_documento, certificado}` |
| POST `/protocolos/projudi/catalogo` | file | `{id}` → `{tipos, sugestao, token, assinatura, versao, sem_ciencia?}` |
| POST `/protocolos/projudi` | file | `{itens:[{id, versao, assinatura, tipo, catalogo_token, urgente, anexos:[{token, descricao}]}], digital}` → `{enfileirados, recusados}` |
| POST `/processos/{id}/protocolo/anexos` | file | multipart `arquivo` → `{token, nome, bytes}` |
| POST `/protocolos/eproc/previa` | file | `{ids}` → `{itens, eventos, tipos, sigilos}`; `ja_protocolada` traz o recibo de uma petição anterior para a mesma intimação |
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
