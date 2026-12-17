# The tarballs of @dfx.swiss/core, react and wallet from a checkout of DFXswiss/packages (the build context), for an
# app revision whose code needs packages that are not published yet (e2e-stack/package-overrides/README.md).
# scripts/up.sh builds this image and copies /out into e2e-stack/package-overrides/. Nothing is published, and the
# checkout is not changed: the build runs on a copy inside the image.
FROM node:24-alpine AS build
WORKDIR /packages
COPY . .
RUN npm ci --ignore-scripts --no-audit --no-fund
RUN npx lerna run build --scope @dfx.swiss/core --scope @dfx.swiss/react --scope @dfx.swiss/wallet
# A tarball without its build output would install an empty package: stop here instead.
RUN mkdir /out && \
    for package in core react wallet; do \
      test -f "packages/$package/dist/index.js" || { echo "packages/$package was not built" >&2; exit 1; }; \
      (cd "packages/$package" && npm pack --pack-destination /out > /dev/null) || exit 1; \
    done

FROM scratch
COPY --from=build /out/ /out/
