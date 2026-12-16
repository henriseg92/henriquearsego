# Build
FROM node:24-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build

# Production: o Node entrega o site e a API do painel /admin (server/ não tem dependências)
FROM node:24-alpine
WORKDIR /app

ENV NODE_ENV=production PORT=80 DATA_DIR=/data

COPY server ./server
COPY --from=builder /app/dist ./dist

EXPOSE 80

CMD ["node", "server/index.mjs"]
