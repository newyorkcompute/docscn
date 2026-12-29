// The Claude Code plugin carries the guide, so that installed copies have it.
// Bundled as text, because Cloudflare Workers can't read the repository's files.
const styleGuides = import.meta.glob<string>(
  '../../../../../plugins/docscn/style-guide.md',
  { eager: true, import: 'default' },
);

export const dynamic = 'force-static';

export function GET() {
  const [styleGuide] = Object.values(styleGuides);

  return new Response(styleGuide, {
    headers: { 'content-type': 'text/markdown; charset=utf-8' },
  });
}
