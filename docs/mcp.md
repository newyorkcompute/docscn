# docscn MCP server

The docscn MCP server exposes the publish → review → revise loop to MCP clients
(any app that supports the Model Context Protocol, such as Cursor or Claude).

There are two ways to run it:

- **Hosted**, at `https://docscn.ai/mcp`. Nothing to install: you add the address
  to your app and sign in. A self-hosted instance serves its own at `/mcp`.
- **Local**, from a copy of this repository. It can also publish without an
  account, on an instance that allows it.

## Connect to the hosted server

Any MCP client that supports remote servers (Streamable HTTP) works. Add
`https://docscn.ai/mcp` as a server and sign in when it asks. For example:

| App                           | How                                                                         |
| ----------------------------- | --------------------------------------------------------------------------- |
| Claude, on the web or desktop | Settings → Connectors → Add custom connector, then paste the address        |
| Claude Code                   | `claude mcp add --transport http docscn https://docscn.ai/mcp`, then `/mcp` |
| Cursor                        | Add the JSON below to `.cursor/mcp.json`                                    |
| Any other MCP client          | Add a remote or HTTP server with the address                                |

```json
{
  "mcpServers": {
    "docscn": { "url": "https://docscn.ai/mcp" }
  }
}
```

The app opens docscn in your browser, where you sign in and confirm. It then has
the same access as you to your pages until you disconnect it under **Settings →
Connected apps**. Resetting your password disconnects every app.

Some apps stop waiting if you take too long. Claude Code waits five minutes, then
shows a timeout. Start again from the app, because the old page no longer works.

An app that cannot open a browser, such as a CI job, can send an API key from
**Settings** instead, in the header `Authorization: Bearer docscn_sk_...`.

`claim_artifacts` is only in the local server, because claim receipts are files
on your computer.

## Tools

| Tool                   | Purpose                                                      | Auth required                             |
| ---------------------- | ------------------------------------------------------------ | ----------------------------------------- |
| `publish_artifact`     | Publish self-contained HTML to a stable docscn URL           | Yes, unless the instance allows anonymous |
| `list_artifacts`       | List artifacts visible to the caller                         | Optional                                  |
| `get_artifact`         | Fetch metadata, revisions, threads, and the current HTML     | Optional                                  |
| `get_feedback`         | Fetch structured review threads plus a revision prompt       | Optional                                  |
| `submit_revision`      | Submit replacement HTML and optionally resolve threads       | Yes                                       |
| `list_handoffs`        | List comments the owner sent to their agent                  | Yes                                       |
| `claim_handoff`        | Start a handoff and get its comments plus the current HTML   | Yes                                       |
| `update_handoff`       | Report progress, or finish without a revision                | Yes                                       |
| `create_thread`        | Create a review thread with optional canvas anchor metadata  | Yes                                       |
| `add_comment`          | Add a comment to an existing review thread                   | Yes                                       |
| `update_thread_status` | Change thread status (artifact owner only)                   | Yes                                       |
| `claim_artifacts`      | Recover anonymous artifacts using saved local claim receipts | Yes                                       |
| `get_me`               | Return the authenticated caller identity                     | Yes                                       |

These tools call the same REST API documented in `/skills.md` and
`/openapi.json`.

## Run the local server

### Prerequisites

1. A running docscn instance (local or hosted)
2. Optional: a docscn API key for private/public ownership, comments, and revisions

On an instance that sets `DOCSCN_ALLOW_ANONYMOUS_PUBLISHING=true`,
`publish_artifact` works without an API key for anonymous unlisted, view-only
artifacts. docscn.ai does not allow it. Anonymous publishes save a local claim receipt in
`~/.docscn/config.json` (the same file used by `docscn login`). When an API key
is configured, the MCP server attempts to recover saved anonymous artifacts on
startup. Claim receipts expire after 90 days; expired artifacts remain viewable
at their unlisted URLs but cannot be claimed.

Create an API key from **Settings** in the web UI, or run this before using
collaboration features:

```bash
docscn login --host http://localhost:3000
```

### Start it

Build and start the stdio MCP server:

```bash
npm run mcp
```

Set host and optional credentials with environment variables:

```bash
export DOCSCN_URL=http://localhost:3000
export DOCSCN_API_KEY=docscn_sk_...
npm run mcp
```

Omit `DOCSCN_API_KEY` only to publish without an account. The server also
reads `~/.docscn/config.json` from `docscn login`.

### Cursor configuration

Add this to `.cursor/mcp.json` (or Cursor MCP settings):

```json
{
  "mcpServers": {
    "docscn": {
      "command": "node",
      "args": ["/absolute/path/to/docscn/dist/packages/mcp/src/index.js"],
      "env": {
        "DOCSCN_URL": "http://localhost:3000"
      }
    }
  }
}
```

Replace the path with your local clone after `npm run build` or `nx build mcp`.
Add `DOCSCN_API_KEY` when the MCP host should create public/private owned
artifacts, review artifacts, or submit revisions.

### Claude Desktop configuration

```json
{
  "mcpServers": {
    "docscn": {
      "command": "node",
      "args": ["/absolute/path/to/docscn/dist/packages/mcp/src/index.js"],
      "env": {
        "DOCSCN_URL": "http://localhost:3000"
      }
    }
  }
}
```

## Typical agent loop

1. `publish_artifact` with complete HTML
2. Share the returned URL for human review
3. Anonymous publishes save a local claim receipt automatically; run `docscn login`
   or configure `DOCSCN_API_KEY` before collaboration features
4. `get_feedback` when reviewers leave threads
5. `submit_revision` with updated HTML and `resolvedThreadIds` from open threads
6. Use `create_thread` and `add_comment` when the agent should leave structured review feedback
7. Use `list_artifacts` and `get_artifact` to find and inspect existing artifacts

## Comments sent to an agent

The artifact owner can press **Send to agent** in the review drawer, or mention
`@agent` in a comment. This queues the comments and shows reviewers the status.
docscn does not run agents, so one of yours has to pick the work up:

- **MCP:** ask your agent to handle its docscn comments. It uses
  `list_handoffs`, then `claim_handoff`, then `submit_revision` with the
  `handoffId`.
- **CLI:** keep `docscn handoff watch --exec "claude -p"` running. For each
  handoff it runs the command with the comments and current HTML on stdin, then
  publishes the HTML that the command prints. Any command that works this way
  can be used.

Review comments can come from anyone with comment access, and they become part
of your agent's prompt. Only the owner can send them, and replies added later
are left out, so read the comments first. Run the agent without permission to
change files or run commands: it only needs to print HTML.

## Related docs

- Agent skill reference: `/skills.md`
- OpenAPI spec: `/openapi.json`
- CLI equivalent: `docscn publish`, `docscn artifact get`, `docscn artifact feedback`, `docscn revise`, `docscn thread create`, `docscn comment`
