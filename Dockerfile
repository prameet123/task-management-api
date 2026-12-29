
# Stage 1: Build
FROM node:24.22.3-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Generate Prisma Client
RUN npx prisma generate

# Build NestJS
RUN npm run build

# Stage 2: Production
FROM node:24.22.3-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

# Copy custom generated Prisma Client
COPY --from=builder /app/src/generated/prisma ./src/generated/prisma

USER node

EXPOSE 3000

CMD ["node", "dist/main.js"]
