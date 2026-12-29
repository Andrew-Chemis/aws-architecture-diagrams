#!/bin/sh
# Runs Node when it is installed but not on the PATH, which is common in a shell a version manager never set up:
#   sh node.sh inventory.mjs cdk.out
# It looks only where version managers and installers put Node, so it answers at once instead of searching the disk.
script="$(dirname "$0")/${1##*/}"
[ -f "$script" ] || { echo "usage: sh node.sh <script beside this file> [arguments]" >&2; exit 2; }
shift
for node in "$(command -v node)" \
  "${MISE_DATA_DIR:-$HOME/.local/share/mise}"/installs/node/*/bin/node \
  "${NVM_DIR:-$HOME/.nvm}"/versions/node/*/bin/node \
  "${FNM_DIR:-$HOME/.local/share/fnm}"/node-versions/*/installation/bin/node \
  "${ASDF_DATA_DIR:-$HOME/.asdf}"/installs/nodejs/*/bin/node \
  "${VOLTA_HOME:-$HOME/.volta}"/tools/image/node/*/bin/node \
  /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node "$HOME"/.local/bin/node; do
  [ -x "$node" ] || continue
  major="$("$node" -p 'process.versions.node.split(".")[0]' 2>/dev/null)"
  [ "${major:-0}" -ge 22 ] && exec "$node" "$script" "$@"
done
echo "Node 22 or later was not found. Install it from https://nodejs.org, or give its path." >&2
exit 127
