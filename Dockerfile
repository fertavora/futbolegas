# syntax=docker/dockerfile:1

FROM node:20.19.6-bookworm-slim AS deps
WORKDIR /app
# node:20.19.6-bookworm-slim ya enlaza Yarn Classic 1.22.22 en /usr/local/bin/yarn.
# --force lo sustituye y deja clavado ese pin; el lockfile es Yarn Classic 1.
RUN npm install -g yarn@1.22.22 --force
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

FROM node:20.19.6-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install -g yarn@1.22.22 --force
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Vacías por defecto. Actions las rellena en el build de QA.
# NEXT_PUBLIC_* se incrustan en el bundle; no son secretos de runtime.
ARG NEXT_PUBLIC_SUPABASE_URL=
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY=
ARG NEXT_PUBLIC_APP_URL=
ARG NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY=
ARG NEXT_PUBLIC_REGISTRO_CERRADO=
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY=$NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY \
    NEXT_PUBLIC_REGISTRO_CERRADO=$NEXT_PUBLIC_REGISTRO_CERRADO

# sharp llega por la dependencia de next (lockfile) y el trace de standalone
# lo incluye para next/image.
RUN yarn build

FROM node:20.19.6-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=6300 \
    HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs --home-dir /app nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 6300

# Docker inyecta HOSTNAME con el id del contenedor y pisaría el ENV.
# El export de aquí gana y deja el proceso en 0.0.0.0:6300.
CMD ["sh", "-c", "export HOSTNAME=0.0.0.0; export PORT=\"${PORT:-6300}\"; exec node server.js"]
