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
/** Matches siteLimits in packages/sites/src/lib/files.ts. */
const batchFiles = 100;
const batchBytes = 4 * 1024 * 1024;

export interface SiteFile {
  path: string;
  sha256: string;
  localPath: string;
  size: number;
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
        const content = await readFile(localPath);

        files.push({
          path,
          localPath,
          size: content.length,
          sha256: createHash('sha256').update(content).digest('hex'),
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

function groupIntoBatches(files: SiteFile[]) {
  const batches: SiteFile[][] = [];
  let bytes = 0;

  for (const file of files) {
    const batch = batches[batches.length - 1];

    if (batch && batch.length < batchFiles && bytes + file.size <= batchBytes) {
      batch.push(file);
      bytes += file.size;
    } else {
      batches.push([file]);
      bytes = file.size;
    }
  }

  return batches;
}

async function forEachConcurrently<T>(
  items: T[],
  callback: (item: T) => Promise<void>,
) {
  const queue = [...items];

  await Promise.all(
    Array.from({ length: uploadConcurrency }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        await callback(item);
      }
    }),
  );
}

export async function uploadSiteFiles(
  files: SiteFile[],
  upload: {
    file: (file: SiteFile, content: Buffer) => Promise<void>;
    /** Returns false when the server cannot take several files at once. */
    batch: (files: SiteFile[], contents: Buffer[]) => Promise<boolean>;
  },
) {
  const uploadFile = async (file: SiteFile) =>
    upload.file(file, await readFile(file.localPath));

  await forEachConcurrently(groupIntoBatches(files), async (batch) => {
    if (batch.length > 1) {
      const contents = await Promise.all(
        batch.map((file) => readFile(file.localPath)),
      );

      if (await upload.batch(batch, contents)) {
        return;
      }
    }

    for (const file of batch) {
      await uploadFile(file);
    }
  });
}
