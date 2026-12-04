FROM node:20-bookworm

WORKDIR /app

# PNPM
RUN npm install -g pnpm@10.34.5

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# Prisma SIEMPRE dentro del contenedor
RUN pnpm exec prisma generate

RUN pnpm build

# Las migraciones las aplica platform-migrate (rol dueño); la API no migra.
# El rol de runtime (platform_runtime) no puede hacer DDL.
USER node
CMD ["node", "dist/main.js"]
