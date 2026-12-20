FROM node:22-alpine

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable

WORKDIR /app

# Install workspace dependencies first for layer caching.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY packages/sql-tests/package.json packages/sql-tests/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/storefront/package.json apps/storefront/package.json
RUN pnpm install --frozen-lockfile --filter @store/api... --filter @store/shared...

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
COPY db ./db

ENV NODE_ENV=production
EXPOSE 8787

CMD ["pnpm", "--filter", "@store/api", "exec", "tsx", "src/server.ts"]
