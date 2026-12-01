# Imagen de release del backend. Contexto de build = raíz del repo:
#   docker buildx build --platform linux/amd64 -f docker/images/backend.Dockerfile \
#     --build-arg APP_VERSION=... --build-arg GIT_REVISION=... --build-arg BUILD_DATE=... --build-arg SOURCE_URL=... .
FROM node:20-bookworm-slim@sha256:2cf067cfed83d5ea958367df9f966191a942351a2df77d6f0193e162b5febfc0 AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@10.34.5
WORKDIR /app

# Dependencias completas + cliente Prisma + compilación
FROM base AS build
COPY apps/backend/package.json apps/backend/pnpm-lock.yaml apps/backend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY apps/backend/ ./
RUN pnpm exec prisma generate && pnpm build \
 && cp -r "$(readlink -f node_modules/@prisma/client)/../../.prisma" /tmp/prisma-generated

# Solo dependencias de producción (sin scripts: el cliente generado se copia de la etapa build)
FROM base AS prod-deps
COPY apps/backend/package.json apps/backend/pnpm-lock.yaml apps/backend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod --ignore-scripts
COPY --from=build /tmp/prisma-generated /tmp/prisma-generated
RUN cp -r /tmp/prisma-generated "$(readlink -f node_modules/@prisma/client)/../../.prisma"

FROM node:20-bookworm-slim@sha256:2cf067cfed83d5ea958367df9f966191a942351a2df77d6f0193e162b5febfc0 AS runtime
ARG APP_VERSION=dev
ARG GIT_REVISION=
ARG BUILD_DATE=
ARG SOURCE_URL=
LABEL org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_REVISION}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      org.opencontainers.image.source="${SOURCE_URL}"
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    APP_VERSION=${APP_VERSION}
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY apps/backend/package.json ./package.json
COPY --chmod=755 docker/images/env-check.sh /usr/local/bin/env-check.sh
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/env-check.sh"]
# No migra al arrancar: lo hace la imagen taller-migrate.
CMD ["node", "dist/src/main.js"]
