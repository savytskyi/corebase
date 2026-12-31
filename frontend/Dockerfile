FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile
COPY . .
# Public values compiled into the bundle. Never pass a secret here.
ARG API_HOST
ARG API_PREFIX=api/v1
ARG FRONTEND_HOST
ARG BRAND_NAME=Corebase
ARG SUPPORT_EMAIL
ARG STRIPE_PUBLISHABLE_KEY
ARG TURNSTILE_SITE_KEY
ARG GOOGLE_MAPS_API_KEY
ARG IPINFO_TOKEN
ARG MIXPANEL_TOKEN
ARG MIXPANEL_API_HOST
ARG ROLLBAR_ACCESS_TOKEN
ARG ROLLBAR_ENDPOINT
ARG FIREBASE_CONFIG
ARG META_PIXEL_ID
RUN yarn build && node scripts/write-npm-notices.js dist/third-party-licenses/npm-packages.txt

FROM nginx:1.28-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
# The license and notices of Corebase. Those of the packages are served at /third-party-licenses/.
COPY --from=legal LICENSE NOTICE THIRD_PARTY_NOTICES.md /usr/share/doc/corebase/
