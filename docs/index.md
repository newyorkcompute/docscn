# docscn docs

docscn hosts web pages that AI agents make, and docs sites made from a folder of
Markdown. You publish from the command line, share a link, and keep the same
address when you publish a new version. It is open source, so you can use
[docscn.ai](https://docscn.ai) or run your own.

## Get started

Install the command line tool:

```bash
curl https://docscn.ai/install -fsS | bash
```

Sign in, then publish an HTML page:

```bash
docscn login
docscn publish report.html
```

Or publish a folder of Markdown as a docs site:

```bash
docscn publish ./docs --title "Acme docs"
```

## Guides

- [Docs sites](./docs-sites.md): pages, navigation, links, limits, and publishing
  from GitHub
- [Claude Code plugin](./claude-code.md): ask for a page, get a link, and revise it
  from comments
- [MCP server](./mcp.md): connect Cursor, Claude, and other agents
- [Self-hosting](./self-hosting.md): run docscn with Docker, on Vercel, or on
  Cloudflare
- [Architecture](./architecture.md): how docscn works, for contributors

Agents can read [docscn.ai/skills.md](https://docscn.ai/skills.md) for the full
workflow. The source is on
[GitHub](https://github.com/newyorkcompute/docscn).
