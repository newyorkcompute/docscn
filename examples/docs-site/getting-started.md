---
order: 1
---

# Getting started

## Sign in

Docs sites belong to an account, so sign in once before you publish:

```bash
docscn login
```

## Publish a folder

```bash
docscn publish ./docs --title "Acme docs"
```

docscn uploads the Markdown, images, and downloads in the folder and prints the
address of your site. Hidden files, `node_modules`, and unsupported file types
stay on your computer.

## Update the site

Use the last part of the site's address to publish a new version:

```bash
docscn revise acme-docs-1a2b3c4d ./docs
```

Only files that changed are uploaded.

## Choose who can read it

New sites are unlisted: anyone with the link can read them. Pass
`--visibility public` or `--visibility private`, or change it later with the
**Share** button on the site.
