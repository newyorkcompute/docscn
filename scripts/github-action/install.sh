#!/usr/bin/env bash
# Downloads the docscn CLI for action.yml and checks it against SHA256SUMS.
set -euo pipefail

fail() {
  echo "::error title=docscn::$1"
  exit 1
}

case "$(uname -s)" in
  Linux) platform=linux ;;
  Darwin) platform=darwin ;;
  *) fail "This action runs on Linux and macOS runners only." ;;
esac

case "$(uname -m)" in
  arm64 | aarch64) arch=arm64 ;;
  x86_64 | amd64) arch=x64 ;;
  *) fail "This action does not support $(uname -m) runners." ;;
esac

asset="docscn-$platform-$arch"
release="https://github.com/newyorkcompute/docscn/releases/download/$CLI_VERSION"
directory="$RUNNER_TEMP/docscn-cli"

mkdir -p "$directory"
cd "$directory"

for file in "$asset" SHA256SUMS; do
  curl -fsSL --retry 3 -o "$file" "$release/$file" ||
    fail "Could not download $file from docscn $CLI_VERSION."
done

if command -v sha256sum >/dev/null; then
  checksum=(sha256sum)
else
  checksum=(shasum -a 256)
fi

grep "  $asset\$" SHA256SUMS | "${checksum[@]}" -c - >/dev/null ||
  fail "The downloaded docscn CLI does not match its checksum."

chmod +x "$asset"
mv "$asset" docscn
