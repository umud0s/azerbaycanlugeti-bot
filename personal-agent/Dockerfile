FROM node:22-bookworm-slim AS build
WORKDIR /app
# better-sqlite3 hazır ikili faylı yükləyə bilməsə, yerində tərtib etməlidir.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY public ./public
COPY scripts ./scripts
RUN node scripts/build-web.mjs && npm prune --omit=dev

FROM node:22-bookworm-slim
ENV NODE_ENV=production TZ=Asia/Baku
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/src ./src
COPY --from=build /app/public ./public
COPY --from=build /app/tsconfig.json ./
EXPOSE 3000
USER node
CMD ["node", "--import", "tsx", "src/server.ts"]
