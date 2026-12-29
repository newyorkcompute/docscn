---
name: publish
description: Publish an existing HTML file, or a folder of Markdown as a docs site, to docscn. Use when the user asks to put a file or docs folder they already have on docscn.
argument-hint: <file.html or folder>
allowed-tools: Bash(docscn --version) Bash(docscn whoami)
---

# Publish to docscn

What to publish: $ARGUMENTS

1. Follow `${CLAUDE_PLUGIN_ROOT}/setup.md`.
2. Look at what you are about to publish. If it holds secrets, personal data, or
   anything that looks confidential, ask first.
3. Publish it as it is. Don't restyle or rewrite it unless asked.
   - **An HTML file:**
     `docscn publish <file> --title "<title>" --author "Claude Code"`. It has to be
     one complete document under 1 MB, so CSS, scripts, and images in other local
     files must be inlined first. Do that in a copy.
   - **A folder of Markdown:** `docscn publish <folder> --title "<title>"`. Folders
     become the navigation. Fix the broken links it warns about, then update the
     site with `docscn revise <site-slug> <folder>`.
   - **A single Markdown file:** ask whether they want a page, which
     `/docscn:new` makes, or a docs site with that one page.

If this file or folder was published before and the user wants an update, use
`docscn revise <slug> <path> --summary "<what changed>"`, which keeps the link.

Both are unlisted by default: anyone with the link can open them. Use
`--visibility private` or `public` only if the user asks.

Reply with the link.
