# Node は 26（Active LTS）、nginx は stable で固定する
ARG NODE_IMAGE=node:26.15.0-trixie-slim
ARG NGINX_IMAGE=nginx:1.30.9-alpine

# ---- dev: compose の frontend サービス（ソースはマウントする） ----
# node イメージの node ユーザーは UID 1000。ホストのファイルを root の持ち物にしない
FROM ${NODE_IMAGE} AS dev
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# ---- build: 静的ファイル（dist/）を作る ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY . .
# Cognito の ID はビルド時に埋め込まれる（環境ごとにイメージをビルドする）
ARG VITE_USER_POOL_ID
ARG VITE_USER_POOL_CLIENT_ID
RUN npm run build

# ---- prod: 本番（ECS）で使う nginx ----
FROM ${NGINX_IMAGE} AS prod
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
