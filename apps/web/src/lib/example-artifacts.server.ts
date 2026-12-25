// Bundled instead of read from disk, because Cloudflare Workers have no access
// to the repository's files. next.config.mjs loads .html files as text.
const exampleFiles = import.meta.glob<string>(
  [
    '../../../../examples/artifacts/*.html',
    '../../../../examples/artifacts/html-effectiveness/*.html',
  ],
  { import: 'default' },
);

export async function readExampleArtifactHtml(filename: string) {
  const load = exampleFiles[`../../../../examples/artifacts/${filename}`];

  if (!load) {
    throw new Error(`Example artifact ${filename} was not found.`);
  }

  const html = await load();

  if (!html.toLowerCase().includes('<html')) {
    throw new Error(`Example artifact ${filename} must include <html>.`);
  }

  return html;
}
