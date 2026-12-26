# App do VJud para iPhone

React Native com Expo e TypeScript. O que entra no app e as decisões estão no [PLANO.md](PLANO.md).

```
mobile/
  src/          código comum às duas plataformas
  ios/          projeto nativo do iPhone, gerado por `npm run nativo`
  android/      vem depois
  modules/      código nativo próprio (Swift)
  assets/       ícone do app, imagens de abertura e a letra da prévia no navegador
  scripts/      geram o tema, os ícones e as imagens a partir do web
  testes/       apoio aos testes; `testes/ficticio` sobe um servidor com dados inventados
```

## Rodar

Precisa de Node 22 e, para o iPhone, de um Mac com Xcode 27.

```
npm ci
npm run ios           # compila e abre no simulador
npm test              # testes
npm run tipos         # TypeScript
npm run lint
```

`http://localhost` só é aceito como servidor nos builds de teste (`EXPO_PUBLIC_TESTE=1`). Os outros exigem HTTPS.

### Sem um Mac

O desenho das telas também se confere no navegador. O que é do iPhone (abas, leitor de PDF, câmera, Face ID, notificações) fica de fora ou é
imitado pelos arquivos `*.web.*`, que não entram no app.

1. Suba o servidor com dados inventados, como diz `testes/ficticio/LEIA-ME.md`.
2. `EXPO_PUBLIC_TESTE=1 npx expo start --web`
3. `node testes/previa.mjs` e abra `http://localhost:8080`, que também é o endereço do servidor na tela de entrada.

## Onde fica cada coisa em `src/`

| Pasta         | O quê                                                                                                            |
| ------------- | ---------------------------------------------------------------------------------------------------------------- |
| `app/`        | as rotas. Cada arquivo só aponta para a tela em `features/`. O que está em `app/(app)/` só abre para quem entrou |
| `features/`   | as telas, por área                                                                                               |
| `ui/`         | componentes: barras, listas, botão, campo, folha, menu, aviso, estados. Não conhecem as áreas                    |
| `theme/`      | cores, geradas do web (a paleta do WhatsApp), sombras e os tamanhos de letra do iPhone                           |
| `icons/`      | os ícones (do WhatsApp Web e Material Symbols) e o símbolo do iPhone de cada um, para os menus do sistema         |
| `api/`        | cliente HTTP, tipos e pedidos de cada área                                                                       |
| `shared/`     | as regras do web, com tipos: `viajud.ts` e `atendimento.ts`                                                      |
| `session/`    | entrada, credencial no Keychain, permissões, bloqueio                                                            |
| `realtime/`   | WebSocket, eventos do servidor e estado da rede                                                                  |
| `navigation/` | endereço de cada tela (`routes`), permissão e jeito de abrir (`screens`) e abas                                  |
| `i18n/`       | textos                                                                                                           |

## Convenções

- **Textos**: `t('chave')`. Procure primeiro em `i18n/pt-BR.json`; o que só o app diz vai em `src/i18n/textos/`.
- **Cores e medidas**: `createStyles((colors) => ({…}))` e `space(4)`. Cor escrita à mão não passa no lint.
  - `primary`, `success` e `warning` são para fundos. Em texto, `primaryText`, `successText` e `warningText`, que se leem sobre a página.
  - O que está escolhido entre outros (aba, filtro, segmento) usa `chosen`, que é cinza, nunca a cor principal.
  - Dentro de um balão, `BubbleTheme` troca as cores: no enviado, que é azul, tudo é branco. Ali use os nomes de sempre.
  - Avisos e estados usam as cores claras (`warningSoft`, `destructiveSoft`, `successSoft`), sem borda.
  - As cores mudam no web, seguidas de `npm run tema`. Só o que é do iPhone fica em `PHONE`, em `scripts/gerar-tema.js`. Se `brand`
    mudar, `npm run imagens` refaz o ícone do app e a abertura.
- **Letra**: `<Text size="base" weight="medium" color="mutedForeground">`. Os nomes são os do Tailwind, e os tamanhos, os do iPhone
  (`base` é o de uma linha de lista).
- **Ícones**: `<Icon name="gavel-rounded" />`. O nome é o do web; `whatsapp-names.json`, em `frontend/shared-ui/assets/icons`, diz qual desenho do WhatsApp Web
  (`whatsapp.json`, na mesma pasta) ele é, e o que não está lá vem do Material Symbols. `icons/symbols.ts` tem o símbolo do iPhone para os menus. Depois de usar um novo, `npm run icones`.
- **Listas**: a lista principal de uma tela vem de `ui/scroll`, que deixa o lugar das barras. O conteúdo passa por trás delas.
- **Vidro**: só no que flutua (`Glass`, `Header`, `Footer`, `Button`). Nunca em linhas, cartões e balões, nem um sobre o outro. A opacidade dele
  e do que está em volta não se anima.
- **Animações**: o que roda em `useAnimatedStyle`, `withTiming` e nos gestos não chama função nossa, nem leva um elemento de tela: no iPhone, o
  app fecharia. `scripts/worklets.test.js` acusa.
- **Leituras**: `useScreenQuery` com uma chave por área. A tela coberta por outra não pede nada; ao voltar, atualiza.
- **Mudanças**: chame a API uma vez e mostre o resultado com `toast`; o que falhou, com `tellFailure`. Nunca repita sozinho o que muda alguma
  coisa.
- **Abrir uma tela**: `router.navigate(routes.case(12))`. Com `push`, dois toques abrem duas. De uma notificação ou de um link,
  `openFromAnywhere`.
- **Perguntas**: `await confirm({…})`, `showMenu`, `pickOne`, `pickMany`, `pickDate`. Cada uma devolve a resposta.
- **Estados**: toda tela mostra carregando, vazio, erro e sem conexão. `QueryView` e `ui/states` cobrem os quatro.
- **Permissões**: `useCan('viajud:write')`. O que a pessoa não pode fazer não aparece.
- Uma tela é `<Screen header={<Header … />}>`, com `footer={<Footer>…</Footer>}` quando tem um botão principal no fim. O `Screen` traz o aviso de
  conexão e as folhas.
- **Tela nova**: um arquivo em `app/(app)/`, o endereço em `navigation/routes` e uma linha em `navigation/screens`, com a permissão que ela pede.
  `navigation/app.test.tsx` abre todas.

## No GitHub

`.github/workflows/mobile.yml` confere tipos, lint e testes, compila o app e o abre no simulador contra o servidor de verdade, com dados
inventados (`scripts/simulador.sh`). As imagens de cada tela ficam no artefato `capturas`. A parte nativa só é compilada de novo quando muda;
no resto das vezes, `scripts/trocar-codigo.sh` põe o código novo no app já compilado.

## TestFlight

O envio é pelo GitHub Actions (`.github/workflows/testflight.yml`), só para o teste interno. A assinatura é feita na
nuvem da Apple com a chave do App Store Connect, sem certificado nem perfil guardado, e por isso ela precisa ter o papel
Admin. A chave fica nos segredos do repositório: `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID`,
`APP_STORE_CONNECT_KEY` (o texto inteiro do arquivo `.p8`) e `APPLE_TEAM_ID`. A primeira etapa diz em um minuto o que
ainda falta cadastrar, no GitHub ou na Apple. Depois que o arquivo estiver na `main`, o envio começa em Actions ›
**Enviar ao TestFlight** › Run workflow.
