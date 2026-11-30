#!/usr/bin/env bash
# Deploy automático do CargaLab no Coolify local.
#
# O Coolify roda no WSL desta máquina e o webhook do GitHub não chega até ele, então um push
# nunca disparava deploy. Este vigia faz o papel do webhook: a cada execução (o cron chama a cada
# minuto) olha a ponta de `main` no GitHub e, quando ela mudou de um jeito que altera a imagem,
# enfileira no Coolify o deploy da aplicação com o commit exato.
# Mesmo modelo dos vigias do playtcg e do MaisSaude.
#
#   main -> https://cargalab.t20tools.com (aplicação 199 do Coolify)
#
# Uso:
#   autodeploy.sh              uma passada (é o que o cron chama)
#   autodeploy.sh --dry-run    mostra o que faria, não enfileira nem grava estado
#   autodeploy.sh --init       grava a ponta atual como já implantada, sem deploy
#
# Estado e log em ~/.local/state/cargalab-autodeploy; espelho do repositório em
# ~/.cache/cargalab-autodeploy/repo.git. Ver scripts/coolify-autodeploy/README.md.

set -euo pipefail

REPO_URL="${CARGALAB_REPO_URL:-https://github.com/viisrael/cargalab.git}"
BRANCH=main
APP_ID=199
STATE_DIR="${HOME}/.local/state/cargalab-autodeploy"
MIRROR="${HOME}/.cache/cargalab-autodeploy/repo.git"
LOG="${STATE_DIR}/autodeploy.log"

DRY_RUN=0
INIT=0
case "${1:-}" in
    --dry-run) DRY_RUN=1 ;;
    --init) INIT=1 ;;
    "") ;;
    *) echo "uso: $0 [--dry-run|--init]" >&2; exit 2 ;;
esac

mkdir -p "$STATE_DIR" "$(dirname "$MIRROR")"

# Uma passada por vez: um build longo não pode ser enfileirado duas vezes.
exec 9>"${STATE_DIR}/lock"
flock -n 9 || exit 0

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*" | tee -a "$LOG" >&2; }

# A imagem copia o repositório inteiro (COPY . .), então quase tudo pede novo build. Só não
# implanta o que não muda o que roda: documentação, testes, configuração do editor e este vigia.
muda_a_imagem() {
    case "$1" in
        docs/*|*.md|.claude/*|scripts/coolify-autodeploy/*) return 1 ;;
        apps/*/test/*|packages/*/test/*|vitest.config.ts|.env.example|.gitattributes|.gitignore) return 1 ;;
        *) return 0 ;;
    esac
}

queue_deploy() {
    local commit="$1"
    docker exec coolify php artisan tinker --execute="\$u=(string) new \Visus\Cuid2\Cuid2(); queue_application_deployment(application: \App\Models\Application::find(${APP_ID}), deployment_uuid: \$u, commit: '${commit}', no_questions_asked: true); echo \$u;" 2>/dev/null | tail -1
}

state_file="${STATE_DIR}/${BRANCH}.sha"
remote_sha="$(git ls-remote "$REPO_URL" "refs/heads/${BRANCH}" | cut -f1)"
[[ -n "$remote_sha" ]] || { log "[$BRANCH] sem ponta no GitHub (rede?)"; exit 0; }

last_sha="$(cat "$state_file" 2>/dev/null || true)"
[[ "$remote_sha" == "$last_sha" ]] && exit 0

if [[ $INIT -eq 1 || -z "$last_sha" ]]; then
    # Primeira vez: não sabe o que está implantado, então só marca o ponto de partida.
    [[ $DRY_RUN -eq 1 ]] || echo "$remote_sha" > "$state_file"
    log "[$BRANCH] ponto de partida ${remote_sha:0:8} (sem deploy)"
    exit 0
fi

[[ -d "$MIRROR" ]] || git clone --quiet --bare "$REPO_URL" "$MIRROR"
git -C "$MIRROR" fetch --quiet origin "+refs/heads/${BRANCH}:refs/heads/${BRANCH}"

implantar=0
if ! changed="$(git -C "$MIRROR" diff --name-only "$last_sha" "$remote_sha" 2>/dev/null)"; then
    # Histórico reescrito (force push): não dá para saber o que mudou; implanta.
    log "[$BRANCH] ${last_sha:0:8} não está mais no histórico; implantando"
    implantar=1
else
    while read -r path; do
        [[ -n "$path" ]] && muda_a_imagem "$path" && { implantar=1; break; }
    done <<< "$changed"
fi

if [[ $implantar -eq 0 ]]; then
    log "[$BRANCH] ${last_sha:0:8}..${remote_sha:0:8}: nada que implantar (docs, testes)"
    [[ $DRY_RUN -eq 1 ]] || echo "$remote_sha" > "$state_file"
    exit 0
fi

if [[ $DRY_RUN -eq 1 ]]; then
    log "[$BRANCH] (simulação) ${last_sha:0:8}..${remote_sha:0:8}: aplicação ${APP_ID}, commit ${remote_sha:0:8}"
    exit 0
fi

uuid="$(queue_deploy "$remote_sha" || true)"
if [[ -n "$uuid" && "$uuid" != *rror* && "$uuid" != *xception* ]]; then
    log "[$BRANCH] ${last_sha:0:8}..${remote_sha:0:8}: aplicação ${APP_ID} na fila ($uuid)"
    echo "$remote_sha" > "$state_file"
else
    # O estado não avança: a próxima passada tenta de novo.
    log "[$BRANCH] ${last_sha:0:8}..${remote_sha:0:8}: FALHOU ao enfileirar (${uuid:-sem resposta do coolify})"
fi
