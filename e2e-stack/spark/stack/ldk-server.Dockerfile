# The Lightning node of the local Spark stack, from binaries built by fs/20_ldk_prepare.sh and fs/21_ldk_glue.py:
# upstream lightningdevkit/ldk-server 8163f4fe + public breez/ldk-node 17f01bb5 + the protocol files sspd vendors.
# (The dockerfile of breez/spark-sdk pins the fork breez/ldk-server, which is not public.)
FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*

COPY ldk-server /usr/local/bin/ldk-server
COPY ldk-server-cli /usr/local/bin/ldk-server-cli

ENV LDK_SERVER_NODE_GRPC_SERVICE_ADDRESS=0.0.0.0:3536

EXPOSE 9735 3536

ENTRYPOINT ["ldk-server"]
