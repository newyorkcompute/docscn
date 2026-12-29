# Set up the docscn CLI

Work through these in order. Skip whatever is already done.

## 1. Find the CLI

Run `docscn --version`. If the shell can't find it, try
`~/.local/bin/docscn --version`, which is where the installer puts it. If only
that one works, use the full path in every command.

If neither works, ask the user before you install it, because this runs a script
from the internet:

    curl https://docscn.ai/install -fsS | bash

The installer supports macOS and Linux. On Windows, run it inside WSL.

If the version is older than 0.4.0, offer to run the same installer again.
Versions that old can't update themselves.

## 2. Sign in

Run `docscn whoami`. If it fails because the API key is missing or was rejected,
tell the user that a browser window will open, then run `docscn login`. It waits
until they approve, so give it a timeout of 10 minutes. If no browser opens,
give them the link and code that it prints.

If it says `fetch failed`, the CLI can't reach its server, which is often a local
one that isn't running. `defaultHost` in `~/.docscn/config.json` names it. Read
only that field, because the file also holds the API key. Ask whether to use
https://docscn.ai instead. If so, set `DOCSCN_URL=https://docscn.ai` for each
command, and warn the user before you sign in: the CLI keeps one sign-in, so this
replaces the saved one.

Never ask for a password or an API key in the chat.

## 3. Know which server you are using

`docscn whoami` prints it. The CLI uses `DOCSCN_URL`, then the server the user
last signed in to, then https://docscn.ai. Don't pass `--host` unless the user
names another server.

## When a command fails

Show the user the error once, and don't retry blindly.

- **413:** the page is over 1 MB. Shrink images and embedded data.
- **429:** too many requests. Wait a minute, then try once more.
- **507:** the account's storage is full. Ask the user before deleting anything.
- **Unknown command:** the CLI is old. Offer to run `docscn update`, or the
  installer if `update` is unknown too.
