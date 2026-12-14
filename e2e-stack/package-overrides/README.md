# Package overrides

Empty in the repository, and unused by the default harness run.

A run started with `E2E_PACKAGE_OVERRIDES=1`, and every run with the local Spark network (`E2E_SPARK=1`), joins
`compose.package-overrides.yml` (`scripts/lib.sh`). The app images then install the package tarballs (`*.tgz`) of this
directory over the installed packages of the same name and apply its source patches (`*.patch`) to the copy of the app
inside the image (`images/frontend/Dockerfile`, `images/frontend-widget/Dockerfile`). It is for an app revision whose
code needs packages that are not published yet. The committed `package.json` and `package-lock.json` are not changed,
and nothing here is committed: `spark/scripts/packages.sh` fills the directory and `.gitignore` keeps its content out
of the repository.
