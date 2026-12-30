# lib.sh: what every full-stack script needs: Docker, the checkouts of the three services and the packages.
export CI=true FORCE_COLOR=0 NO_COLOR=1
S="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if ! docker compose version >/dev/null 2>&1 || ! docker buildx version >/dev/null 2>&1; then
  (apt-get update && apt-get install -y docker.io docker-compose-v2 docker-buildx) >/tmp/apt.log 2>&1 || tail -3 /tmp/apt.log
fi
docker info >/dev/null 2>&1 || { (service docker start || (dockerd >/tmp/dockerd.log 2>&1 &)) >/dev/null 2>&1; sleep 8; }
cd "$S/.." || exit 2
D="$(cd ../../dfxswiss && pwd)"
export E2E_API_REPO="$D/backend" E2E_WALLET_API_REPO="$D/wallet-api" E2E_FRONT_API_REPO="$D/front-api"
rm -rf node_modules; npm ci --ignore-scripts --no-audit --no-fund >/tmp/npm.log 2>&1 || tail -3 /tmp/npm.log
