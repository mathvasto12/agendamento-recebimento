FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
COPY scripts ./scripts
RUN mkdir -p /app/data
# Em produção, monte um volume/disco persistente em /app/data (ou defina DB_PATH)
EXPOSE 3000
CMD ["node", "src/server.js"]
