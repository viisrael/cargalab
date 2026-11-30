# Deploy automático no Coolify local

O Coolify roda no WSL desta máquina. O deploy automático dele depende do webhook do GitHub, que não
alcança a máquina — então um push na `main` nunca disparava deploy. `autodeploy.sh` faz o papel do
webhook, no mesmo modelo dos vigias do PlayTCG e do MaisSaude.

## Como funciona

- O cron do WSL chama o script **a cada minuto**.
- O script lê a ponta de `main` no GitHub (`git ls-remote`). Se ela mudou desde a última passada,
  faz o diff e, se algum arquivo altera a imagem, enfileira no Coolify o deploy da **aplicação 199**
  (`https://cargalab.t20tools.com`) com o commit exato.
- Mudanças só em `docs/`, arquivos `.md`, testes, `.claude/` ou neste vigia não implantam nada.
- Se o deploy não entrar na fila, o estado não avança e a próxima passada tenta de novo.
- Force push (commit anterior fora do histórico): implanta.

Não abre porta nem expõe nada: só fala com o GitHub e com o contêiner `coolify`.

## Arquivos

- Estado: `~/.local/state/cargalab-autodeploy/main.sha` — o último commit implantado.
- Log: `~/.local/state/cargalab-autodeploy/autodeploy.log` — uma linha por mudança vista.
- Espelho do repositório: `~/.cache/cargalab-autodeploy/repo.git`.
- Cron: `crontab -l` mostra a linha `* * * * * bash /mnt/d/repos/CargaLab/scripts/coolify-autodeploy/autodeploy.sh`.

## Operação

Dentro do WSL:

```bash
# o que aconteceu
tail -n 30 ~/.local/state/cargalab-autodeploy/autodeploy.log

# simular sem enfileirar nada
bash /mnt/d/repos/CargaLab/scripts/coolify-autodeploy/autodeploy.sh --dry-run

# marcar a ponta atual como implantada, sem deploy (ex.: depois de um deploy manual)
bash /mnt/d/repos/CargaLab/scripts/coolify-autodeploy/autodeploy.sh --init

# pausar: comentar a linha no crontab -e; retomar: descomentar
```

O cron roda o script direto da cópia em `D:\repos\CargaLab`: ele só funciona enquanto essa pasta
existir e o WSL estiver ligado — a mesma condição do próprio Coolify.
