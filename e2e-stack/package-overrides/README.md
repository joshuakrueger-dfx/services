# Package overrides

Empty in the repository, and unused by the default harness run.

A run that sets `E2E_PACKAGE_OVERRIDES=1` for the app images (today only the Full-Stack test for Lightning,
`compose.spark.yml`) installs the package tarballs (`*.tgz`) of this directory over the installed packages of the same
name and applies its source patches (`*.patch`) to the copy of the app inside the image
(`images/frontend/Dockerfile`, `images/frontend-widget/Dockerfile`). The committed `package.json` and
`package-lock.json` are not changed, and nothing here is committed: `spark/scripts/packages.sh` fills the directory
and `.gitignore` keeps its content out of the repository.
