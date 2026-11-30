FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY . .

# Next bakes NEXT_PUBLIC_* into the browser bundle at build time, so each
# service URL has to be known here rather than set on the running container.
# The defaults are the current deployment; pass --build-arg to point a build
# at different ones (another region, a staging stack) without editing this file.
ARG NEXT_PUBLIC_CODE_URL=https://codeservice-1040040326387.europe-west1.run.app
ARG NEXT_PUBLIC_AUTH_URL=https://authservice-1040040326387.us-west1.run.app
ARG NEXT_PUBLIC_GAME_URL=https://gameservice-6raq3sj3ba-ew.a.run.app
ARG NEXT_PUBLIC_LOBBY_URL=https://lobbyservice-6raq3sj3ba-ew.a.run.app
ENV NEXT_PUBLIC_CODE_URL=$NEXT_PUBLIC_CODE_URL
ENV NEXT_PUBLIC_AUTH_URL=$NEXT_PUBLIC_AUTH_URL
ENV NEXT_PUBLIC_LOBBY_URL=$NEXT_PUBLIC_LOBBY_URL
ENV NEXT_PUBLIC_GAME_URL=$NEXT_PUBLIC_GAME_URL

RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
EXPOSE 3000
CMD ["node", "server.js"]