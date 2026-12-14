# Package overrides

The app of this branch imports from `@dfx.swiss/core`, `@dfx.swiss/react` and `@dfx.swiss/wallet` what no published
version has yet. `unpublished.json` says so, and while that file exists every harness run builds the app with the
packages of a local checkout instead of the published ones:

1. `scripts/up.sh` builds the three packages from a checkout of DFXswiss/packages (`E2E_PACKAGES_REPO`, by default the
   sibling directory `../packages`, at whatever commit it holds) in an image of its own (`images/packages/Dockerfile`)
   and copies their tarballs (`*.tgz`) into this directory. Without a checkout it stops and says what is missing.
2. `scripts/lib.sh` joins `compose.package-overrides.yml`, so the app images (`images/frontend/Dockerfile`,
   `images/frontend-widget/Dockerfile`) install the tarballs over the installed packages of the same name.

Nothing is published, the committed `package.json` and `package-lock.json` are not changed, the checkout of the
packages is not changed, and nothing of this directory but this file and `unpublished.json` is committed
(`.gitignore`). `E2E_PACKAGE_TARBALLS=keep` skips step 1 and uses the tarballs that are already here.

## What is left for DFX: publishing

The override ends with three steps, in this order:

1. Publish `@dfx.swiss/core`, `@dfx.swiss/react` and `@dfx.swiss/wallet` as beta versions from the merged package
   chain (DFXswiss/packages).
2. Set the three pins in `package.json` to those versions and update `package-lock.json` (`npm install`).
3. Remove the override: delete `unpublished.json`. The default run then builds the app from the committed
   `package.json` and lockfile alone, and needs no checkout of the packages.

`E2E_PACKAGE_OVERRIDES=1`, and every run with the local Spark network (`E2E_SPARK=1`), keep building with the tarballs
after that, for the next app revision that is ahead of the published packages.
