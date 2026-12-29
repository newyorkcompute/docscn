---
name: new
description: Make a web page with docscn and publish it at a link. Use when the user asks for a docscn page, or wants a plan, report, explainer, prototype, or deck as a web page with a link that others can comment on.
argument-hint: <what to make>
allowed-tools: Bash(docscn --version) Bash(docscn whoami) Bash(docscn template list *) Bash(docscn template get *)
---

# Make a docscn page

The request: $ARGUMENTS

If it is empty and the conversation doesn't say what to make, ask what the page
is for. Otherwise start, and state your assumptions at the end.

1.  **Set up.** Follow `${CLAUDE_PLUGIN_ROOT}/setup.md`.
2.  **Read the style guide** at `${CLAUDE_PLUGIN_ROOT}/style-guide.md`, all of it,
    before you write any HTML.
3.  **Get the facts.** Read the code, files, or links that the page is about.
    Never invent numbers, quotes, names, or dates. Where something is unknown, say
    so on the page.
4.  **Pick a form and a look** from the style guide. If a template fits, get it
    with `docscn template list` and `docscn template get <id> --output <file>`,
    keep the structure you need, and replace all of its content.
5.  **Write one complete HTML file** in a temporary folder, unless the user wants
    it in their project.
6.  **Check it** against the list at the end of the style guide. If you can open a
    browser, look at the page in light and dark, at 1280 and 390 pixels wide, and
    fix what you see.
7.  **Publish it:**

        docscn publish <file> --title "<title>" --description "<one sentence>" --author "Claude Code"

    Pages are unlisted by default: anyone with the link can open them. Use
    `--visibility private` or `public` only if the user asks. If the page holds
    secrets, personal data, or anything that looks confidential, ask before you
    publish.

Reply with the link, one sentence on what the page says, and any assumption the
user should check. Mention that they can comment on the page, press **Send to
agent**, and run `/docscn:revise`.
