FROM node:22-bookworm-slim AS build
WORKDIR /srv/app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY prisma ./prisma
RUN npm run prisma:generate
COPY tsconfig*.json nest-cli.json ./
COPY src ./src
COPY scripts/bootstrap-owner.js ./scripts/bootstrap-owner.js
COPY public ./public
RUN npm run build
RUN test -f dist/main.js
RUN npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /srv/app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=3000
COPY --from=build /srv/app/node_modules ./node_modules
COPY --from=build /srv/app/package.json ./package.json
COPY --from=build /srv/app/dist ./dist
COPY --from=build /srv/app/prisma ./prisma
COPY --from=build /srv/app/public ./public
COPY --from=build /srv/app/scripts/bootstrap-owner.js ./scripts/bootstrap-owner.js
CMD ["sh", "-c", "npm run prisma:deploy && node dist/main.js"]
