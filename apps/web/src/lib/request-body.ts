const kibibyte = 1024;

const jsonMaxBytes = 1024 * kibibyte;
/**
 * JSON escaping can make 1 MB of HTML up to six times larger. The routes check
 * the size of the HTML itself afterwards.
 */
export const htmlJsonMaxBytes = 8 * 1024 * kibibyte;
/** A list of 1,000 site files with long paths. */
export const siteJsonMaxBytes = 4 * 1024 * kibibyte;

/**
 * Reads a request body into memory, or returns undefined once it passes the
 * limit. `request.json()` has no limit, so one request could use all memory.
 */
export async function readBody(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  if (Number(request.headers.get('content-length')) > maxBytes) {
    return undefined;
  }

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();

  // The header can be missing, so the bytes are counted as well.
  for (
    let chunk = await reader?.read();
    chunk?.value;
    chunk = await reader?.read()
  ) {
    size += chunk.value.length;

    if (size > maxBytes) {
      await reader?.cancel().catch(() => undefined);
      return undefined;
    }

    chunks.push(chunk.value);
  }

  const body = new Uint8Array(size);
  let offset = 0;

  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }

  return body;
}

/** Returns null for a body that is not a JSON object or is over the limit. */
export async function readJson(
  request: Request,
  maxBytes = jsonMaxBytes,
): Promise<Record<string, unknown> | null> {
  try {
    const body = await readBody(request, maxBytes);

    const value: unknown = body && JSON.parse(new TextDecoder().decode(body));

    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
