FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
# Only for a run that sets E2E_PACKAGE_OVERRIDES=1 (compose.spark.yml, the Full-Stack test for Lightning): package
# tarballs of e2e-stack/package-overrides/ replace the installed packages of the same name, so the app can be built
# against packages that are not published yet. package.json and the lockfile stay as committed (--no-save). The
# default build (0) installs nothing from there, whatever the directory holds.
ARG E2E_PACKAGE_OVERRIDES=0
COPY e2e-stack/package-overrides/ /package-overrides/
RUN if [ "$E2E_PACKAGE_OVERRIDES" = "1" ]; then \
      ls /package-overrides/*.tgz > /dev/null && \
      npm install --no-save --ignore-scripts /package-overrides/*.tgz; \
    fi
COPY . .
# With the tarballs, source patches of the same directory: app changes that belong to the packages' state and are
# not on this branch yet (spark/README.md names each). None in the default build.
RUN if [ "$E2E_PACKAGE_OVERRIDES" = "1" ] && ls /package-overrides/*.patch > /dev/null 2>&1; then \
      apk add --no-cache patch > /dev/null && \
      for p in /package-overrides/*.patch; do patch -p1 < "$p" || exit 1; done; \
    fi

# Default is intentionally a loopback address, not "http://api:3000": CRA bakes this value
# into the JS bundle at build time, so it must be an address the *browser* can reach, not
# just the container running nginx. "http://api:3000" only resolves from inside the sandbox
# network; a host browser (manual exploration) cannot resolve "api" at all.
# "http://localhost:3000" works from both places instead: inside the `tests` container it
# hits the socat forwarder (images/playwright/entrypoint.sh) relaying to front-api; on the
# host it hits the published proxy port that forwards to the same front-api. front-api sends
# /v1/wallet/* to wallet-api and every other path it does not answer itself to the real API. See
# e2e-stack/README.md ("Manual exploration") for the full explanation.
# Keep it a plain-http local address for the `frontend` service: on localhost the passkey wallet takes
# its environment from this URL (walletEnvForHost in src/components/home/wallet/passkey-host.ts), and an
# https STG, DEV or production API URL here would move the wallet off `loc`, away from the harness's
# wallet-api (relying party `localhost` on http://localhost:3001). The services frontend-stg and
# frontend-dev (compose.yml) set the hosted API URL on purpose, with REACT_APP_PUBLIC_URL and
# REACT_APP_FEATURE_ENV as scripts/build.sh sets them for stg and dev.
ARG REACT_APP_API_URL=http://localhost:3000
# Browser origin. Needs a top-level domain: @IsUrl() rejects http://frontend/...
ARG REACT_APP_PUBLIC_URL=http://frontend.e2e.test
ARG REACT_APP_BUILD_ID=e2e-stack
ENV REACT_APP_API_URL=${REACT_APP_API_URL}
ENV REACT_APP_PUBLIC_URL=${REACT_APP_PUBLIC_URL}
ENV REACT_APP_BUILD_ID=${REACT_APP_BUILD_ID}
# Feature switches (src/config/features/<env>.json): loc for `frontend`; without it this production build would use
# prd.json.
ARG REACT_APP_FEATURE_ENV=loc
ENV REACT_APP_FEATURE_ENV=${REACT_APP_FEATURE_ENV}
ENV CI=false

# Do not use `npm run build` — scripts/build.sh patches .env with a public API URL.
RUN node scripts/generate-version.js && npx react-app-rewired build

FROM nginx:alpine
COPY --from=builder /app/build /usr/share/nginx/html
COPY e2e-stack/images/frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
