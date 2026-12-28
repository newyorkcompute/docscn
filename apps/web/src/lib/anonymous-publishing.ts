/**
 * Whether people can publish without an account. Off by default, because it
 * lets anyone put a page on the instance's domain.
 */
export function isAnonymousPublishingAllowed() {
  return process.env['DOCSCN_ALLOW_ANONYMOUS_PUBLISHING'] === 'true';
}
