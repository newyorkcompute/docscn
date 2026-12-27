# Example artifacts

Self-contained HTML files for testing publish, review, and revision flows.

The public template library is powered by a mirrored copy of the Apache-2.0 licensed
[`ThariqS/html-effectiveness`](https://github.com/ThariqS/html-effectiveness)
template set. The upstream license and README are preserved in
`html-effectiveness/`.

## HTML effectiveness templates

| Section                     | Files                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Exploration & Planning      | `01-exploration-code-approaches.html`, `02-exploration-visual-designs.html`, `16-implementation-plan.html` |
| Code Review & Understanding | `03-code-review-pr.html`, `04-code-understanding.html`, `17-pr-writeup.html`                               |
| Design                      | `05-design-system.html`, `06-component-variants.html`                                                      |
| Prototyping                 | `07-prototype-animation.html`, `08-prototype-interaction.html`                                             |
| Illustrations & Diagrams    | `10-svg-illustrations.html`, `13-flowchart-diagram.html`                                                   |
| Decks                       | `09-slide-deck.html`                                                                                       |
| Research & Learning         | `14-research-feature-explainer.html`, `15-research-concept-explainer.html`                                 |
| Reports                     | `11-status-report.html`, `12-incident-report.html`                                                         |
| Custom Editing Interfaces   | `18-editor-triage-board.html`, `19-editor-feature-flags.html`, `20-editor-prompt-tuner.html`               |

Browse previews locally in the artifact workspace, for example
`/artifacts/html-effectiveness-code-approaches`,
`/artifacts/html-effectiveness-code-review-pr`, or
`/artifacts/html-effectiveness-prompt-tuner`, after starting the web app.

`templates.json` is the shared manifest for the web template library and the
GitHub-backed CLI template commands.

## Publish from the CLI

```bash
docscn template list
docscn template get html-effectiveness-code-approaches --output artifact.html
docscn publish artifact.html --host http://localhost:3000
docscn login --host http://localhost:3000 # optional: claim ownership
```

Each file must include a full `<html>` document because docscn renders artifacts
inside a sandboxed iframe.

## Light and dark mode

docscn syncs the app theme into each artifact iframe by setting `light` or `dark`
on `<html>`. The templates follow it with `color-scheme`, and each color token
holds both values in `light-dark()`. Opened on their own, they follow the system
setting.

Toggle the theme in the artifact workspace toolbar to verify both modes.

## Shared look

The templates match the docscn app: white, black and grey, one sans-serif
typeface, square corners and no shadows. The tokens sit at the top of each file:

- `--page`, `--surface`, `--ink`, `--fill` and `--gray-*` for almost everything
- `--accent` (red) for what needs attention, `--good` (green) for what is done
- `--code-panel` for code, which stays dark in both modes

Don't use yellow. In docscn it always marks a comment.

docscn restyled these files, so they differ from upstream.
