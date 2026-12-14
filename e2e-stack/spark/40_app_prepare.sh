#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Step 4: the app for the Full-Stack test: feat/passkey-wallet-owner-decisions (890063eb) + the session taking the
# SSP of a local Spark network from wallet-api's config + the package tarballs. A VM-only working copy.
set -euo pipefail
A=/root/fs/app
cd "$A"
git checkout -q -f 890063eb && git clean -qfd -e node_modules -e build
python3 - <<'EOF'
# Product change that belongs on a branch feat/passkey-wallet-spark-local-network (its first version was lost with
# its session before it could be pushed; this is the source change only, its unit tests are not rebuilt):
# the Spark session pins the SSP a local wallet-api names (`sparkLocalSsp` of GET /v1/wallet/config). The package
# accepts it only in a loc build on regtest and throws otherwise, so a deployed build never takes a server-named SSP.
p = 'src/components/home/wallet/wallet-client.ts'
s = open(p).read()
for old, new in [
    ("  SparkDeviceSession,\n  sparkNetworkOf,\n", "  SparkDeviceSession,\n  sparkLocalSspOf,\n  sparkNetworkOf,\n"),
    ("  families: { spark?: boolean };\n  sparkNetwork?: unknown;\n}", "  families: { spark?: boolean };\n  sparkNetwork?: unknown;\n  sparkLocalSsp?: unknown;\n}"),
    ("        network: sparkNetworkOf(config, { env }),\n        env,\n",
     "        network: sparkNetworkOf(config, { env }),\n        env,\n"
     "        // The SSP of a local Spark network (full-stack test): refused by the package outside a loc build on regtest.\n"
     "        ...(config.sparkLocalSsp === undefined\n          ? {}\n          : { localSspIdentityPublicKey: sparkLocalSspOf(config, { env }) }),\n"),
]:
    assert s.count(old) == 1, old
    s = s.replace(old, new)
open(p, 'w').write(s)

# The scope that opens the session hands the field on (it passed only `sparkNetwork`). The key is kept as a string so
# the effect that opens the session does not run again for an equal answer.
p = 'src/components/home/wallet/passkey-spark.tsx'
s = open(p).read()
for old, new in [
    ("  open,\n  sparkNetwork,\n  onChange,\n  checkRef,\n}: {\n  open: UnlockedPasskey;\n  sparkNetwork: unknown;\n",
     "  open,\n  sparkNetwork,\n  sparkLocalSspKey,\n  onChange,\n  checkRef,\n}: {\n  open: UnlockedPasskey;\n  sparkNetwork: unknown;\n  sparkLocalSspKey?: unknown;\n"),
    ("      device = createWalletClient().sparkSession(open, { families: { spark: true }, sparkNetwork });",
     "      device = createWalletClient().sparkSession(open, {\n        families: { spark: true },\n        sparkNetwork,\n"
     "        ...(sparkLocalSspKey === undefined ? {} : { sparkLocalSsp: { identityPublicKey: sparkLocalSspKey } }),\n      });"),
    ("  }, [token, accountId, keys, sparkNetwork, paymentConfirmation]);",
     "  }, [token, accountId, keys, sparkNetwork, sparkLocalSspKey, paymentConfirmation]);"),
    ("          sparkNetwork={config?.sparkNetwork}\n",
     "          sparkNetwork={config?.sparkNetwork}\n"
     "          sparkLocalSspKey={(config?.sparkLocalSsp as { identityPublicKey?: unknown } | undefined)?.identityPublicKey}\n"),
]:
    assert s.count(old) == 1, old
    s = s.replace(old, new)
open(p, 'w').write(s)
EOF
[ -d node_modules ] || npm ci >/root/fs/app-ci.log 2>&1
npm install --no-save /root/fs/tgz/dfx.swiss-core-*.tgz /root/fs/tgz/dfx.swiss-react-*.tgz /root/fs/tgz/dfx.swiss-wallet-*.tgz >/root/fs/app-tgz.log 2>&1
node -e "for (const p of ['core','react','wallet']) console.log(p, require('/root/fs/app/node_modules/@dfx.swiss/'+p+'/package.json').version)"
grep -n '"build:loc"\|"build:dev"\|"build"' package.json; ls src/config/features/
