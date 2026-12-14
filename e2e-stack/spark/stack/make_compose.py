#!/usr/bin/env python3
"""Writes regtest/local/docker-compose.dfx.yml from the compose file of breez/spark-sdk 7b612422.

Two changes, both because the Lightning node image is built outside compose (ldk-server.Dockerfile):
  - the Lightning node services take the image spark-local-ldk-server:latest and have no build section;
  - the tools image takes the node's CLI from that image instead of from the service's build.
"""
import sys

path = sys.argv[1]
with open(f"{path}/docker-compose.yml", encoding="utf-8") as handle:
    text = handle.read()

old_node = """  image: spark-local-ldk-server:latest
  build:
    context: ../../crates/spark-itest/docker
    dockerfile: ldk-server.dockerfile
"""
assert text.count(old_node) == 1
text = text.replace(old_node, "  image: spark-local-ldk-server:latest\n")

old_context = "      ldk_server: service:ldk-server\n"
assert text.count(old_context) == 1
text = text.replace(old_context, "      ldk_server: docker-image://spark-local-ldk-server:latest\n")

with open(f"{path}/docker-compose.dfx.yml", "w", encoding="utf-8") as handle:
    handle.write(text)
print("written", f"{path}/docker-compose.dfx.yml")
