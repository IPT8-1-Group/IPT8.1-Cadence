FROM node:24-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . ./
RUN npm run test:unit -- --run

EXPOSE 5173

CMD ["sh", "-c", "npm run test:unit -- --run && npm run dev -- --host 0.0.0.0 --port 5173"]
