FROM node:24-alpine

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .
RUN npm run test:unit

EXPOSE 3000

CMD ["npm", "run", "dev"]