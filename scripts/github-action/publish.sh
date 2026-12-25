#!/usr/bin/env bash
# Publishes FOLDER as the next version of SITE for action.yml.
set -euo pipefail

# Prints an annotation. GitHub ends it at the first unescaped line break.
annotate() {
  local message="$2"
  message="${message//'%'/%25}"
  message="${message//$'\r'/%0D}"
  message="${message//$'\n'/%0A}"
  echo "::$1 title=docscn::$message"
}

fail() {
  annotate error "$1"
  exit 1
}

if [[ ! "$SITE" =~ ^(https?://[^/]+)/sites/([A-Za-z0-9_-]+)([/?#].*)?$ ]]; then
  fail "Set \"site\" to the address of your docs site, such as https://docscn.ai/sites/acme-docs-1a2b3c4d. To create a site, run: docscn publish ./docs"
fi

host="${BASH_REMATCH[1]}"
site_id="${BASH_REMATCH[2]}"

[ -n "$DOCSCN_API_KEY" ] ||
  fail "\"api-key\" is empty. Create a key at $host/settings and save it as a repository secret. GitHub does not give secrets to pull requests from forks."

[ -d "$FOLDER" ] ||
  fail "There is no folder \"$FOLDER\". Check \"folder\", and run actions/checkout before this action."

log="$RUNNER_TEMP/docscn-cli/publish.log"

# People who can read the site can also read this summary, so it leaves out the
# repository name and the commit message.
if ! output="$(
  "$RUNNER_TEMP/docscn-cli/docscn" revise "$site_id" "$FOLDER" \
    --host "$host" \
    --author GitHub \
    --summary "Published from GitHub (${GITHUB_SHA:0:7})." 2>"$log"
)"; then
  fail "$(cat "$log")"
fi

while IFS= read -r line; do
  annotate warning "${line#Warning: }"
done <"$log"

echo "$output"

url="${output##*$'\n'}"
echo "url=$url" >>"$GITHUB_OUTPUT"
echo "Published docs to $url" >>"$GITHUB_STEP_SUMMARY"
