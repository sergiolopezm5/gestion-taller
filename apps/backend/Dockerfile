FROM node:20-bookworm-slim

WORKDIR /app

# Dependencias del sistema necesarias para Prisma
RUN apt-get update && apt-get install -y \
  openssl \
  ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# PNPM
RUN npm install -g pnpm

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# Prisma SIEMPRE dentro del contenedor
RUN npx prisma generate

RUN pnpm build

CMD ["sh", "-c", "until npx prisma migrate deploy; do echo 'Waiting for database and retrying migrations...'; sleep 2; done; node dist/src/main.js"]
