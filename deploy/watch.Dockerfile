# The daily watch jobs. Build from the repository root; Node runs the TypeScript files directly.
# The digest is that of the multi-architecture index.
FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps ./apps
RUN COREPACK_ENABLE_DOWNLOAD_PROMPT=0 pnpm install --frozen-lockfile --prod
COPY graph ./graph
COPY docs/sources/manual-checks.yaml ./docs/sources/
# A new named volume takes the owner of this directory.
RUN mkdir /reports && chown node:node /reports
USER node
# Exec form: node itself receives the stop signal.
CMD ["node", "apps/api/bin/ventanilla.ts", "watch", "daily"]
