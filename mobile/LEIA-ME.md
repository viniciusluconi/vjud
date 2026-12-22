# App do Vjud para iPhone

React Native com Expo e TypeScript. O que entra no app e as decisões estão no [PLANO.md](PLANO.md).

```
mobile/
  src/          código comum às duas plataformas
  ios/          projeto nativo do iPhone, gerado por `npm run nativo`
  android/      vem depois
  modules/      código nativo próprio (Swift)
  assets/       fonte, ícones das abas e imagens de abertura
  scripts/      geram o tema, os ícones e as imagens a partir do web
  testes/       apoio aos testes; `testes/ficticio` sobe um servidor com dados inventados
```

## Rodar

Precisa de Node 22 e, para o iPhone, de um Mac com Xcode 26.4 ou mais novo.

```
npm ci
npm run ios           # compila e abre no simulador
npm test              # testes
npm run tipos         # TypeScript
npm run lint
```

`http://localhost` só é aceito como servidor nos builds de teste (`EXPO_PUBLIC_TESTE=1`). Os outros exigem HTTPS.

## Onde fica cada coisa em `src/`

| Pasta | O quê |
|---|---|
| `app/` | as rotas. Cada arquivo só aponta para a tela em `features/`. O que está em `app/(app)/` só abre para quem entrou |
| `features/` | as telas, por área |
| `ui/` | componentes: botão, campo, folha, menu, aviso, estados. Não conhecem as áreas |
| `theme/` | cores, medidas e letra, gerados do web |
| `api/` | cliente HTTP, tipos e pedidos de cada área |
| `shared/viajud.ts` | as regras do web, com tipos |
| `session/` | entrada, credencial no Keychain, permissões, bloqueio |
| `realtime/` | WebSocket, eventos do servidor e estado da rede |
| `navigation/` | endereço de cada tela (`routes`) e abas |
| `i18n/` | textos |

## Convenções

- **Textos**: `t('chave')`. Procure primeiro em `i18n/pt-BR.json`; o que só o app diz vai em `src/i18n/textos/`.
- **Cores e medidas**: `createStyles((colors) => ({…}))` e `space(4)`. Cor escrita à mão não passa no lint.
- **Letra**: `<Text size="sm" weight="medium" color="mutedForeground">`, nos tamanhos do Tailwind.
- **Ícones**: `<Icon name="gavel-rounded" />`, com o nome do Material Symbols do web. Depois de usar um novo, `npm run icones`.
- **Leituras**: `useScreenQuery` com uma chave por área. A tela coberta por outra não pede nada; ao voltar, atualiza.
- **Mudanças**: chame a API uma vez e mostre o resultado com `toast`. Nunca repita sozinho o que muda alguma coisa.
- **Perguntas**: `await confirm({…})`, `showMenu`, `pickOne`, `pickMany`, `pickDate`. Cada uma devolve a resposta.
- **Estados**: toda tela mostra carregando, vazio, erro e sem conexão. `QueryView` e `ui/states` cobrem os quatro.
- **Permissões**: `useCan('viajud:write')`. O que a pessoa não pode fazer não aparece.
- Uma tela é `<Screen header={<Header … />}>`. O `Screen` traz o aviso de conexão e as folhas.
- **Tela nova**: um arquivo em `app/(app)/`, o endereço em `navigation/routes` e, se abrir por cima das outras, o jeito dela em
  `app/(app)/_layout.tsx`. `navigation/app.test.tsx` abre todas.

## No GitHub

`.github/workflows/mobile.yml` confere tipos, lint e testes, compila o app e o abre no simulador contra o servidor de verdade, com dados
inventados (`scripts/simulador.sh`). As imagens de cada tela ficam no artefato `capturas`. A parte nativa só é compilada de novo quando muda;
no resto das vezes, `scripts/trocar-codigo.sh` põe o código novo no app já compilado.

## TestFlight

O envio é pelo Codemagic (`codemagic.yaml`, na raiz), que guarda a chave e o certificado da Apple. Ele não começa sozinho: no Codemagic, abra
o app do Vjud, escolha o branch e o fluxo **Vjud › TestFlight**. O build vai só para o teste interno. Antes do primeiro, o fluxo **Vjud ›
Conferir o cadastro na Apple** diz em um minuto o que ainda falta cadastrar.
