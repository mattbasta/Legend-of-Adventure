# Production image for Legend of Adventure. See docs/deployment.md.
#
# The server runs TypeScript directly, so the only things to build are the
# browser bundles, which are listed in scripts/clientBuild.ts. That happens in a
# stage of its own, which keeps esbuild and the rest of the dev dependencies out of
# the runtime image.

FROM node:26-slim AS base
WORKDIR /app
COPY package.json package-lock.json ./
# Optional npm mirror (Verdaccio on Daddy). A plain environment variable is not
# visible to `docker build`; docker-compose.yml passes this as a build arg.
ARG NPM_REGISTRY=https://registry.npmjs.org/

FROM base AS client
RUN --mount=type=cache,target=/root/.npm \
    npm ci --prefer-offline --registry="$NPM_REGISTRY"
COPY scripts ./scripts
COPY src ./src
COPY www ./www
RUN npm run build:client

FROM base AS runtime
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --prefer-offline --registry="$NPM_REGISTRY"
COPY index.ts ./
COPY src ./src
# Tileset data read by src/terrainGen/featureTiles.ts at startup.
COPY resources/tilesets ./resources/tilesets
COPY --from=client /app/www ./www

ENV NODE_ENV=production \
    PORT=8080
EXPOSE 8080
USER node

# Run node directly rather than through `npm start` so that it receives the
# SIGTERM Docker sends on redeploy and can shut down cleanly.
CMD ["node", "index.ts"]
