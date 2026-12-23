# VJud: instruções para o Claude

## Nunca montar o painel no servidor de produção

Não monte o painel no servidor de produção, de nenhum jeito: nem com `make build`, `make frontend-build-main`
ou `pnpm build:main`, nem com a montagem leve de `.claude/montagem-leve/`. O servidor tem 4 GB de memória,
divididos entre o app, o banco e o robô, e em 23/12/2026 uma montagem do painel o travou inteiro. Esta regra é
do dono do projeto e vale acima de qualquer anotação que recomende montar lá.

- Se a mudança não mexe no painel, reaproveite o `frontend/dist` da versão que está no ar.
- Se mexe, monte em outra máquina e copie só o `frontend/dist` para o servidor. Para montar bastam as pastas
  `frontend`, `i18n`, `static/public` e `internal/countries`.
- No fim, confira a linha `built in` do log. Quando falta memória, o Vite é morto e o comando ainda pode
  terminar sem erro.
