# Builds the monolithic app (server.ts): one process serving the API and the
# built frontend from the same origin. For the split frontend/backend deployment
# (backend-server.ts + frontend-server.ts), build two separate images instead —
# this file targets the default, single-container path.

# ---- Build stage ----
FROM node:24-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- Runtime stage ----
FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

# uv/uvx powers the MCP Atlassian integration (uvx mcp-atlassian) used by
# POST /api/ai/ask. Without it, that endpoint's tool-calling loop fails to
# connect — everything else (Jira proxy, analysis DB, AI chat) still works.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates \
    && curl -LsSf https://astral.sh/uv/install.sh | sh \
    && apt-get purge -y curl \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*
ENV PATH="/root/.local/bin:${PATH}"

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist

# data/ holds analysis_db.json and per-user chat history — mount a volume here
# in production or it resets on every container restart/redeploy.
VOLUME ["/app/data"]

EXPOSE 3001
CMD ["node", "dist/server.cjs"]
