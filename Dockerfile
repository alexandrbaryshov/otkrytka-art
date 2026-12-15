FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY public public
COPY scripts/build.mjs scripts/build.mjs
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/app/data
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY server server
COPY public/templates.js public/occasions.js public/picker-layout.js public/buyer-email.js public/
COPY package.json .
RUN mkdir /app/data && chown node:node /app/data
USER node
CMD ["node","server/index.mjs"]

