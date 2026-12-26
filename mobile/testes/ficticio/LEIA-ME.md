# Ambiente fictício

Um comando recria um banco, inicia o servidor de verdade (o `libredesk` compilado deste repositório) e um
robô de tribunais de mentira, e grava os dados de um escritório que não existe. Serve para abrir o app e o
web lado a lado, para os testes do cliente da API e para as capturas de tela no simulador.

**Nenhum tribunal é contatado.** O robô daqui (`robo.mjs`) não abre navegador nem conhece endereço de
tribunal: só responde ao servidor local e escreve no banco local. O WhatsApp (Graph API da Meta) e o correio
também são de mentira e ficam no mesmo processo. Os scripts só aceitam endereços desta máquina, e o servidor
recebe um proxy que não leva a lugar nenhum, para que nada saia para a internet.

Tudo é inventado: os números de processo têm `-00` como dígito verificador, o que nenhum processo real tem; os
telefones são da faixa +55 11 90000; os e-mails usam `.invalid` e `example.com`. Não coloque dado real aqui.

## O que precisa

- Node 22 ou mais novo, sem instalar pacote nenhum
- Postgres 13 ou mais novo em execução, com um usuário que possa criar bancos, e o `psql` (no PATH, no Homebrew ou na
  variável `PSQL`)
- Redis em execução
- O binário do servidor com os arquivos embutidos: `make build`, na raiz do repositório, gera o `./libredesk`

Se o web já foi compilado e só o Go mudou, basta refazer o binário:

```sh
go build -o libredesk ./cmd
stuffbin -a stuff -in libredesk -out libredesk frontend/dist i18n schema.sql \
  static/email-templates static/public static/widget.min.js:static/widget.js
```

No macOS: `brew install postgresql@17 redis` e `brew services start` nos dois. O Postgres do Homebrew usa o
seu usuário, sem senha: `--dsn postgres://$(whoami)@127.0.0.1:5432`.

## Como iniciar

Na raiz do repositório:

```sh
node mobile/testes/ficticio/iniciar.mjs --binario ./libredesk --pasta /tmp/vjud-ficticio
```

Leva uns 20 segundos e escreve uma linha JSON com os endereços e os pids. Para parar, Ctrl-C ou `kill` no
`pid` (ele para o servidor e o robô).

| Opção          | Padrão                                          |                                                      |
| -------------- | ----------------------------------------------- | ---------------------------------------------------- |
| `--porta`      | 9100                                            | servidor                                             |
| `--robo`       | 9101                                            | robô e Graph API; a porta seguinte recebe os e-mails |
| `--dsn`        | `postgres://libredesk:libredesk@127.0.0.1:5432` | servidor do Postgres, sem o nome do banco            |
| `--banco`      | `vjud_ficticio`                                 | tem de começar com `vjud_ficticio`                   |
| `--redis`      | `127.0.0.1:6379/5`                              | não aceita o banco 0                                 |
| `--so-semear`  |                                                 | recria o banco, grava os dados e sai                 |
| `--sem-semear` |                                                 | inicia com o banco e a pasta que já existem          |

Sem `--sem-semear`, o banco do Postgres, o do Redis e a pasta de trabalho são **apagados**. Para dois ambientes
ao mesmo tempo, mude os três e as portas.

Use `http://localhost:9100`, e não `127.0.0.1`: sem HTTPS, o servidor só aceita o WebSocket cuja origem é
`localhost`.

Para ver o app num servidor que ainda não tem as rotas dele, como o de produção antes de publicar:
`node mobile/testes/ficticio/antigo.mjs 9140 9100`, e use `http://localhost:9140`.

## Usuários

Senha de todos: `SenhaDeTeste!123` (só existe neste ambiente).

| E-mail                   | Função             | Viajud                                         |
| ------------------------ | ------------------ | ---------------------------------------------- |
| `helena@exemplo.invalid` | Admin              | tudo: ver, trabalhar, protocolar e administrar |
| `rafael@exemplo.invalid` | Advogado           | ver e trabalhar; não protocola                 |
| `camila@exemplo.invalid` | Atendimento        | sem acesso                                     |
| `bruno@exemplo.invalid`  | Consulta de prazos | só ver; sem conversas                          |

O administrador do sistema é `System`, com a senha `SistemaDeTeste!123`.

## Na pasta de trabalho

- `ambiente.json`: os endereços, os usuários e os pids
- `ids.json`: o id de cada item pelo nome usado nos arquivos `dados-*.mjs`
  (`conversas['whatsapp-longa'].uuid`, `processos['projudi-completo'].id`), para testes e capturas
- `servidor.log` e `robo.log`

As datas são relativas ao momento do início: sempre há prazo vencido, de hoje e da semana. No fim de semana e
em feriado, os de hoje passam para o dia útil seguinte. O recesso forense não entra na conta. Recrie o
ambiente quando os dados ficarem velhos.

Num dia útil, a partir das 8 h, o servidor também cria os lembretes dos prazos próximos.

## O robô

Responde como `robo/app` e grava os mesmos registros, então as telas mudam sozinhas, passo a passo. Cada
protocolo ou renúncia leva uns 10 segundos. O que acontece depende dos **dois últimos dígitos do número
sequencial** (os sete antes do hífen):

| Final  | Cenário |                                                                         |
| ------ | ------- | ----------------------------------------------------------------------- |
| 91     | recusa  | recusado na hora; nada é gravado                                        |
| 92     | incerto | termina sem a resposta do tribunal; alguém precisa conferir             |
| 93     | lento   | a resposta ao pedido leva 75 s; depois segue normalmente                |
| 94     | queda   | a conexão cai com o pedido já gravado; o protocolo termina assim mesmo  |
| 95     | falha   | falha antes do envio; na renúncia do eproc, por PDFs parados na seleção |
| outros | sucesso |                                                                         |

Os processos `cenario-…` do `ids.json` são para isso, um para cada ato e cenário. Cada um serve uma vez.

- Atualizar a lista do Projudi, do eproc do TJPR ou da JFPR traz uma intimação nova depois de 6 s.
- O TJSC está sempre fora do ar e o login do TJRS está sempre parado.
- A lista da JFPR fica em leitura desde o início. Enquanto isso o servidor não lê nenhuma outra sozinho, e os
  dados não mudam; por isso "Atualizar todas" fica na fila até a leitura terminar.
- Pedir a peça ou um ajuste baixa os autos e para na análise: não há provedor de IA configurado.

Endereços só deste ambiente, sem senha, na porta do robô:

|                            |                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------- |
| `GET /_ficticio/pedidos`   | os pedidos recebidos, com a conta por processo; `DELETE` zera                       |
| `GET /_ficticio/enviadas`  | as mensagens de WhatsApp enviadas                                                   |
| `POST /_ficticio/controle` | `{"acao": "mensagem", "texto": "…"}` faz o cliente da conversa longa escrever agora |
|                            | `{"acao": "ler_lista", "sistema": "projudi"}` lê uma lista sem ninguém pedir        |
|                            | `{"acao": "terminar_leitura"}` termina a leitura da JFPR                            |
|                            | `{"acao": "cair", "segundos": 20}` deixa o robô sem responder                       |

## Conferência

```sh
node mobile/testes/ficticio/verificar.mjs --pasta /tmp/vjud-ficticio              # logo depois de iniciar
node mobile/testes/ficticio/verificar.mjs --pasta /tmp/vjud-ficticio --cenarios   # também usa o robô; muda os dados
```

## Detalhes

- Uma mensagem da conversa longa fica sempre "enviando": a Graph API de mentira demora e recusa, e um gatilho
  do banco impede que ela vire falha. As outras mensagens da conversa saem normalmente.
- A Helena já tem uma conversa com o Juno. Ele não responde ao que se escreve aqui: não há provedor de IA configurado.
- A conversa `email-hostil` tenta rodar script, cobrir a tela e pedir senha. Se um script rodar, o título da
  página vira "SCRIPT EXECUTADO".
- `nota-de-voz.ogg` é voz sintética, sem gravação de ninguém. Foi feita com o ffmpeg, a partir de um texto
  escrito para a voz inglesa do Flite soar como português:

```sh
ffmpeg -f lavfi -i "flite=textfile=voz.txt:voice=slt" -af highpass=f=120 -ac 1 -ar 16000 \
  -c:a libopus -b:a 16k -application voip nota-de-voz.ogg
```
