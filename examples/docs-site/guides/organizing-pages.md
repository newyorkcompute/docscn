# Organizing pages

## Navigation follows your folders

Each folder becomes a group in the sidebar. An `index.md` or `README.md` becomes
the page for its folder, and the one at the top becomes the home page.

## Order

Pages sort by file name, so `01-install.md` comes before `02-configure.md`. The
number does not appear in the title. You can also set the order in frontmatter:

```yaml
---
title: Install Acme
description: Shown in search engines and link previews.
order: 1
---
```

## Titles

A page's title comes from `title` in the frontmatter, then its first heading,
then its file name.
