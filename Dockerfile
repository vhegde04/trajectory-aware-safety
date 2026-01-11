FROM node:20-slim

WORKDIR /app

# Install deps
COPY package.json ./
RUN npm ci --omit=dev=false

# Copy source
COPY . .

# Build frontend
RUN npm run build

# Run server (serves /dist + /api/judge)
ENV NODE_ENV=production
EXPOSE 7860
CMD ["npm", "start"]
