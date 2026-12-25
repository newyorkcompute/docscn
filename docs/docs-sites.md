# Docs sites

docscn turns a folder of Markdown into a website with navigation, search, and
links that work.

```bash
docscn login
docscn publish ./docs --title "Acme docs"
```

The command prints the site's address, such as
`https://docscn.ai/sites/acme-docs-1a2b3c4d`. To publish a new version at the
same address, use the last part of it:

```bash
docscn revise acme-docs-1a2b3c4d ./docs
```

Only changed files are uploaded. [`examples/docs-site`](https://github.com/newyorkcompute/docscn/tree/main/examples/docs-site) is
a complete example.

## Publish from GitHub

The docscn GitHub Action updates a site whenever you push to its repository.

1. Publish the site once with `docscn publish ./docs`, and copy its address.
2. Create an API key under **Settings** on docscn, with the account that owns the
   site. In the GitHub repository, add it under **Settings → Secrets and
   variables → Actions** as a secret named `DOCSCN_API_KEY`.
3. Add `.github/workflows/publish-docs.yml` with your site's address:

```yaml
name: Publish docs

on:
  push:
    branches: [main]
    paths: ['docs/**', '.github/workflows/publish-docs.yml']
  workflow_dispatch:

permissions:
  contents: read

# Publishes one push at a time, so an older one never replaces a newer one.
concurrency: publish-docs

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: newyorkcompute/docscn@main
        with:
          folder: docs
          site: https://docscn.ai/sites/acme-docs-1a2b3c4d
          api-key: ${{ secrets.DOCSCN_API_KEY }}
```

The run shows links to missing files as warnings. Later steps can read the site's
address from the action's `url` output.

- The address also tells the action which server to use, so self-hosted servers
  need no other setting. GitHub must be able to reach the server.
- An API key can change everything in its account. To use one version of the
  action until you choose to update, replace `main` with a commit SHA.
- The action runs on Linux and macOS runners.

## Pages and navigation

| File                 | Address            |
| -------------------- | ------------------ |
| `index.md`           | `/`                |
| `getting-started.md` | `/getting-started` |
| `guides/README.md`   | `/guides`          |
| `guides/setup.md`    | `/guides/setup`    |

`index.md` or `README.md` is the page for its folder. The sidebar follows your
folders and sorts by file name, so `01-install.md` comes before `02-use.md`. The
number stays in the address but not in the title.

Frontmatter is optional:

```yaml
---
title: Install Acme
description: Shown in search engines and link previews.
order: 1
---
```

Without a `title`, docscn uses the first heading, then the file name. Pages with
an `order` come before pages without one.

## Links and images

Link to files by relative path, as you would on GitHub: `[Setup](guides/setup.md)`
or `![Logo](images/logo.png)`. Publishing warns you about links to files that are
not in the folder.

## Markdown

Pages support GitHub-flavored Markdown: tables, task lists, footnotes, and
highlighted code. Safe HTML such as `<details>` works. Scripts, styles, forms,
and embeds are removed. MDX is not supported.

## What gets published

The CLI uploads Markdown, images, and downloads such as PDF, CSV, and ZIP files.
It skips hidden files, `node_modules`, symbolic links, and every other file type,
and lists what it skipped.

| Limit             | Value                                      |
| ----------------- | ------------------------------------------ |
| Files in a site   | 1,000                                      |
| One file          | 4 MB, or 1 MB for Markdown                 |
| A whole site      | 50 MB                                      |
| All of your sites | 500 MB, unless the server sets another one |

## Who can read a site

Sites are unlisted by default, so anyone with the link can read them. Use
`--visibility public` or `--visibility private` when you publish, or the
**Share** button on the site. Private sites work like
[private artifacts](./architecture.md#artifact-visibility).

Review comments are not available on docs sites yet.
