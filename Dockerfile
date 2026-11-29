# Base images are pinned by digest; Dependabot updates the tag and digest together.
FROM node:26-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9 AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
WORKDIR /app
# Node no longer bundles corepack, so install the pnpm version from package.json
COPY package.json ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')"

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY src/backend/package.json src/backend/
COPY src/frontend/package.json src/frontend/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY . .
ARG CNOTES_VERSION=0.0.0
RUN pnpm build
# Server with production dependencies only
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm deploy --legacy --prod --filter @cnotes/backend /out/backend

FROM node:26-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9 AS runtime
ARG CNOTES_VERSION=0.0.0
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    WEB_ROOT=/app/frontend \
    CNOTES_VERSION=$CNOTES_VERSION
WORKDIR /app/backend
COPY --from=build /out/backend/node_modules ./node_modules
COPY --from=build /out/backend/package.json ./package.json
COPY --from=build /app/src/backend/dist ./dist
COPY --from=build /app/src/frontend/dist/client /app/frontend
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/index.js"]
