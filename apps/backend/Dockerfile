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

CMD ["sh", "-c", "until pnpm exec prisma migrate deploy; do echo 'Waiting for database and retrying migrations...'; sleep 2; done; node dist/src/main.js"]
