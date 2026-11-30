# CargaLab — imagem para deploy (ex.: Coolify)
# Um container com dois processos: o servidor (porta 3000, exposta) e a
# API de demonstração (127.0.0.1:4000, só interna).

# ---------------------------------------------------------------- build
FROM node:22-bookworm-slim AS build
WORKDIR /app

# Ferramentas para compilar o better-sqlite3 caso o binário pronto não baixe.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY packages/matematica/package.json packages/matematica/
COPY apps/api-demo/package.json apps/api-demo/
COPY apps/servidor/package.json apps/servidor/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build -w @cargalab/web \
 && npm prune --omit=dev --no-audit --no-fund

# ---------------------------------------------------------------- execução
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORTA_SERVIDOR=3000 \
    PORTA_DEMO=4000 \
    CARGALAB_DEMO_URL=http://127.0.0.1:4000 \
    CARGALAB_BANCO=/app/dados/cargalab.sqlite
WORKDIR /app

COPY --from=build --chown=node:node /app /app
RUN mkdir -p /app/dados && chown node:node /app/dados
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/saude').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "scripts/iniciar.mjs"]
