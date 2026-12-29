# docscn plugin for Claude Code

Ask for a page, get a link, and let Claude revise it from the comments.

```text
/plugin marketplace add newyorkcompute/docscn
/plugin install docscn@docscn
```

| Command                      | What it does                                                      |
| ---------------------------- | ----------------------------------------------------------------- |
| `/docscn:new <what to make>` | Writes a page, publishes it as unlisted, and gives you the link   |
| `/docscn:revise [link]`      | Handles the comments you sent to your agent, or those on one page |
| `/docscn:publish <path>`     | Publishes an HTML file, or a folder of Markdown as a docs site    |

The first command installs the docscn CLI if you agree, then opens your browser
to sign in.

Pages go to [docscn.ai](https://docscn.ai). To use your own instance, run
`docscn login --host https://docs.example.com` once.

[`style-guide.md`](./style-guide.md) sets how pages read and look. docscn also
serves it at [docscn.ai/style-guide.md](https://docscn.ai/style-guide.md) for
agents that don't use the plugin.

## Work on the plugin

```bash
claude --plugin-dir ./plugins/docscn
claude plugin validate ./plugins/docscn
```
