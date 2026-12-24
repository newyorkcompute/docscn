/**
 * Reads the email from a Better Auth verification token without checking its
 * signature. Use it only to choose what to show: Better Auth verifies the token.
 */
export function readVerificationTokenEmail(token?: string) {
  try {
    const payload = JSON.parse(
      Buffer.from(token?.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as { email?: unknown };

    return typeof payload.email === 'string'
      ? payload.email.toLowerCase()
      : undefined;
  } catch {
    return undefined;
  }
}
