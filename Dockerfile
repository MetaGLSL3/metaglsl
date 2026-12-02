# MetaGLSL admin + site, for a server (see DEPLOY.md).
# The public site itself stays on GitHub Pages; this image is only needed to put the admin online.
FROM node:22-alpine
RUN apk add --no-cache git
WORKDIR /app
COPY package.json package-lock.json ./
# no runtime dependency: esbuild is only needed to minify when publishing
RUN npm ci --omit=dev --ignore-scripts && npm i --no-save --ignore-scripts esbuild@0.28
COPY --chown=node:node . .
RUN mkdir -p /data && chown node:node /data /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DATA_DIR=/data \
    UPLOADS_DIR=/data/uploads \
    THUMBS_DIR=/data/thumbs \
    TRUST_PROXY=1
VOLUME ["/data"]
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/api/site > /dev/null || exit 1
CMD ["node", "server.js"]
