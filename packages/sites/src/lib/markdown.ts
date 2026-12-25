import type { Element, Root, RootContent } from 'hast';
import { toString } from 'hast-util-to-string';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { parse as parseYaml } from 'yaml';

export interface SitePageSection {
  /** Missing for text above the first heading. */
  anchor?: string;
  title: string;
  text: string;
}

export interface Frontmatter {
  title?: string;
  description?: string;
  order?: number;
}

/**
 * Pages render on the docscn origin, so raw HTML must pass the sanitizer.
 * Plugins that run after it may only add markup that docscn itself creates.
 */
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true, clobberPrefix: '' })
  .use(rehypeRaw)
  .use(rehypeSanitize)
  .use(rehypeSlug);

export function parseMarkdown(body: string): Root {
  return processor.runSync(processor.parse(body)) as Root;
}

function readText(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }

  // Postgres cannot store NUL characters.
  return String(value).replaceAll('\0', '').trim() || undefined;
}

export function splitFrontmatter(source: string): {
  body: string;
  frontmatter: Frontmatter;
  error?: string;
} {
  const text = source.replace(/^\uFEFF/, '');
  const match = text.match(
    /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/,
  );

  if (!match) {
    return { body: text, frontmatter: {} };
  }

  const body = text.slice(match[0].length);
  let data: unknown;

  try {
    data = parseYaml(match[1] ?? '', { logLevel: 'error' });
  } catch {
    return {
      body,
      frontmatter: {},
      error: 'The frontmatter is not valid YAML.',
    };
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    // Text between two horizontal rules, not frontmatter.
    return { body: text, frontmatter: {} };
  }

  const fields = data as Record<string, unknown>;
  const order = Number(fields['order'] ?? fields['sidebar_position'] ?? NaN);

  return {
    body,
    frontmatter: {
      title: readText(fields['title']),
      description: readText(fields['description']),
      order: Number.isFinite(order) ? order : undefined,
    },
  };
}

export function isHeading(node: Element) {
  return /^h[1-6]$/.test(node.tagName);
}

const inlineTags = new Set([
  'a',
  'b',
  'code',
  'del',
  'em',
  'i',
  'ins',
  'kbd',
  's',
  'span',
  'strong',
  'sub',
  'sup',
]);

export function getSections(tree: Root): SitePageSection[] {
  const sections: SitePageSection[] = [{ title: '', text: '' }];
  let current = sections[0] as SitePageSection;

  function walk(nodes: RootContent[]) {
    for (const node of nodes) {
      if (node.type === 'text') {
        current.text += node.value;
      } else if (node.type === 'element') {
        if (isHeading(node)) {
          current = {
            anchor: String(node.properties['id'] ?? '') || undefined,
            title: toString(node).trim(),
            text: '',
          };
          sections.push(current);
        } else {
          walk(node.children);
          current.text += inlineTags.has(node.tagName) ? '' : ' ';
        }
      }
    }
  }

  walk(tree.children);

  return sections
    .map((section) => ({
      ...section,
      text: section.text.replace(/\s+/g, ' ').trim(),
    }))
    .filter((section) => section.title || section.text);
}
