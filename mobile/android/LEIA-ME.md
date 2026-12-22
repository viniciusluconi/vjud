# Android

Ainda não há app para Android. Esta pasta guarda o lugar dele.

O código das telas, em `mobile/src`, já é comum às duas plataformas. Quando o Android entrar:

1. inclua `'android'` em `platforms`, no `mobile/app.config.ts`, com o `package` do app;
2. rode `npx expo prebuild -p android` dentro de `mobile/`, que cria o projeto nativo aqui;
3. escreva a versão Android do visualizador de PDF em `mobile/modules/visualizador`;
4. troque o envio de avisos do servidor, que hoje só fala com a Apple (`internal/notification/apns.go`).
