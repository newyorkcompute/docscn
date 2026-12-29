# Claude Code plugin

Ask Claude Code for a page and get a docscn link back. When people comment on it,
Claude can revise it at the same link.

## Install

In Claude Code, run:

```text
/plugin marketplace add newyorkcompute/docscn
/plugin install docscn@docscn
```

The first time you make a page, Claude offers to install the
[docscn command line tool](./index.md#get-started) and opens your browser to
sign in. It works on macOS and Linux, and on Windows inside WSL.

## Make a page

```text
/docscn:new a plan for moving our auth to passkeys
```

Claude reads the code and files it needs, writes the page, publishes it, and
replies with the link. Pages are unlisted, so anyone with the link can open them.
Ask for a private page if you want to choose who can.

## Revise it from comments

Comment on the page, press **Send to agent**, then run:

```text
/docscn:revise
```

Claude makes the changes, publishes a new version at the same link, and resolves
the comments it handled. You can also give it a link and say what to change:

```text
/docscn:revise https://docscn.ai/artifacts/your-page shorten the rollout section
```

## Publish something you already have

```text
/docscn:publish report.html
/docscn:publish ./docs
```

A folder of Markdown becomes a [docs site](./docs-sites.md).

## Use your own server

Sign in to it once, and the plugin uses it from then on:

```bash
docscn login --host https://docs.example.com
```

## How pages look

The plugin includes a
[style guide](https://github.com/newyorkcompute/docscn/blob/main/plugins/docscn/style-guide.md)
that covers writing, four looks, and the generic AI look to avoid. What you ask for
comes first, so name your own colors or brand if you have them. Agents without the
plugin can read the same guide at
[docscn.ai/style-guide.md](https://docscn.ai/style-guide.md).
