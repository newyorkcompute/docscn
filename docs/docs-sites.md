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

Only changed files are uploaded. [`examples/docs-site`](../examples/docs-site) is
a complete example.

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
