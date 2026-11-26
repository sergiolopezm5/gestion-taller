FROM node:20-alpine AS build

WORKDIR /app

# La API se sirve en el mismo origen bajo /api (proxy de la plataforma).
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g pnpm@10.34.5 && pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

FROM node:20-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY --from=build /app/dist ./dist
COPY server.cjs ./server.cjs

USER node
EXPOSE 8080
CMD ["node", "server.cjs"]
