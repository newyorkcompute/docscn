const megabyte = 1024 * 1024;
const defaultHtmlStorageLimitMb = 200;

export const artifactHtmlMaxBytes = megabyte;

/** What one account can store in HTML pages, all their revisions included. */
export function getHtmlStorageLimitBytes() {
  const limitMb = Number(process.env['DOCSCN_HTML_STORAGE_LIMIT_MB']);

  return (limitMb > 0 ? limitMb : defaultHtmlStorageLimitMb) * megabyte;
}

export function getUtf8ByteLength(value: string) {
  return new TextEncoder().encode(value).length;
}

export const artifactTitleMaxLength = 200;
export const nameMaxLength = 200;
/** Descriptions and revision summaries. */
export const summaryMaxLength = 5_000;
/** Comments and requested changes. */
export const commentMaxLength = 20_000;
/** What an anchor quotes from the page. The rest is cut off. */
export const anchorTextMaxLength = 2_000;

/** Returns an error for the first text that is too long. */
export function findTooLongText(
  texts: Array<[label: string, value: string | undefined, maxLength: number]>,
) {
  const tooLong = texts.find(
    ([, value, maxLength]) => value && value.length > maxLength,
  );

  return (
    tooLong &&
    `${tooLong[0]} must be ${tooLong[2].toLocaleString('en-US')} characters or fewer.`
  );
}
