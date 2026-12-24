interface EmailIdentity {
  email?: string | null;
  emailVerified?: boolean | null;
}

/**
 * Artifact shares are granted to an email address, so an account may only use
 * them after proving that it owns the address. Operators of closed instances
 * that cannot send email can opt out.
 */
export function isEmailVerificationRequired() {
  return process.env['DOCSCN_REQUIRE_EMAIL_VERIFICATION'] !== 'false';
}

export function getVerifiedEmail(user?: EmailIdentity | null) {
  if (!user?.email) {
    return undefined;
  }

  return user.emailVerified || !isEmailVerificationRequired()
    ? user.email
    : undefined;
}
