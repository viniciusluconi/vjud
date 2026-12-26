# VJud: instruções para o Claude

## Montar o painel e o programa

Pode montar aqui, no servidor de produção, painel incluído (a proibição antiga foi retirada em 26/12/2026). O
servidor divide a memória entre o app, o banco e o robô, e não tem swap. Por isso:

- Uma tarefa pesada por vez. Antes de montar, veja `free -m` e `docker ps`: outra sessão pode estar compilando.
- Monte num contêiner com limite de memória e de processador (`--memory`, `--cpus`, `--oom-score-adj 1000`).
- Se a mudança não mexe no painel, reaproveite o `frontend/dist` da versão que está no ar.
- No fim, confira a linha `built in` do log. Quando falta memória, o Vite é morto e o comando ainda pode
  terminar sem erro.
