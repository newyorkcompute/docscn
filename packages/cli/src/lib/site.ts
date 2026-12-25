import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

/** File types that docs sites host. Matches packages/sites/src/lib/files.ts. */
const siteFileExtensions = new Set([
  'avif',
  'csv',
  'gif',
  'ico',
  'jpeg',
  'jpg',
  'json',
  'markdown',
  'md',
  'mp3',
  'mp4',
  'pdf',
  'png',
  'svg',
  'txt',
  'webm',
  'webp',
  'yaml',
  'yml',
  'zip',
]);
const markdownExtensions = new Set(['markdown', 'md']);
const ignoredDirectories = new Set(['node_modules']);
const uploadConcurrency = 6;

export interface SiteFile {
  path: string;
  sha256: string;
  localPath: string;
}

export interface SiteFolder {
  files: SiteFile[];
  /** Files left out because docs sites do not host their type. */
  skipped: string[];
}

function getExtension(name: string) {
  const dot = name.lastIndexOf('.');

  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export async function isDirectory(path: string) {
  const stats = await stat(path).catch(() => undefined);

  return stats?.isDirectory() ?? false;
}

/**
 * Hidden files, symbolic links, and unsupported types stay on this computer,
 * so publishing a folder does not leak things like `.env`.
 */
export async function readSiteFolder(folder: string): Promise<SiteFolder> {
  const files: SiteFile[] = [];
  const skipped: string[] = [];

  async function walk(directory: string, prefix: string) {
    const entries = await readdir(directory, { withFileTypes: true });

    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const localPath = join(directory, entry.name);
      const path = `${prefix}${entry.name}`;

      if (entry.name.startsWith('.')) {
        continue;
      }

      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) {
          await walk(localPath, `${path}/`);
        }
      } else if (
        entry.isFile() &&
        siteFileExtensions.has(getExtension(entry.name))
      ) {
        files.push({
          path,
          localPath,
          sha256: createHash('sha256')
            .update(await readFile(localPath))
            .digest('hex'),
        });
      } else {
        skipped.push(path);
      }
    }
  }

  await walk(folder, '');

  if (!files.some((file) => markdownExtensions.has(getExtension(file.path)))) {
    throw new Error(`No Markdown files found in ${folder}.`);
  }

  return { files, skipped };
}

export async function uploadSiteFiles(
  files: SiteFile[],
  upload: (file: SiteFile, content: Buffer) => Promise<void>,
) {
  const queue = [...files];

  await Promise.all(
    Array.from({ length: uploadConcurrency }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        await upload(file, await readFile(file.localPath));
      }
    }),
  );
}
