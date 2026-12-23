# VJud: instruções para o Claude

## Não montar o painel do jeito normal no servidor de produção

Não rode `make build`, `make frontend-build-main` nem `pnpm build:main` no servidor de produção. Ele tem 4 GB
de memória, divididos entre o app, o banco e o robô, e essa montagem usa mais de 2 GB: em 23/12/2026 ela
travou o servidor inteiro.

- Se a mudança não mexe no painel, reaproveite o `frontend/dist` da versão que está no ar.
- Se mexe, monte em outra máquina e copie o `frontend/dist`, ou use a montagem leve que fica no próprio
  servidor, em `.claude/montagem-leve/` (fora do Git), num contêiner com `--memory 1400m --memory-swap 1400m`.
- Antes de começar, veja a memória livre e se outra sessão já está montando ou testando algo.
- No fim, confira a linha `built in` do log. Quando falta memória, o Vite é morto e o comando ainda pode
  terminar sem erro.
