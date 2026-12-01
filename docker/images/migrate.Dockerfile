# Imagen de migraciones (prisma migrate deploy). Contexto de build = raíz del repo.
FROM node:20-bookworm-slim@sha256:2cf067cfed83d5ea958367df9f966191a942351a2df77d6f0193e162b5febfc0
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
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@10.34.5
WORKDIR /app
COPY apps/backend/package.json apps/backend/pnpm-lock.yaml apps/backend/pnpm-workspace.yaml ./
# Misma versión de Prisma que el lockfile del backend (el CLI está en devDependencies).
RUN pnpm install --frozen-lockfile
# Descarga aquí los motores de Prisma (si no, se bajarían al primer arranque, con red y escribiendo en node_modules):
# así la imagen corre con el sistema de ficheros de solo lectura y sin Internet.
RUN pnpm exec prisma -v
COPY apps/backend/prisma/schema.prisma ./prisma/schema.prisma
COPY apps/backend/prisma/migrations ./prisma/migrations
COPY --chmod=755 docker/images/env-check.sh /usr/local/bin/env-check.sh
ENV NODE_ENV=production
USER node
ENTRYPOINT ["/usr/local/bin/env-check.sh"]
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]
