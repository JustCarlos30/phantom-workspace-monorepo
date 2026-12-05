FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/harness/package.json packages/harness/
COPY packages/ui/package.json packages/ui/
COPY apps/desktop/package.json apps/desktop/
RUN --mount=type=cache,target=/root/.npm \
    if [ -f package-lock.json ]; then npm ci; else npm install; fi

FROM deps AS dev
COPY . .
EXPOSE 6006
CMD ["npm", "run", "storybook"]

FROM deps AS verify
COPY . .
RUN npm run verify -w phantom-ui

FROM deps AS build
COPY . .
RUN npm run build-storybook -w phantom-ui

FROM nginx:alpine AS preview
COPY --from=build /app/packages/ui/storybook-static /usr/share/nginx/html
EXPOSE 80
