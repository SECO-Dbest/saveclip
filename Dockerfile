FROM node:20-slim

# Install Python 3 (required by yt-dlp) and certificates/curl for HTTPS & healthchecks
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install latest standalone yt-dlp binary globally as a reliable fallback
RUN curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp

WORKDIR /app

# Install production Node.js dependencies first for optimal Docker layer caching
COPY package*.json ./
RUN npm ci --omit=dev

# Copy application source code
COPY server ./server
COPY public ./public

# Ensure the bundled yt-dlp binary inside node_modules has execute permissions on Linux
RUN chmod +x ./node_modules/youtube-dl-exec/bin/yt-dlp || true

# Set default production environment variables
ENV NODE_ENV=production
ENV PORT=3000

# Run as non-root user for container security
USER node

EXPOSE 3000

# Poll the /health endpoint every 30s
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://localhost:${PORT}/health || exit 1

CMD ["node", "server/server.js"]