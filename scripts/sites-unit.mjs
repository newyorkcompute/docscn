import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outfile = join(root, '.cache/sites-unit.mjs');

mkdirSync(dirname(outfile), { recursive: true });

await build({
  entryPoints: [join(root, 'packages/sites/src/index.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  // CommonJS dependencies need `require` inside an ES module bundle.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});

const {
  assignRoutes,
  buildSiteNavigation,
  buildSitePages: assembleSitePages,
  createSiteLinkIndex,
  createSiteSearch,
  flattenSiteNavigation,
  getSiteContentType,
  isValidSitePath,
  parseSitePage,
  renderSitePage,
  siteFileExtensions,
} = await import(outfile);

const buildSitePages = ({ markdown, filePaths }) =>
  assembleSitePages({
    markdown: markdown.map(({ path, source }) => ({
      path,
      page: parseSitePage(path, source),
    })),
    filePaths,
  });

// Paths and file types
assert.ok(isValidSitePath('guide/getting started.md'));
for (const path of [
  '',
  '/a.md',
  '../a.md',
  'a/../b.md',
  'a//b.md',
  'a\\b.md',
]) {
  assert.equal(isValidSitePath(path), false, path);
}
assert.equal(getSiteContentType('images/Logo.PNG'), 'image/png');
assert.equal(getSiteContentType('.env'), undefined);
assert.equal(getSiteContentType('page.html'), undefined);
assert.equal(getSiteContentType('a.constructor'), undefined);

const cliSource = readFileSync(
  join(root, 'packages/cli/src/lib/site.ts'),
  'utf8',
);
const cliExtensions = cliSource
  .match(/siteFileExtensions = new Set\(\[([\s\S]*?)\]\)/)[1]
  .match(/[a-z0-9]+/g);
assert.deepEqual(
  cliExtensions.sort(),
  [...siteFileExtensions].sort(),
  'the CLI should upload exactly the file types that sites accept',
);

// Routes
assert.deepEqual(
  Object.fromEntries(
    assignRoutes([
      'README.md',
      'index.md',
      'guide.md',
      'guide/index.md',
      'guide/setup.md',
      'api/README.md',
    ]),
  ),
  {
    'index.md': '',
    'README.md': 'README',
    'guide.md': 'guide',
    'guide/index.md': 'guide/index',
    'guide/setup.md': 'guide/setup',
    'api/README.md': 'api',
  },
);

// Pages, links, and navigation
const markdown = [
  {
    path: 'README.md',
    source:
      '# Acme docs\n\nWelcome. See [setup](guide/02-setup.md#install) and [gone](missing.md).\n\n![logo](images/logo.png)',
  },
  {
    path: 'guide/02-setup.md',
    source:
      '---\ntitle: Set up Acme\ndescription: How to install\n---\n\n## Install\n\nRun the flux capacitor.\n\n[home](../README.md) [api](/api) [self](#install) [out](https://example.com/a.md)',
  },
  { path: 'guide/10-advanced.md', source: 'No heading here.' },
  { path: 'guide/01-intro.md', source: '# Intro' },
  { path: 'api/index.md', source: '---\norder: 1\n---\n# API reference' },
];
const filePaths = [...markdown.map((file) => file.path), 'images/logo.png'];
const { pages, warnings } = buildSitePages({ markdown, filePaths });

assert.deepEqual(warnings, [
  'README.md: "missing.md" does not match a published file.',
]);
assert.equal(pages[1].title, 'Set up Acme');
assert.equal(pages[1].description, 'How to install');
assert.equal(pages[2].title, 'Advanced');

const navigation = buildSiteNavigation(pages);
assert.deepEqual(
  navigation.map((item) => [item.title, item.route]),
  [
    ['Acme docs', ''],
    ['API reference', 'api'],
    ['Guide', undefined],
  ],
);
assert.deepEqual(
  flattenSiteNavigation(navigation).map((page) => page.route),
  ['', 'api', 'guide/01-intro', 'guide/02-setup', 'guide/10-advanced'],
);

const index = createSiteLinkIndex(pages, filePaths);
const render = (path, source) =>
  renderSitePage({ siteSlug: 'acme', path, source, index });

const home = render('README.md', markdown[0].source);
assert.match(home.html, /href="\/sites\/acme\/guide\/02-setup#install"/);
assert.match(home.html, /src="\/site-files\/acme\/images\/logo\.png"/);
assert.equal(home.hasTitle, true);

const setup = render('guide/02-setup.md', markdown[1].source);
assert.match(setup.html, /href="\/sites\/acme"/);
assert.match(setup.html, /href="\/sites\/acme\/api"/);
assert.match(setup.html, /href="#install"/);
assert.match(setup.html, /href="https:\/\/example\.com\/a\.md"/);
assert.doesNotMatch(setup.html, /How to install/);
assert.equal(setup.hasTitle, false);
assert.deepEqual(setup.headings, [
  { id: 'install', depth: 2, title: 'Install' },
]);

// Untrusted HTML
const hostile = render(
  'README.md',
  [
    '<script>alert(1)</script>',
    '<img src="x" onerror="alert(1)">',
    '<iframe src="https://evil.example"></iframe>',
    '<a href="javascript:alert(1)">x</a>',
    '[y](javascript:alert(1)) [z](data:text/html,x)',
    '<svg><script>alert(1)</script></svg>',
    '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)></style></table></math>',
    '<form action="https://evil.example"><button>Go</button></form>',
    '<p style="position:fixed">styled</p>',
    '```js"onmouseover="alert(1)\nx\n```',
  ].join('\n\n'),
).html;
assert.doesNotMatch(
  hostile,
  /<(script|iframe|svg|math|style|form|button)|<[^>]*\son\w+=|(href|src)="(javascript|data):|style="/i,
);

assert.deepEqual(render('README.md', 'Note[^1]\n\n[^1]: x').headings, []);

// GitHub-flavored Markdown, highlighting, and raw HTML that docs rely on
const rich = render(
  'README.md',
  '| a |\n| - |\n| b |\n\n```js\nconst a = 1;\n```\n\n```nolang\nx\n```\n\nNote[^1]\n\n[^1]: Footnote\n\n<details><summary>More</summary>\n\n**bold**\n\n</details>\n\n<picture><source srcset="images/logo.png 1x, images/logo.png 2x"><img src="images/logo.png"></picture>\n\n<a id="old"></a>[jump](#old)',
).html;
assert.match(rich, /<table>/);
assert.match(rich, /hljs-keyword/);
assert.match(rich, /<details><summary>More<\/summary>/);
assert.match(
  rich,
  /srcset="\/site-files\/acme\/images\/logo\.png 1x, \/site-files\/acme\/images\/logo\.png 2x"/,
);
for (const [, id] of rich.matchAll(/href="#([^"]+)"/g)) {
  assert.ok(rich.includes(`id="${id}"`), `#${id} should have a target`);
}

// Frontmatter edge cases
assert.equal(
  buildSitePages({
    markdown: [{ path: 'a.md', source: '---\ntitle: [\n---\n# Real' }],
    filePaths: ['a.md'],
  }).warnings.length,
  1,
);

// Search
const search = createSiteSearch(pages);
const [hit] = search('flux capac');
assert.equal(hit.route, 'guide/02-setup');
assert.equal(hit.anchor, 'install');
assert.equal(hit.heading, 'Install');
assert.match(hit.snippet, /flux capacitor/);
assert.equal(search('advanced')[0].route, 'guide/10-advanced');
assert.deepEqual(search('zzzzzz'), []);
assert.deepEqual(search(''), []);

console.log('sites unit ok');
