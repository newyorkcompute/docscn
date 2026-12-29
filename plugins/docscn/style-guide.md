# docscn style guide

For agents that write HTML pages for docscn. The reader should understand the
page in one pass, and nobody should be able to tell that a model laid it out.

What the user asks for wins over this guide. So does their own design system or
brand, if they have one.

## Decide before you write

1. **Who reads it, and what will they do next?** Approve a plan, fix a bug, pick
   an option. Put what they need for that first.
2. **What is the answer?** Write it in one or two sentences. That is the top of
   the page.
3. **What does the page need to prove it?** Everything else goes.

## Words

- Make the title say something. "Checkout is slow because of tax lookups" beats
  "Performance analysis".
- Start with the conclusion. Don't introduce the page or say what it will cover.
- Use headings that carry the point, so that reading only the headings works.
- Prefer the exact fact: "p95 went from 340 ms to 1.2 s on 3 March", not
  "latency increased significantly".
- Write short, plain sentences. Name who does what. Keep the user's own terms.
- Cut filler: "it's worth noting", "in today's world", "seamless", "robust",
  "leverage", "not just X but Y", and a closing summary that repeats the page.
- Say what is unknown, assumed, or made up for illustration, next to the claim.
- Link or cite the source of each number a reader might question.

## Match the form to the content

| You have                   | Use                                                               |
| -------------------------- | ----------------------------------------------------------------- |
| Options to choose between  | A table with one row per criterion, and your pick stated above it |
| Steps or events in order   | A numbered list, or a timeline with real times                    |
| Parts that call each other | An inline SVG diagram with labeled arrows                         |
| Change over time           | A line chart with the event that matters marked on it             |
| Amounts to compare         | Sorted horizontal bars, labeled directly                          |
| One number that matters    | A sentence with the number in it                                  |
| Code to discuss            | The few lines that matter, with notes beside them                 |
| Something to try           | A working control with sensible starting values                   |
| An argument                | Paragraphs                                                        |

Paragraphs are fine. Break text into cards, tabs, or accordions only when
the reader will compare, choose, or skip. Give a diagram or chart a title that
says what it shows, and don't draw one that a sentence would replace.

In an SVG, keep labels clear of lines, boxes, and each other. A wide diagram
shrinks on a phone until nobody can read it, so give it a minimum width and let it
scroll, or stack its parts.

## Pick one look

Choose by what the page is for, copy its variables, and stay inside it. Each
`light-dark()` pair covers both themes.

### Plain

For plans, specs, explainers, reviews, and anything you're unsure about. White, black, one
red accent, square corners, strong headings.

```css
:root {
  color-scheme: light dark;
  --page: light-dark(#ffffff, #161615);
  --panel: light-dark(#f1f1ef, #262624);
  --ink: light-dark(#141414, #f4f4f0);
  --muted: light-dark(#62625e, #a3a39d);
  --line: light-dark(#d4d4d0, #41413d);
  --accent: light-dark(#c22e1a, #ff7a66);
  --text-font: 'Helvetica Neue', Helvetica, Arial, sans-serif;
  --head-font: var(--text-font);
}
```

Body 16px/1.55. Title 40px, weight 700, letter-spacing -0.025em. Separate
sections with space and a 2px rule in `--ink`.

### Report

For postmortems, research, proposals, and long reading. One serif column with
notes in the margin.

```css
:root {
  color-scheme: light dark;
  --page: light-dark(#fbfcfb, #141816);
  --panel: light-dark(#edf1ee, #1f2522);
  --ink: light-dark(#17211c, #e6ece8);
  --muted: light-dark(#55635b, #9aa8a0);
  --line: light-dark(#cfd8d2, #37413b);
  --accent: light-dark(#0f6245, #6fcfa4);
  --text-font:
    Charter, 'Bitstream Charter', 'Sitka Text', Cambria, Georgia, serif;
  --head-font: var(--text-font);
}
```

Body 18px/1.6, at most 68 characters per line. Title 38px, weight 600. Section
headings 24px. Use hairline rules, no boxes. On a wide screen, put sources and
asides in the margin; on a phone, put them under the paragraph.

### Console

For dashboards, logs, inventories, and tools. Dense, quiet, and built around
tables.

```css
:root {
  color-scheme: light dark;
  --page: light-dark(#f7f8fa, #0f1318);
  --panel: light-dark(#ffffff, #181e25);
  --ink: light-dark(#18202a, #dfe5ec);
  --muted: light-dark(#566270, #93a0ae);
  --line: light-dark(#d5dbe2, #2c3540);
  --accent: light-dark(#0a5fb4, #6db3f8);
  --text-font: system-ui, 'Segoe UI', Roboto, sans-serif;
  --head-font: var(--text-font);
  --data-font: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
}
```

Body 14px/1.45. Title 22px, weight 600. Set numbers in
`font-variant-numeric: tabular-nums` and align them right. Keep table headers in
view with `position: sticky`. Use the full width. Color only what needs action.

### Poster

For launches, talks, and decks that make one point at a time. Big type on a
flat color, with little on screen at once.

```css
:root {
  color-scheme: light dark;
  --page: light-dark(#dbe7ff, #101a33);
  --panel: light-dark(#ffffff, #1a2747);
  --ink: light-dark(#0c1a3d, #e8eeff);
  --muted: light-dark(#45547c, #a5b3d8);
  --line: light-dark(#0c1a3d, #e8eeff);
  --accent: light-dark(#b3261e, #ff9a8f);
  --text-font: 'Avenir Next', Avenir, 'Segoe UI', 'Helvetica Neue', sans-serif;
  --head-font: 'Arial Black', 'Avenir Next', 'Segoe UI', sans-serif;
}
```

Body 20px/1.45. Title `clamp(2.5rem, 8vw, 6rem)` with line height 1. One idea per
screen. Change the page color to suit the subject, then check contrast again.

## Layout and type

- Use at most two font families and four text sizes. Make steps between sizes
  obvious: 16 to 24, not 16 to 18.
- Keep paragraphs to 60–75 characters per line. Tables, code, and diagrams can be
  wider.
- Align text left. Center only a short title on a Poster page.
- Put more space above a heading than below it.
- Use sentence case, for buttons and table headers too.
- Use the accent for links and the one thing that matters most. Status colors mean
  status, and always come with a word.
- Text needs a contrast of at least 4.5:1 against its background, in both themes.
- Let the layout reflow at 390px wide. Wide tables and code scroll inside their own
  box, so the page never scrolls sideways.
- Move something only to show a change of state or a process, and turn it off under
  `prefers-reduced-motion`.

## Looks to avoid

These are what a model reaches for when it hasn't decided anything:

- Purple or blue-to-pink gradients, gradient text, glowing blobs, frosted glass
- Cream background with a serif title and a terracotta accent
- Near-black background with one neon accent
- Emoji as icons or in headings
- A row of three or four equal cards, each with an icon, a title, and one line
- A colored stripe down the left side of rounded cards
- Everything rounded, shadowed, and floating
- Small spaced-out capitals above every heading
- A pill badge above the title, or a hero with two buttons on a page that sells
  nothing
- Big-number tiles for numbers nobody asked about
- Sections numbered 01, 02, 03 when the order means nothing
- Everything fading in on scroll
- "Generated by AI" footers, invented logos, and made-up testimonials

## How docscn shows a page

- **One file, under 1 MB.** Put CSS, scripts, and SVG inline. External fonts and
  scripts load, but the page breaks if that server goes away.
- **Theme.** docscn has its own light and dark switch. It sets `color-scheme` on
  `<html>`, so `light-dark()` follows it. It also adds the class `light` or `dark`.
  `prefers-color-scheme` follows the reader's system instead, so don't rely on it.
- **Yellow means a comment.** docscn highlights commented text in yellow. Don't
  use yellow highlights of your own.
- **Comments attach to text.** Write labels and headings as real text, not images.
  Don't hide content that needs review behind tabs.
- **The page runs in a sandbox.** `localStorage`, cookies, `alert()`, downloads, and
  links that open a new tab don't work. Keep state in memory, and show important
  addresses as text that can be copied.
- **Copy buttons** need a fallback, because `navigator.clipboard` can be refused:
  select the text in a `<textarea>` and call `document.execCommand('copy')`.
- If readers change something on the page, let them copy the result as text that
  they can paste back to their agent.

## Check before you publish

- [ ] The title and first sentence give the answer.
- [ ] Every number, name, and quote comes from a source you read.
- [ ] Nothing on the page is there only to fill space.
- [ ] It has `<!doctype html>`, `lang`, a `<title>`, and a viewport meta tag.
- [ ] It reads well in light and dark, and at 390px wide.
- [ ] It has one look, and nothing from the list of looks to avoid.
- [ ] It works with the keyboard, and images and diagrams have text alternatives.
- [ ] It contains no secrets, keys, or private data.
