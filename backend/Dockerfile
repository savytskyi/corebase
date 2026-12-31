FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --production && yarn cache clean
COPY . .
# The license and notices of Corebase. Packages keep theirs in node_modules.
COPY --from=legal LICENSE NOTICE THIRD_PARTY_NOTICES.md /usr/share/doc/corebase/
USER node
EXPOSE 3000
CMD ["sh", "start.sh"]
