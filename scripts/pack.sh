#!/bin/sh
# Builds paseo-switchboard.zip, the standalone Pi extension switchboard.ts and SHA256SUMS in a new
# directory. The ZIP holds the npm pack file list under paseo-switchboard/, the layout the hub
# updater and setup kit verify.
set -eu
cd "$(dirname "$0")/.."
out=${1:?usage: scripts/pack.sh NEW_DIRECTORY}
mkdir -m 700 "$out"
out=$(cd "$out" && pwd -P)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
filename=$(npm pack --ignore-scripts --silent --pack-destination "$tmp")
mkdir "$tmp/paseo-switchboard"
tar xzf "$tmp/$filename" --strip-components=1 -C "$tmp/paseo-switchboard"
test -f "$tmp/paseo-switchboard/paseo-plugin.json"
(cd "$tmp" && zip -q -X -r "$out/paseo-switchboard.zip" paseo-switchboard)
cp pi/switchboard.ts "$out/switchboard.ts"
(cd "$out" && sha256sum paseo-switchboard.zip switchboard.ts > SHA256SUMS && sha256sum -c SHA256SUMS)
